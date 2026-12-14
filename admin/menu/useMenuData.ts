/* The menu as the admin sees and changes it, straight from Supabase (menu_categories, menu_items).
   The customer site picks changes up within 30 seconds (server/api.js keeps a 30-second copy).
   Sold-out items stay here, so they can be switched back on. */
import { useCallback, useEffect, useState } from "react";
import { adminRead, adminSave, needAdminSupabase, problemMessage } from "../supabase/adminSupabaseRequests";

export type AdminMenuItem = {
  id: string;
  name: string;
  categoryId: string;
  note: string;              // shown under the name on the site, e.g. "Chef special" or "20 min"
  price: number;
  photo: string | null;      // path under public/images, e.g. "menu/latte.jpg"
  isAvailable: boolean;
  hasAddOns: boolean;        // false = no add-ons on this item, even if its category has some
  popularRank: number | null; // 1–4 = shown under "Popular drinks" on the home page
  sortOrder: number;
};
export type MenuCategory = { id: string; label: string };
export type MenuData = {
  items: AdminMenuItem[];
  categories: MenuCategory[];
  addOnsByCategory: Record<string, string[]>; // category id -> names of the add-ons its items can get (menu_add_on_rules)
};
export type MenuDataState = { status: "loading" } | { status: "problem"; message: string } | { status: "ready"; menu: MenuData };

// Drinks can be chosen for "Popular drinks" on the home page
export const DRINK_CATEGORY_IDS = ["hot-coffee", "iced-coffee", "frappes", "matcha", "shakes", "mocktails", "tea"];
export const POPULAR_DRINK_SLOTS = 4;

export const idFromName = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
/* The photo the customer site shows: the saved one, or menu/<id>.jpg when none is saved (server/supabase-menu.js does the same) */
export const sitePhotoPath = (item: AdminMenuItem) => item.photo || `menu/${item.id}.jpg`;

export async function readMenu(): Promise<MenuData> {
  const supabase = needAdminSupabase();
  const [categoryRows, itemRows, addOnRuleRows] = await Promise.all([
    adminRead(supabase.from("menu_categories").select("id, name, sort_order").order("sort_order").order("id")),
    adminRead(supabase.from("menu_items").select("id, category_id, name, note, price, photo_path, is_available, has_add_ons, popular_rank, sort_order").order("sort_order").order("id")),
    adminRead(supabase.from("menu_add_on_rules").select("category_id, add_on_item_id, sort_order").order("sort_order")),
  ]);
  const categories = categoryRows.map((row) => ({ id: row.id as string, label: row.name as string }));
  const categoryPlace = new Map(categories.map((category, place) => [category.id, place]));
  const items = itemRows
    .map((row): AdminMenuItem => ({
      id: row.id, name: row.name, categoryId: row.category_id, note: row.note, price: row.price, photo: row.photo_path,
      isAvailable: row.is_available, hasAddOns: row.has_add_ons !== false, popularRank: row.popular_rank, sortOrder: row.sort_order,
    }))
    .sort((a, b) => (categoryPlace.get(a.categoryId) ?? 999) - (categoryPlace.get(b.categoryId) ?? 999) || a.sortOrder - b.sortOrder);
  const addOnsByCategory: Record<string, string[]> = {};
  for (const rule of addOnRuleRows) {
    const addOn = items.find((item) => item.id === rule.add_on_item_id);
    if (addOn) (addOnsByCategory[rule.category_id] ||= []).push(addOn.name);
  }
  return { items, categories, addOnsByCategory };
}

/* Loads the menu once; reload() fetches it again after a change, keeping the old one on screen meanwhile */
export function useMenuData() {
  const [state, setState] = useState<MenuDataState>({ status: "loading" });
  const reload = useCallback(async () => {
    try { setState({ status: "ready", menu: await readMenu() }); }
    catch (problem) { setState((current) => (current.status === "ready" ? current : { status: "problem", message: problemMessage(problem) })); }
  }, []);
  useEffect(() => { void reload(); }, [reload]);
  return { state, reload };
}

/* ---------- changes (each one throws AdminRequestError with a message for the toast) ---------- */

const ITEM_MESSAGES = { "23505": "An item with this name is already on the menu." };

/* A new item goes to the end of its category; an item moved to another category goes to the end of that one */
export async function saveMenuItem(item: AdminMenuItem, isNew: boolean, allItems: AdminMenuItem[]) {
  const supabase = needAdminSupabase();
  const before = allItems.find((existing) => existing.id === item.id);
  const lastInCategory = Math.max(0, ...allItems.filter((existing) => existing.categoryId === item.categoryId).map((existing) => existing.sortOrder));
  const sortOrder = isNew || before?.categoryId !== item.categoryId ? lastInCategory + 10 : item.sortOrder;
  const row = { category_id: item.categoryId, name: item.name, note: item.note, price: item.price, is_available: item.isAvailable, has_add_ons: item.hasAddOns, sort_order: sortOrder };
  if (isNew) {
    await adminSave(supabase.from("menu_items").insert({ id: item.id, photo_path: item.photo, ...row }).select("id"), { mustChangeRows: true, messages: ITEM_MESSAGES });
  } else {
    await adminSave(supabase.from("menu_items").update(row).eq("id", item.id).select("id"), { mustChangeRows: true, messages: ITEM_MESSAGES });
  }
}

export async function setMenuItemAvailability(itemId: string, isAvailable: boolean) {
  await adminSave(needAdminSupabase().from("menu_items").update({ is_available: isAvailable }).eq("id", itemId).select("id"), { mustChangeRows: true });
}

/* Past orders keep their own copy of the name and price, so removing an item doesn't change them */
export async function removeMenuItem(itemId: string) {
  await adminSave(needAdminSupabase().from("menu_items").delete().eq("id", itemId).select("id"), { mustChangeRows: true });
}

/* Saves the popular drinks in this order (1, 2, 3 …). Clears the old numbers first, because two items can't share one. */
export async function savePopularDrinks(itemIds: string[]) {
  const supabase = needAdminSupabase();
  await adminSave(supabase.from("menu_items").update({ popular_rank: null }).not("popular_rank", "is", null).select("id"));
  for (const [place, itemId] of itemIds.entries()) {
    await adminSave(supabase.from("menu_items").update({ popular_rank: place + 1 }).eq("id", itemId).select("id"), { mustChangeRows: true });
  }
}
