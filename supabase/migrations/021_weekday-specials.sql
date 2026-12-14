-- Kaapi: two new dishes for the Monday and Wednesday specials.
-- Run once in Supabase > SQL Editor, after 020_dessert-stars.sql.
--
-- Chat Pizza, Basil Pasta and Melanzane Parmigiana are 20% off on Mondays and Wednesdays, 11am to 4pm
-- (India time). The site shows the specials only then and the server charges the special price only then
-- (SPECIALS in menu-data.js). Melanzane Parmigiana is already on the menu; this adds the other two.
-- Marking a dish sold out in admin > Menu also takes it out of the specials.

begin;

insert into public.menu_items (id, category_id, name, note, price, photo_path, sort_order)
values
  ('chat-pizza',  'pide',  'Chat Pizza',  '', 295, 'menu/chat-pizza.jpg',
   coalesce((select max(sort_order) + 1 from public.menu_items where category_id = 'pide'), 0)),
  ('basil-pasta', 'pasta', 'Basil Pasta', '', 285, 'menu/basil-pasta.jpg',
   coalesce((select max(sort_order) + 1 from public.menu_items where category_id = 'pasta'), 0))
on conflict (id) do nothing;

commit;
