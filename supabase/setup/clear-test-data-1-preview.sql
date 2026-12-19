-- Clear test data, step 1 of 2: PREVIEW. Only reads, changes nothing. Safe to run as often as you like.
--
-- Shows what clear-test-data-2-delete.sql would keep and what it would delete:
--   KEEP      the real bills of 18 December 2026: 191, 192, 193, 194, 198, 199, 200 (every order on them)
--             and the customers on those bills
--   MISSING   a bill number from the list that isn't found (should show nothing)
--   DELETE    how many rows of each kind would go
--   NEXT BILL the bill number the next order would get afterwards (201)
--
-- Run it in Supabase > SQL Editor. Check the KEEP lines match your sheet before running step 2.

with
keep_numbers as (select unnest(array[191, 192, 193, 194, 198, 199, 200]::bigint[]) as n),
keep_orders as (select o.* from public.orders o where o.running_bill_number in (select n from keep_numbers)),
keep_customers as (select distinct customer_id as id from keep_orders where customer_id is not null),
lines as (
  -- the bills that stay
  select 1 as part, o.running_bill_number as sort_a, o.placed_at as sort_b, 'KEEP bill' as what,
    format('Bill %s · KOT %s · %s · table %s · %s people · %s%s · %s · ₹%s%s',
      o.running_bill_number, o.bill_number,
      to_char(o.placed_at at time zone 'Asia/Kolkata', 'DD Mon YYYY HH24:MI'),
      o.table_number, coalesce(o.people_count::text, '?'), o.customer_name,
      case when o.customer_id is null then ' (inactive)' else '' end,
      coalesce((select string_agg(i.quantity || ' x ' || i.item_name, '; ' order by i.id) from public.order_items i where i.order_id = o.id), 'no items'),
      o.total,
      case when o.status = 'cancelled' then ' · CANCELLED' else '' end) as detail
  from keep_orders o
  union all
  -- a bill number from the list that isn't there
  select 2, k.n, null, 'MISSING bill', format('Bill %s was not found', k.n)
  from keep_numbers k where not exists (select 1 from keep_orders o where o.running_bill_number = k.n)
  union all
  -- a kept bill that isn't from 18 December (should not happen)
  select 2, o.running_bill_number, null, 'CHECK date', format('Bill %s is from %s, not 18 Dec 2026', o.running_bill_number, (o.placed_at at time zone 'Asia/Kolkata')::date)
  from keep_orders o where o.placed_at is null or (o.placed_at at time zone 'Asia/Kolkata')::date <> date '2026-12-18'
  union all
  -- the customers that stay
  select 3, null, null, 'KEEP customer', format('%s · +91 %s', c.name, c.phone)
  from public.customers c where c.id in (select id from keep_customers)
  union all
  -- what goes
  select 4, 1, null, 'DELETE', format('%s orders (and their items, KOT prints, payment edits and complaints)',
    (select count(*) from public.orders where id not in (select id from keep_orders)))
  union all
  select 4, 2, null, 'DELETE', format('%s order items',
    (select count(*) from public.order_items where order_id not in (select id from keep_orders)))
  union all
  select 4, 3, null, 'DELETE', format('%s customers (and their logins, phone alerts and reward cards)',
    (select count(*) from public.customers where id not in (select id from keep_customers)))
  union all
  select 4, 4, null, 'DELETE', format('%s bill print requests',
    (select count(*) from public.bill_prints b where exists (select 1 from unnest(b.order_ids) u where u not in (select id from keep_orders))))
  union all
  select 4, 5, null, 'DELETE', format('%s login codes',
    (select count(*) from public.login_codes where phone not in (select c.phone from public.customers c where c.id in (select id from keep_customers))))
  union all
  select 5, null, null, 'NEXT BILL', format('The next order will get bill %s', coalesce((select max(running_bill_number) from keep_orders), 0) + 1)
)
select what, detail from lines order by part, sort_a nulls last, sort_b, detail;
