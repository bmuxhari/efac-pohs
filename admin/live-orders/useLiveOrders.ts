/* Real orders from Supabase for Live orders (and the Dashboard, Tables, Payments, Reports and Customers).
   Orders don't move through steps any more: once placed, an order is "new" until someone on the staff opens it here,
   then it is "seen" for everybody (025_order-seen.sql). The sidebar shows how many are new. */
import { AdminRequestError, adminReadAll, explainSupabaseError, needAdminSupabase } from "../supabase/adminSupabaseRequests";
import { startOfDay } from "../sample-data/sampleCafeHistory";

// Older orders may still say preparing, ready or served from before the steps were taken away; new ones stay "placed"
export type LiveOrderStatus = "placed" | "preparing" | "ready" | "served";
export type LiveOrderItem = { id: string; name: string; price: number; qty: number };
export type LiveOrder = {
  id: string;
  number: number;
  table: number;
  customerId: string | null; // null once the customer has deleted their account (009_push-and-delete.sql)
  customerName: string;
  items: LiveOrderItem[];
  subtotal: number;
  freeDrinkName: string | null; // the drink that came off with drink stars
  drinkOff: number;
  freeDessertName: string | null; // the dessert that came off with dessert stars
  dessertOff: number;
  percent: number;
  usedReward: boolean;          // a star reward was used: a free dessert (older orders: a percent off)
  discount: number;
  total: number;                // subtotal − drinkOff − dessertOff − discount
  status: LiveOrderStatus;
  placedAt: number;
  starEarned: boolean;          // a dessert star
  drinkStarEarned: boolean;
  spin: boolean;          // ordered enough for a spin of the treat wheel
  prize: string | null;   // what the wheel gave, once they spun
  isNew: boolean;         // nobody on the staff has opened it yet (only read by Live orders; false elsewhere)
};

export const ORDER_COLUMNS = "id, order_number, customer_id, customer_name, table_number, subtotal, free_drink_name, drink_off, free_dessert_name, dessert_off, discount, discount_percent, used_reward, total, " +
  "status, star_earned, drink_star_earned, has_spin, prize, placed_at, order_items(id, menu_item_id, item_name, unit_price, quantity)";
// Live orders also reads whether each order has been opened (025_order-seen.sql)
const LIVE_COLUMNS = ORDER_COLUMNS + ", seen_at";

type OrderItemRow = { id: number; menu_item_id: string; item_name: string; unit_price: number; quantity: number };
export type OrderRow = {
  id: string; order_number: number; customer_id: string | null; customer_name: string; table_number: number;
  subtotal: number; free_drink_name: string | null; drink_off: number; free_dessert_name: string | null; dessert_off: number; discount: number; discount_percent: number; used_reward: boolean; total: number;
  status: LiveOrderStatus; star_earned: boolean; drink_star_earned: boolean; has_spin: boolean; prize: string | null;
  placed_at: string; seen_at?: string | null; order_items: OrderItemRow[];
};

export const toLiveOrder = (row: OrderRow): LiveOrder => ({
  id: row.id, number: row.order_number, table: row.table_number, customerId: row.customer_id, customerName: row.customer_name,
  items: [...row.order_items].sort((a, b) => a.id - b.id).map((item) => ({ id: item.menu_item_id, name: item.item_name, price: item.unit_price, qty: item.quantity })),
  subtotal: row.subtotal, freeDrinkName: row.free_drink_name, drinkOff: row.drink_off, freeDessertName: row.free_dessert_name, dessertOff: row.dessert_off ?? 0,
  percent: row.discount_percent, usedReward: row.used_reward, discount: row.discount, total: row.total,
  status: row.status, placedAt: Date.parse(row.placed_at), starEarned: row.star_earned, drinkStarEarned: row.drink_star_earned,
  spin: row.has_spin, prize: row.prize, isNew: row.seen_at === null,
});

/* Placed orders that match "narrow", oldest first, every one of them (in batches).
   Cancelled orders are left out: they aren't being made, don't use a table and aren't sales (014_order-cancel.sql). */
export async function readOrders(narrow: (query: any) => any, columns = ORDER_COLUMNS): Promise<LiveOrder[]> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const supabase = needAdminSupabase();
  const rows = await adminReadAll<OrderRow>((from, to) =>
    narrow(supabase.from("orders").select(columns).not("placed_at", "is", null).neq("status", "cancelled")).order("placed_at").order("id").range(from, to));
  return rows.map(toLiveOrder);
}

const SEEN_MISSING = "New-order marks aren't set up yet. Run supabase/migrations/025_order-seen.sql in the Supabase SQL Editor.";
const isSeenMissing = (error: { code?: string; message?: string }) => error.code === "42703" || error.code === "PGRST204" || /seen_at/.test(error.message ?? "");

// Live orders sends this when an order is opened or cancelled, so the sidebar badge drops straight away (useNewOrderCount.ts)
export const ORDERS_SEEN_EVENT = "kaapi:orders-seen";

/* How many orders nobody has opened yet (any day): the sidebar badge and the New card */
export async function readNewOrderCount(): Promise<number> {
  const { count, error } = await needAdminSupabase().from("orders").select("id", { count: "exact", head: true })
    .not("placed_at", "is", null).neq("status", "cancelled").is("seen_at", null);
  if (error) throw new AdminRequestError(isSeenMissing(error) ? SEEN_MISSING : explainSupabaseError(error));
  return count ?? 0;
}

/* Today's orders with their new marks (Live orders; the counts and tables are added in useLiveToday.ts) */
export function readTodayLiveOrders(): Promise<LiveOrder[]> {
  const todayStart = new Date(startOfDay(Date.now())).toISOString();
  return readOrders((query) => query.gte("placed_at", todayStart), LIVE_COLUMNS);
}

/* Orders placed between two moments ("to" not included), for dates other than today.
   key says which dates the page asked for, so an answer for older dates is never shown for new ones. */
export type OrderRange = { key: string; from: number; to: number };
export type RangeOrders = { orders: LiveOrder[]; range: OrderRange };
export async function readOrdersBetween(range: OrderRange): Promise<RangeOrders> {
  const orders = await readOrders((query) => query.gte("placed_at", new Date(range.from).toISOString()).lt("placed_at", new Date(range.to).toISOString()), LIVE_COLUMNS);
  return { orders, range };
}

/* Opening an order marks it seen for everybody. Only the first opening counts; a second tap changes nothing. */
export async function markOrderSeen(order: { id: string }): Promise<void> {
  const { error } = await needAdminSupabase().rpc("mark_order_seen", { p_order_id: order.id });
  if (error) throw new AdminRequestError(isSeenMissing(error) || /mark_order_seen/.test(error.message) || error.code === "PGRST202" ? SEEN_MISSING : explainSupabaseError(error));
}

/* Cancels an order that isn't paid yet, with the reason (an emergency, the guest had to leave). Owner or manager only.
   Supabase does it in one safe step (cancel_order, 014_order-cancel.sql): the order stays in the records as cancelled,
   isn't a sale any more, and the customer's rewards and stars are put right. Returns whether its table is free now. */
export const CANCEL_REASON_MIN = 5, CANCEL_REASON_MAX = 300;
const CANCEL_PROBLEMS: Record<string, string> = {
  not_allowed: "Only the owner or a manager can cancel an order.",
  reason_needed: `Please write why the order is cancelled (at least ${CANCEL_REASON_MIN} letters).`,
  already_cancelled: "This order was already cancelled.",
  already_paid: "This order is already paid, so it can't be cancelled. It needs a refund instead.",
  order_not_found: "That order isn't there any more.",
};
export async function cancelOrder(order: { id: string }, reason: string): Promise<{ tableFreed: boolean }> {
  const supabase = needAdminSupabase();
  const { data, error } = await supabase.rpc("cancel_order", { p_order_id: order.id, p_reason: reason.trim() });
  if (error) {
    const known = Object.keys(CANCEL_PROBLEMS).find((code) => error.message === code);
    if (known) throw new AdminRequestError(CANCEL_PROBLEMS[known]);
    if (error.code === "PGRST202" || /cancel_order/.test(error.message)) {
      throw new AdminRequestError("Cancelling isn't set up yet. Run supabase/migrations/014_order-cancel.sql in the Supabase SQL Editor.");
    }
    throw new AdminRequestError(explainSupabaseError(error));
  }
  tellCustomer(); // "your order was cancelled" reaches their phone straight away
  return { tableFreed: Boolean((data as { table_freed?: boolean } | null)?.table_freed) };
}

/* asks the ordering server to send the customer their "order cancelled" notification now (server/api.js).
   If it can't be reached, the server still sends it on its next look at the open orders. */
function tellCustomer() {
  fetch("/api/order-news", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}", keepalive: true }).catch(() => {});
}
