/* Reads the menu and the cafe's rules from Supabase (supabase/migrations/003_menu-and-rules.sql) and shapes them
   the way menu-data.js has always had them, so applyMenu() can swap them in. Sold-out items are left out. */

const answer = ({ data, error }, table) => {
  if (error) throw new Error(`${table}: ${error.message}`);
  return data;
};

export async function readMenuFromSupabase(supabase) {
  const [categoryRows, itemRows, addOnRows, settings, offerRows, prizeRows] = await Promise.all([
    supabase.from("menu_categories").select("id, name, cover_item_id, sort_order").order("sort_order").order("id").then((r) => answer(r, "menu_categories")),
    supabase.from("menu_items").select("id, category_id, name, note, price, photo_path, is_available, has_add_ons, popular_rank, sort_order").order("sort_order").order("id").then((r) => answer(r, "menu_items")),
    supabase.from("menu_add_on_rules").select("category_id, add_on_item_id, sort_order").order("sort_order").then((r) => answer(r, "menu_add_on_rules")),
    // every column, so the site keeps working before 010_removed-tables.sql has been run (no removed_tables yet)
    supabase.from("cafe_settings").select("*").maybeSingle().then((r) => answer(r, "cafe_settings")),
    supabase.from("order_offers").select("min_subtotal, percent_off").eq("is_active", true).order("min_subtotal").then((r) => answer(r, "order_offers")),
    supabase.from("wheel_prizes").select("name, photo_item_id, is_active").order("sort_order").order("name").then((r) => answer(r, "wheel_prizes")),
  ]);
  if (!settings) throw new Error("cafe_settings is empty. Run npm run supabase:seed-menu.");

  const categoryOrder = new Map(categoryRows.map((c, i) => [c.id, i]));
  const items = itemRows
    .filter((i) => i.is_available && categoryOrder.has(i.category_id))
    .sort((a, b) => categoryOrder.get(a.category_id) - categoryOrder.get(b.category_id) || a.sort_order - b.sort_order)
    .map((i) => ({ id: i.id, cat: i.category_id, name: i.name, desc: i.note, price: i.price, img: i.photo_path || `menu/${i.id}.jpg`,
      ...(i.has_add_ons === false ? { noAddOns: true } : {}) })); // add-ons switched off for this item (migration 008)
  if (!items.length) throw new Error("menu_items has nothing on sale. Run npm run supabase:seed-menu, or mark items available.");
  const onSale = new Set(items.map((i) => i.id));

  // a category shows only if something in it is on sale; its picture falls back to its first item
  const categories = categoryRows
    .map((c) => {
      const first = items.find((i) => i.cat === c.id);
      return first && [c.id, c.name, onSale.has(c.cover_item_id) ? c.cover_item_id : first.id];
    })
    .filter(Boolean);

  const addOns = {};
  for (const rule of addOnRows) (addOns[rule.category_id] ||= []).push(rule.add_on_item_id);

  const popular = itemRows
    .filter((i) => i.popular_rank && onSale.has(i.id))
    .sort((a, b) => a.popular_rank - b.popular_rank)
    .map((i) => i.id);

  return {
    categories, items, addOns, popular,
    rules: {
      tables: settings.table_count, removedTables: settings.removed_tables || [], starsNeeded: settings.stars_needed,
      drinkMinOrder: settings.drink_min_order, starMinOrder: settings.star_min_order,
      // the gold reward's two levels, smallest first (supabase/migrations/006_drink-stars.sql)
      rewardTiers: [[settings.reward_low_min, settings.reward_low_percent], [settings.reward_high_min, settings.reward_high_percent]],
      spinMinOrder: settings.spin_min_order, wheelIsOn: settings.wheel_is_on,
    },
    offers: offerRows.map((o) => [o.min_subtotal, o.percent_off]),
    prizes: prizeRows.filter((p) => p.is_active).map((p) => p.name),
    prizePhotos: Object.fromEntries(prizeRows.filter((p) => p.photo_item_id).map((p) => [p.name, p.photo_item_id])), // old prizes too, for old orders
  };
}
