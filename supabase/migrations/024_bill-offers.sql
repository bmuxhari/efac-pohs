-- Kaapi: the offers every bill gets (the Offers card on the order page), and the bill that gets a free beverage.
-- Run in Supabase > SQL Editor. It doesn't depend on 019 to 023, and running it again is safe.
--
--   5% off from ₹999, 10% off from ₹1,999. Any other offer (25%, 50%) is switched off, not deleted.
--   The treat wheel stays: one spin on an order of ₹4,000 or more.
--   The free treat after 5 stars is a beverage from ₹999 (a brownie, cookie or croissant from ₹499), not ₹1,000.
--   The 25% / 50% off on the 6th order is a loyalty reward (cafe_settings.reward_*, 023) and isn't changed here.
-- (The owner can change these later in admin > Offers.)

begin;

update public.order_offers set is_active = false where min_subtotal not in (999, 1999);

insert into public.order_offers (min_subtotal, percent_off, is_active)
values (999, 5, true), (1999, 10, true)
on conflict (min_subtotal) do update set percent_off = excluded.percent_off, is_active = true;

update public.cafe_settings set spin_min_order = 4000, star_min_order = 499, drink_min_order = 999 where id;

commit;

-- shows the offers now switched on: 999 / 5 and 1999 / 10
select min_subtotal, percent_off from public.order_offers where is_active order by min_subtotal;
