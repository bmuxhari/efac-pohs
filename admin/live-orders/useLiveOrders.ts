/* Real orders from Supabase for Live orders (and the Dashboard's "Right now").
   Moving an order on follows the kitchen screen's rules (server/api.js, POST /api/kitchen), so the two always agree. */
import { adminReadAll, adminSave, needAdminSupabase } from "../supabase/adminSupabaseRequests";
import { startOfDay } from "../sample-data/sampleCafeHistory";

// The same order steps as the customer site and kitchen screen: placed = New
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
  percent: number;
  usedReward: boolean;          // a gold reward was used
  discount: number;
  total: number;                // subtotal − drinkOff − discount
  status: LiveOrderStatus;
  placedAt: number;
  starEarned: boolean;          // a gold star
  drinkStarEarned: boolean;
  spin: boolean;          // ordered enough for a spin of the treat wheel
  prize: string | null;   // what the wheel gave, once they spun
  prizeGiven: boolean;
};

export const ORDER_COLUMNS = "id, order_number, customer_id, customer_name, table_number, subtotal, free_drink_name, drink_off, discount, discount_percent, used_reward, total, " +
  "status, star_earned, drink_star_earned, has_spin, prize, prize_given, placed_at, order_items(id, menu_item_id, item_name, unit_price, quantity)";

type OrderItemRow = { id: number; menu_item_id: string; item_name: string; unit_price: number; quantity: number };
export type OrderRow = {
  id: string; order_number: number; customer_id: string | null; customer_name: string; table_number: number;
  subtotal: number; free_drink_name: string | null; drink_off: number; discount: number; discount_percent: number; used_reward: boolean; total: number;
  status: LiveOrderStatus; star_earned: boolean; drink_star_earned: boolean; has_spin: boolean; prize: string | null; prize_given: boolean;
  placed_at: string; order_items: OrderItemRow[];
};

export const toLiveOrder = (row: OrderRow): LiveOrder => ({
  id: row.id, number: row.order_number, table: row.table_number, customerId: row.customer_id, customerName: row.customer_name,
  items: [...row.order_items].sort((a, b) => a.id - b.id).map((item) => ({ id: item.menu_item_id, name: item.item_name, price: item.unit_price, qty: item.quantity })),
  subtotal: row.subtotal, freeDrinkName: row.free_drink_name, drinkOff: row.drink_off,
  percent: row.discount_percent, usedReward: row.used_reward, discount: row.discount, total: row.total,
  status: row.status, placedAt: Date.parse(row.placed_at), starEarned: row.star_earned, drinkStarEarned: row.drink_star_earned,
  spin: row.has_spin, prize: row.prize, prizeGiven: row.prize_given,
});

/* Placed orders that match "narrow", oldest first, every one of them (in batches) */
export async function readOrders(narrow: (query: any) => any): Promise<LiveOrder[]> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const supabase = needAdminSupabase();
  const rows = await adminReadAll<OrderRow>((from, to) =>
    narrow(supabase.from("orders").select(ORDER_COLUMNS).not("placed_at", "is", null)).order("placed_at").order("id").range(from, to));
  return rows.map(toLiveOrder);
}

/* Today's orders, plus any older one still being looked after (not served, or a wheel treat not yet given) */
export function readLiveOrders() {
  const todayStart = new Date(startOfDay(Date.now())).toISOString();
  return readOrders((query) => query.or(`placed_at.gte.${todayStart},status.neq.served,and(prize.not.is.null,prize_given.is.false)`));
}

export const NEXT_STATUS: Partial<Record<LiveOrderStatus, LiveOrderStatus>> = { placed: "preparing", preparing: "ready", ready: "served" };

/* One step on: New → Preparing → Ready → Served, or "treat served" after that.
   Only changes the order if it is still where this screen saw it, so a double tap, or the kitchen screen
   moving it at the same moment, never skips a step. Returns false if it had already moved on. */
export async function moveOrderOn(order: LiveOrder): Promise<boolean> {
  const supabase = needAdminSupabase();
  if (order.status === "served" && order.prize && !order.prizeGiven) {
    const rows = await adminSave(supabase.from("orders").update({ prize_given: true }).eq("id", order.id).eq("prize_given", false).select("id"));
    return Boolean(rows?.length);
  }
  const nextStatus = NEXT_STATUS[order.status];
  if (!nextStatus) return false;
  // serving the food with a won treat serves the treat too
  const change = nextStatus === "served" && order.prize ? { status: nextStatus, prize_given: true } : { status: nextStatus };
  const rows = await adminSave(supabase.from("orders").update(change).eq("id", order.id).eq("status", order.status).select("id"));
  if (rows?.length) tellCustomer();
  return Boolean(rows?.length);
}

/* asks the ordering server to send the customer their "being prepared" or "ready" notification now (server/api.js).
   If it can't be reached, the server still sends it on its next look at the open orders. */
function tellCustomer() {
  fetch("/api/order-news", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}", keepalive: true }).catch(() => {});
}
