-- Clear test data, step 2 of 2: DELETE. Run clear-test-data-1-preview.sql first and check it.
-- BACK UP FIRST: Supabase > Table Editor > orders, order_items, customers > Export > CSV.
--
-- Keeps:   the real bills of 18 December 2026: 191, 192, 193, 194, 198, 199, 200 (every order on them),
--          and the customers on those bills.
-- Deletes: every other order, with its items, KOT prints, payment edits and complaints (they go with the order);
--          every other customer, with their logins, phone alerts and reward cards (they go with the customer);
--          bill print requests and login codes for what was deleted.
-- Then:    the next order gets bill 201.
-- Doesn't touch: the menu, prices, photos, offers, rewards setup, staff and owner logins, printers, the print key, settings.
--
-- It all happens in one go: if any check fails, NOTHING is deleted and you see why.
-- Run it in Supabase > SQL Editor once. Running it again changes nothing more. It ends with a summary of what's left.

begin;

-- no order can be placed while this runs (a few seconds at most)
lock table public.orders in share row exclusive mode;

create temp table keep_orders on commit drop as
  select id, customer_id, running_bill_number, placed_at from public.orders
  where running_bill_number = any (array[191, 192, 193, 194, 198, 199, 200]::bigint[]);

create temp table keep_customers on commit drop as
  select distinct customer_id as id from keep_orders where customer_id is not null;

-- stop if the bills aren't exactly the ones on the sheet
do $$
declare
  v_found bigint[];
  v_wrong_day text;
begin
  select array_agg(distinct running_bill_number order by running_bill_number) into v_found from keep_orders;
  if v_found is distinct from array[191, 192, 193, 194, 198, 199, 200]::bigint[] then
    raise exception 'Stopped, nothing deleted: these bills were found: %. Expected 191, 192, 193, 194, 198, 199, 200.', coalesce(v_found::text, 'none');
  end if;
  select string_agg(distinct running_bill_number::text, ', ') into v_wrong_day from keep_orders
  where placed_at is null or (placed_at at time zone 'Asia/Kolkata')::date <> date '2026-12-18';
  if v_wrong_day is not null then
    raise exception 'Stopped, nothing deleted: bill(s) % are not from 18 December 2026.', v_wrong_day;
  end if;
end;
$$;

-- every other order; its items, KOT prints, payment edits and complaints go with it
delete from public.orders where id not in (select id from keep_orders);

-- bill print requests that name a deleted order
delete from public.bill_prints b
where exists (select 1 from unnest(b.order_ids) u where u not in (select id from keep_orders));

-- every other customer; their logins, phone alerts and reward cards go with them
delete from public.customers where id not in (select id from keep_customers);

-- login codes of people who are no longer customers
delete from public.login_codes where phone not in (select phone from public.customers);

-- the next bill carries on after the last kept one: 201
update private.bill_counter set last_number = (select max(running_bill_number) from keep_orders) where id;

commit;

-- what's left
select
  (select count(*) from public.orders) as orders_left,
  (select string_agg(distinct running_bill_number::text, ', ' order by running_bill_number::text) from public.orders) as bills_left,
  (select count(*) from public.order_items) as order_items_left,
  (select string_agg(name, ', ' order by name) from public.customers) as customers_left,
  (select last_number + 1 from private.bill_counter) as next_bill_number;
