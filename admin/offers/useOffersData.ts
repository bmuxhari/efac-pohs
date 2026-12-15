/* Offers, straight from Supabase: bill offers (order_offers), star rules and the treat wheel (cafe_settings,
   wheel_prizes), and this month's real orders for the numbers at the top.
   The customer site picks changes up within 30 seconds (server/api.js keeps a 30-second copy). */
import { useCallback, useEffect, useState } from "react";
import { stockStateOf } from "../menu/useMenuData";
import { AdminRequestError, adminRead, adminSave, needAdminSupabase, problemMessage } from "../supabase/adminSupabaseRequests";

export type BillOffer = { id: number | null; minSpend: number; percent: number; isOn: boolean }; // id null = new
/* The loyalty stars (supabase/migrations/032_loyalty-rules.sql). Each order of goldMinOrder or more (star_min_order in
   Supabase; food and drink, before any discount) earns one. starsNeeded in a month: the next order of that size gets a treat
   free, a beverage if every one of those orders was drinkMinOrder (drink_min_order) or more, or else a dessert; and lowPercent
   off from lowMin, highPercent off from highMin. No spin of the wheel on that order. */
export type StarRules = {
  starsNeeded: number;
  drinkMinOrder: number;
  goldMinOrder: number;
  lowMin: number; lowPercent: number;
  highMin: number; highPercent: number;
};
export const STAR_RULE_COLUMNS = "stars_needed, drink_min_order, star_min_order, reward_low_min, reward_low_percent, reward_high_min, reward_high_percent";
type StarRulesRow = {
  stars_needed: number; drink_min_order: number; star_min_order: number;
  reward_low_min: number; reward_low_percent: number; reward_high_min: number; reward_high_percent: number;
};
export const toStarRules = (row: StarRulesRow): StarRules => ({
  starsNeeded: row.stars_needed, drinkMinOrder: row.drink_min_order, goldMinOrder: row.star_min_order,
  lowMin: row.reward_low_min, lowPercent: row.reward_low_percent, highMin: row.reward_high_min, highPercent: row.reward_high_percent,
});
/* prizeItemIds: treat name → the menu product it is (wheel_prizes.photo_item_id), whose photo shows when it's won */
export type TreatWheel = { minOrder: number; prizes: string[]; isOn: boolean; prizeItemIds: Record<string, string | null> };
/* a product from Menu & pricing, to pick as a treat. isInStock false = marked sold out, or its stock has run out:
   it can't be picked, and if it is on the wheel already the customer's wheel leaves it out until it's back */
export type MenuProduct = { id: string; name: string; categoryName: string; isInStock: boolean };
export const isTreatInStock = (prize: string, prizeItemIds: TreatWheel["prizeItemIds"], menuProducts: MenuProduct[]) =>
  menuProducts.some((product) => product.id === prizeItemIds[prize] && product.isInStock);
export type OrderForOffers = { discount: number; drinkOff: number; dessertOff: number; percent: number; usedReward: boolean; hadFreeDrink: boolean; hadFreeDessert: boolean; hasSpin: boolean };
export type OffersData = {
  billOffers: BillOffer[];
  starRules: StarRules;
  treatWheel: TreatWheel;
  menuProducts: MenuProduct[];        // everything in Menu & pricing, in menu order
  ordersThisMonth: OrderForOffers[];
};
type SettingsRow = StarRulesRow & { spin_min_order: number; wheel_is_on: boolean };
export type OffersDataState = { status: "loading" } | { status: "problem"; message: string } | { status: "ready"; offers: OffersData };

/* Midnight on the 1st of this month, in India (stars and these numbers both start then) */
function monthStartInIndia() {
  const month = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }).slice(0, 7);
  return new Date(`${month}-01T00:00:00+05:30`).toISOString();
}

export async function readOffers(): Promise<OffersData> {
  const supabase = needAdminSupabase();
  const [offerRows, settingsRow, prizeRows, orderRows, categoryRows, itemRows] = await Promise.all([
    adminRead(supabase.from("order_offers").select("id, min_subtotal, percent_off, is_active").order("min_subtotal")),
    adminRead(supabase.from("cafe_settings").select(`${STAR_RULE_COLUMNS}, spin_min_order, wheel_is_on`).maybeSingle()),
    adminRead(supabase.from("wheel_prizes").select("name, photo_item_id, is_active, sort_order").order("sort_order").order("name")),
    adminRead(supabase.from("orders").select("discount, drink_off, dessert_off, discount_percent, used_reward, free_drink_id, free_dessert_id, has_spin").not("placed_at", "is", null).neq("status", "cancelled").gte("placed_at", monthStartInIndia())), // a cancelled order's discount was never given
    adminRead(supabase.from("menu_categories").select("id, name").order("sort_order").order("id")),
    adminRead(supabase.from("menu_items").select("id, category_id, name, is_available, track_stock, stock_unit, stock_left, stock_per_order, low_stock_at").order("sort_order").order("id")),
  ]);
  const settings = settingsRow as unknown as SettingsRow | null;
  if (!settings) throw new AdminRequestError("The cafe's settings are missing in Supabase. Run npm run supabase:seed-menu.");
  return {
    billOffers: offerRows.map((row) => ({ id: row.id, minSpend: row.min_subtotal, percent: row.percent_off, isOn: row.is_active })),
    starRules: toStarRules(settings),
    treatWheel: { minOrder: settings.spin_min_order, isOn: settings.wheel_is_on, prizes: prizeRows.filter((row) => row.is_active && row.photo_item_id).map((row) => row.name), // no photo_item_id: its product was deleted
      prizeItemIds: Object.fromEntries(prizeRows.map((row) => [row.name, row.photo_item_id])) },
    menuProducts: categoryRows.flatMap((category) => itemRows.filter((item) => item.category_id === category.id)
      .map((item) => ({ id: item.id, name: item.name, categoryName: category.name, isInStock: item.is_available && stockStateOf({ isTracked: item.track_stock, unit: item.stock_unit, left: Number(item.stock_left), perOrder: Number(item.stock_per_order), lowAt: Number(item.low_stock_at) }) !== "out-of-stock" }))),
    ordersThisMonth: orderRows.map((row) => ({
      discount: row.discount, drinkOff: row.drink_off, dessertOff: row.dessert_off ?? 0, percent: row.discount_percent,
      usedReward: row.used_reward, hadFreeDrink: Boolean(row.free_drink_id), hadFreeDessert: Boolean(row.free_dessert_id), hasSpin: row.has_spin,
    })),
  };
}

/* Loads once; reload() fetches again after a change, keeping the old numbers on screen meanwhile */
export function useOffersData() {
  const [state, setState] = useState<OffersDataState>({ status: "loading" });
  const reload = useCallback(async () => {
    try { setState({ status: "ready", offers: await readOffers() }); }
    catch (problem) { setState((current) => (current.status === "ready" ? current : { status: "problem", message: problemMessage(problem) })); }
  }, []);
  useEffect(() => { void reload(); }, [reload]);
  return { state, reload };
}

/* ---------- changes (each one throws AdminRequestError with a message for the toast) ---------- */

const OFFER_MESSAGES = { "23505": "There's already an offer from this amount." };

export async function saveBillOffer(offer: BillOffer) {
  const supabase = needAdminSupabase();
  const row = { min_subtotal: offer.minSpend, percent_off: offer.percent, is_active: offer.isOn };
  if (offer.id === null) await adminSave(supabase.from("order_offers").insert(row).select("id"), { mustChangeRows: true, messages: OFFER_MESSAGES });
  else await adminSave(supabase.from("order_offers").update(row).eq("id", offer.id).select("id"), { mustChangeRows: true, messages: OFFER_MESSAGES });
}

export async function setBillOfferOn(offerId: number, isOn: boolean) {
  await adminSave(needAdminSupabase().from("order_offers").update({ is_active: isOn }).eq("id", offerId).select("id"), { mustChangeRows: true });
}

export async function removeBillOffer(offerId: number) {
  await adminSave(needAdminSupabase().from("order_offers").delete().eq("id", offerId).select("id"), { mustChangeRows: true });
}

export async function saveStarRules(rules: StarRules) {
  await adminSave(needAdminSupabase().from("cafe_settings")
    .update({
      stars_needed: rules.starsNeeded, drink_min_order: rules.drinkMinOrder, star_min_order: rules.goldMinOrder,
      reward_low_min: rules.lowMin, reward_low_percent: rules.lowPercent, reward_high_min: rules.highMin, reward_high_percent: rules.highPercent,
    })
    .eq("id", true).select("id"), { mustChangeRows: true });
}

/* The wheel's settings, then its treats: the ones listed are switched on (new ones added) in this order;
   treats taken off are switched off rather than deleted, so old orders keep their photo. */
export async function saveTreatWheel(wheel: TreatWheel, before: OffersData) {
  const supabase = needAdminSupabase();
  await adminSave(supabase.from("cafe_settings").update({ spin_min_order: wheel.minOrder, wheel_is_on: wheel.isOn }).eq("id", true).select("id"), { mustChangeRows: true });
  await adminSave(supabase.from("wheel_prizes")
    .upsert(wheel.prizes.map((name, place) => ({ name, photo_item_id: wheel.prizeItemIds[name] ?? null, is_active: true, sort_order: (place + 1) * 10 })), { onConflict: "name" })
    .select("name"), { mustChangeRows: wheel.prizes.length > 0 });
  for (const name of before.treatWheel.prizes.filter((prize) => !wheel.prizes.includes(prize))) {
    await adminSave(supabase.from("wheel_prizes").update({ is_active: false }).eq("name", name).select("name"), { mustChangeRows: true });
  }
}
