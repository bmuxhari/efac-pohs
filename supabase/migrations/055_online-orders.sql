-- Kaapi: orders from Zomato, Swiggy and other delivery apps, written down by hand for the café's accounts (admin > Online orders).
-- Run once in Supabase > SQL Editor, after 054_customer-details.sql. Running it again does no harm.
--
--   One row is one order (with the app's order number) or a whole day's total for one app (no order number).
--   These are records only: they print no KOT, get no bill number, and aren't in Payments, Reports or the day summary.
--   sales       what the app sold the food for            deductions   what the app keeps: commission, fees, taxes, ads
--   payout      sales less deductions (worked out here): what the app should pay the café
--
-- online_payouts: one row is one payment from an app into the café's bank, matched to the orders it is for (online_orders.payout_id).
--   expected    those orders' payouts added up             received     what really reached the bank
--   difference  received less expected (worked out here): below 0, the app paid too little
-- A payout is recorded and undone only through the two functions below. While an order is in one, its app, date and money can't
-- change and it can't be removed, so a matched payment stays matched.
-- The owner, managers and cashiers see everything and add orders; only the owner and managers change or remove them and record payouts.

begin;

create table if not exists public.online_payouts (
  id               uuid primary key default gen_random_uuid(),
  app              text not null,
  from_on          date not null,                                    -- the first and last date of its orders
  to_on            date not null,
  order_count      integer not null check (order_count > 0),
  expected         numeric(12, 2) not null check (expected >= 0),
  received         numeric(12, 2) not null check (received > 0),
  difference       numeric(12, 2) generated always as (received - expected) stored,
  received_on      date not null check (received_on >= to_on),
  reference        text check (reference = btrim(reference) and char_length(reference) between 1 and 60),   -- the bank's UTR
  note             text check (char_length(note) between 1 and 200),
  created_by       uuid references auth.users (id) on delete set null,
  created_by_name  text,
  created_at       timestamptz not null default now()
);
-- the same bank payment can't be recorded twice
create unique index if not exists online_payouts_reference_key on public.online_payouts (lower(reference)) where reference is not null;
create index if not exists online_payouts_received_on_idx on public.online_payouts (received_on);

create table if not exists public.online_orders (
  id               uuid primary key default gen_random_uuid(),
  app              text not null check (app = btrim(app) and char_length(app) between 2 and 30),
  order_number     text check (order_number = btrim(order_number) and char_length(order_number) between 1 and 40),
  sold_on          date not null check (sold_on >= date '2020-01-01'),
  order_count      integer not null default 1 check (order_count between 1 and 2000),
  items            text check (char_length(items) between 1 and 300),
  sales            numeric(10, 2) not null check (sales > 0),
  deductions       numeric(10, 2) check (deductions >= 0 and deductions <= sales),   -- empty: not known yet
  payout           numeric(10, 2) generated always as (sales - deductions) stored,
  payout_id        uuid references public.online_payouts (id),                       -- empty: the app hasn't paid it yet
  paid_out_on      date,                                                             -- the day that payment reached the bank
  note             text check (char_length(note) between 1 and 200),
  created_by       uuid references auth.users (id) on delete set null,
  created_by_name  text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint online_orders_one_order_counts_once check (order_number is null or order_count = 1),
  constraint online_orders_paid_out_needs_deductions check (payout_id is null or deductions is not null),
  constraint online_orders_paid_out_together check ((payout_id is null) = (paid_out_on is null))
);
-- the same order, or the same app's total for a day, can't be written down twice
create unique index if not exists online_orders_number_key on public.online_orders (lower(app), lower(order_number)) where order_number is not null;
create unique index if not exists online_orders_day_total_key on public.online_orders (lower(app), sold_on) where order_number is null;
create index if not exists online_orders_sold_on_idx on public.online_orders (sold_on);
create index if not exists online_orders_payout_idx on public.online_orders (payout_id);

-- who wrote it down is filled in here, so it can't be somebody else; and an order in a payout keeps its app, date and money
create or replace function private.online_order_written()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.payout_id is not null then raise exception 'in_payout' using hint = 'Undo its payout first.'; end if;
    return old;
  end if;
  if tg_op = 'UPDATE' and old.payout_id is not null
     and (new.app, new.sold_on, new.order_count, new.sales, new.deductions) is distinct from (old.app, old.sold_on, old.order_count, old.sales, old.deductions) then
    raise exception 'in_payout' using hint = 'Undo its payout first.';
  end if;
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.created_by := auth.uid();
    new.created_by_name := (select s.full_name from public.staff_members s where s.user_id = auth.uid());
  else
    new.created_at := old.created_at;
    new.created_by_name := old.created_by_name;
    if new.created_by is not null then new.created_by := old.created_by; end if;   -- null: their login was deleted
  end if;
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function private.online_order_written() from public, anon, authenticated;
drop trigger if exists online_orders_written on public.online_orders;
create trigger online_orders_written before insert or update or delete on public.online_orders
  for each row execute function private.online_order_written();

alter table public.online_orders enable row level security;
revoke all on public.online_orders from anon, authenticated;
grant all on public.online_orders to service_role;
grant select, delete on public.online_orders to authenticated;
-- not payout_id and paid_out_on: only the functions below fill those in
grant insert (app, order_number, sold_on, order_count, items, sales, deductions, note),
      update (app, order_number, sold_on, order_count, items, sales, deductions, note) on public.online_orders to authenticated;
drop policy if exists "staff see online orders" on public.online_orders;
create policy "staff see online orders" on public.online_orders for select to authenticated
  using ((select private.current_staff_role()) in ('owner', 'manager', 'cashier'));
drop policy if exists "staff add online orders" on public.online_orders;
create policy "staff add online orders" on public.online_orders for insert to authenticated
  with check ((select private.current_staff_role()) in ('owner', 'manager', 'cashier'));
drop policy if exists "managers change online orders" on public.online_orders;
create policy "managers change online orders" on public.online_orders for update to authenticated
  using ((select private.current_staff_role()) in ('owner', 'manager'))
  with check ((select private.current_staff_role()) in ('owner', 'manager'));
drop policy if exists "managers remove online orders" on public.online_orders;
create policy "managers remove online orders" on public.online_orders for delete to authenticated
  using ((select private.current_staff_role()) in ('owner', 'manager'));

alter table public.online_payouts enable row level security;
revoke all on public.online_payouts from anon, authenticated;
grant all on public.online_payouts to service_role;
grant select on public.online_payouts to authenticated;   -- changes only through the functions below
drop policy if exists "staff see online payouts" on public.online_payouts;
create policy "staff see online payouts" on public.online_payouts for select to authenticated
  using ((select private.current_staff_role()) in ('owner', 'manager', 'cashier'));

/* Records one payment from an app and matches it to its orders, all or nothing. p_expected: the total the screen showed;
   if an order changed meanwhile it no longer adds up, and nothing is saved. */
create or replace function public.record_online_payout(p_order_ids uuid[], p_expected numeric, p_received numeric, p_received_on date, p_reference text, p_note text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_found integer; v_apps integer; v_unknown integer; v_paid integer; v_count integer;
  v_app text; v_from date; v_to date; v_expected numeric;
begin
  if private.current_staff_role() is null or private.current_staff_role() not in ('owner', 'manager') then
    raise exception 'not_allowed' using hint = 'The owner or a manager records payouts.';
  end if;
  perform 1 from public.online_orders where id = any (p_order_ids) order by id for update;   -- one payout at a time on an order
  select count(*), count(distinct lower(app)), count(*) filter (where payout is null), count(*) filter (where payout_id is not null),
         sum(order_count), min(app), min(sold_on), max(sold_on), coalesce(sum(payout), 0)
    into v_found, v_apps, v_unknown, v_paid, v_count, v_app, v_from, v_to, v_expected
    from public.online_orders where id = any (p_order_ids);
  if v_found = 0 then raise exception 'no_orders'; end if;
  if v_found <> (select count(distinct x) from unnest(p_order_ids) as x) or v_paid > 0 or v_unknown > 0 or v_expected is distinct from p_expected then
    raise exception 'orders_changed';
  end if;
  if v_apps > 1 then raise exception 'one_app'; end if;
  if p_received is null or p_received <= 0 then raise exception 'bad_amount'; end if;
  if p_received_on is null or p_received_on < v_to or p_received_on > (now() at time zone 'Asia/Kolkata')::date then raise exception 'bad_date'; end if;
  insert into public.online_payouts (app, from_on, to_on, order_count, expected, received, received_on, reference, note, created_by, created_by_name)
  values (v_app, v_from, v_to, v_count, v_expected, p_received, p_received_on, nullif(btrim(coalesce(p_reference, '')), ''), nullif(btrim(coalesce(p_note, '')), ''),
          auth.uid(), (select s.full_name from public.staff_members s where s.user_id = auth.uid()))
  returning id into v_id;
  update public.online_orders set payout_id = v_id, paid_out_on = p_received_on where id = any (p_order_ids);
  return v_id;
end;
$$;
revoke all on function public.record_online_payout(uuid[], numeric, numeric, date, text, text) from public, anon;
grant execute on function public.record_online_payout(uuid[], numeric, numeric, date, text, text) to authenticated;

/* A payout recorded by mistake: its orders wait for their payment again */
create or replace function public.undo_online_payout(p_payout_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.current_staff_role() is null or private.current_staff_role() not in ('owner', 'manager') then
    raise exception 'not_allowed' using hint = 'The owner or a manager undoes payouts.';
  end if;
  update public.online_orders set payout_id = null, paid_out_on = null where payout_id = p_payout_id;
  delete from public.online_payouts where id = p_payout_id;
  if not found then raise exception 'payout_not_found'; end if;
end;
$$;
revoke all on function public.undo_online_payout(uuid) from public, anon;
grant execute on function public.undo_online_payout(uuid) to authenticated;

-- the new page in Roles & permissions (024): managers and cashiers can open it, the kitchen can't
alter table public.role_page_access drop constraint if exists role_page_access_page_check;
alter table public.role_page_access add constraint role_page_access_page_check
  check (page in ('dashboard', 'live-orders', 'tables', 'payments', 'online-orders', 'refunds', 'menu', 'offers', 'customers', 'reports'));
insert into public.role_page_access (role, page, can_see)
values ('manager', 'online-orders', true), ('cashier', 'online-orders', true), ('kitchen', 'online-orders', false)
on conflict (role, page) do nothing;

commit;

notify pgrst, 'reload schema';

-- should say: ready
select case when to_regclass('public.online_orders') is not null and to_regclass('public.online_payouts') is not null
             and to_regprocedure('public.record_online_payout(uuid[], numeric, numeric, date, text, text)') is not null
             and (select count(*) from public.role_page_access where page = 'online-orders') = 3
       then 'ready' else 'not finished: run this file again' end as online_orders;
