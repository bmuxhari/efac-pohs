-- 059: a table's bill carries on past midnight.
--
-- Before: bill numbers looked at today's orders only, so items added after midnight to a table that hadn't paid yet
--         started a second bill.
-- Now:    they join the table's unpaid bill, whatever day it began. Once the table has paid (or is cleared), the next
--         order there starts a new bill, as before. Each order still has its own KOT / BOT number, from 1 each day.
--         The same rule as admin > Tables, where an unpaid table stays in use past midnight.
--
--   give_bill_number()    from 051, now also looks at older orders that aren't paid or cancelled
--   place_staff_order()   from 057, now also says a table is in use when an older order there isn't paid, so new guests
--                         can't be put on someone else's bill
--
-- Orders already placed keep their numbers. Publish the website first, then run this in the Supabase SQL Editor, after
-- 057_cooking-instructions.sql. Safe to run again; it ends with "ready".

begin;

create or replace function private.give_bill_number()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_since   timestamptz;
  v_today   timestamptz;
  v_number  bigint;
  v_removed boolean;
  v_food    integer;
  v_gst     integer;
begin
  if new.placed_at is null or new.running_bill_number is not null then
    return new;
  end if;

  if coalesce(new.table_number, 0) <> 0 then
    -- two orders at the same table at the same moment wait for each other here, so they get the same bill
    perform pg_advisory_xact_lock(hashtext('kaapi-table-bill'), new.table_number);
    -- the table's visit: since it was last cleared, its orders of today (India time) and older ones not paid yet
    v_since := coalesce((select cleared_at from public.table_clearings where table_number = new.table_number), '-infinity'::timestamptz);
    v_today := date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata';
    select running_bill_number into v_number from public.orders
    where table_number = new.table_number and placed_at is not null and running_bill_number is not null
      and placed_at > v_since and id <> new.id
      and (placed_at >= v_today or (paid_at is null and status <> 'cancelled'))
    order by placed_at desc
    limit 1;

    if v_number is not null then
      new.running_bill_number := v_number;
      -- the service charge was taken off this bill: the new order comes without it too (GST worked out again, as in 036)
      select exists (
        select 1 from public.orders
        where running_bill_number = v_number and table_number = new.table_number and status <> 'cancelled'
          and service_charge = 0 and cgst > 0 and subtotal - drink_off - dessert_off - discount >= 10
      ) into v_removed;
      if v_removed and coalesce(new.service_charge, 0) > 0 then
        v_food := new.subtotal - coalesce(new.drink_off, 0) - coalesce(new.dessert_off, 0) - coalesce(new.discount, 0);
        v_gst := round(v_food * 2.5 / 100);
        new.service_charge := 0;
        new.cgst := v_gst;
        new.sgst := v_gst;
        new.total := v_food + 2 * v_gst;
      end if;
      return new;
    end if;
  end if;

  -- a new bill: the next number (an order that fails to save gives it back, so there are no gaps)
  update private.bill_counter set last_number = last_number + 1 where id returning last_number into new.running_bill_number;
  return new;
end;
$$;
revoke all on function private.give_bill_number() from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.place_staff_order(p_staff_id uuid, p_table_number integer, p_add_to_table boolean, p_customer_name text, p_phone text, p_people_count integer, p_items jsonb, p_request_key text, p_subtotal integer, p_discount integer, p_discount_percent integer, p_service_charge integer, p_cgst integer, p_sgst integer)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_today       date := (now() at time zone 'Asia/Kolkata')::date;
  v_staff_name  text;
  v_order_id    uuid;
  v_bill_number integer;
  v_cleared     timestamptz;
  v_name        text := btrim(coalesce(p_customer_name, ''));
begin
  select full_name into v_staff_name from public.staff_members
  where user_id = p_staff_id and is_active and role in ('owner', 'manager', 'cashier');
  if not found then
    raise exception 'not_allowed';
  end if;
  if p_table_number is null or p_table_number < 0 or char_length(v_name) < 2
     or p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0
     or p_discount_percent not between 0 and 100 or p_discount not between 0 and p_subtotal
     or (p_table_number > 0 and (p_people_count is null or p_people_count not between 1 and 50)) then
    raise exception 'bad_order';
  end if;

  if p_request_key is not null then -- the same tap sent twice
    select id into v_order_id from public.orders where placed_by = p_staff_id and request_key = p_request_key;
    if found then
      return v_order_id;
    end if;
  end if;

  -- one walk-in at a time picks a table, so two staff can't put guests on the same free table
  perform pg_advisory_xact_lock(hashtext('kaapi-walk-in-table'));
  if p_table_number > 0 and not coalesce(p_add_to_table, false) then
    select cleared_at into v_cleared from public.table_clearings where table_number = p_table_number;
    if exists (
      select 1 from public.orders
      where table_number = p_table_number and placed_at is not null and status <> 'cancelled'
        and ((placed_at at time zone 'Asia/Kolkata')::date = v_today or paid_at is null)
        and placed_at > coalesce(v_cleared, '-infinity'::timestamptz)
    ) then
      raise exception 'table_in_use';
    end if;
  end if;

  -- the next bill number of the day (the same lock as place_customer_order)
  perform pg_advisory_xact_lock(hashtext('kaapi-bill-number'));
  select coalesce(max(bill_number), 0) + 1 into v_bill_number from public.orders where bill_date = v_today;

  insert into public.orders (
    people_count, bill_date, bill_number, customer_id, customer_name, table_number, subtotal, drink_off, dessert_off,
    discount, discount_percent, used_reward, used_drink_reward, service_charge, cgst, sgst, total,
    star_earned, reward_earned, drink_star_earned, drink_reward_earned, has_spin, request_key, placed_at,
    walk_in, placed_by, placed_by_name, walk_in_phone
  ) values (
    p_people_count, v_today, v_bill_number, null, left(v_name, 40), p_table_number, p_subtotal, 0, 0,
    p_discount, p_discount_percent, false, false, p_service_charge, p_cgst, p_sgst, p_subtotal - p_discount + p_service_charge + p_cgst + p_sgst,
    false, false, false, false, false, p_request_key, now(),
    true, p_staff_id, v_staff_name, nullif(p_phone, '')
  )
  returning id into v_order_id;

  -- the stock check of 018_product-stock.sql runs here too: not enough left and nothing is saved
  insert into public.order_items (order_id, menu_item_id, item_name, unit_price, quantity, note)
  select v_order_id, item ->> 'id', item ->> 'name', (item ->> 'price')::integer, (item ->> 'qty')::integer, nullif(btrim(item ->> 'note'), '')
  from jsonb_array_elements(p_items) with ordinality as list (item, position)
  order by position;

  return v_order_id;
end;
$function$;

commit;

notify pgrst, 'reload schema';

select case when position('v_today or (paid_at is null' in pg_get_functiondef('private.give_bill_number()'::regprocedure)) > 0
             and (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'place_staff_order' and prosrc like '%v_today or paid_at is null%') = 1
            then 'ready' else 'not finished: run this file again' end as bill_past_midnight;
