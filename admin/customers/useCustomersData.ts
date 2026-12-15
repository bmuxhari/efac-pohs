/* Customers from Supabase: who they are, their stars and rewards (kept up to date by every order, in
   place_customer_order), and a summary of their orders. Only owners and managers can read customers. */
import { AdminRequestError, adminRead, adminReadAll, needAdminSupabase } from "../supabase/adminSupabaseRequests";
import { ORDER_COLUMNS, toLiveOrder, type LiveOrder, type OrderRow } from "../live-orders/useLiveOrders";
import { STAR_RULE_COLUMNS, toStarRules, type StarRules } from "../offers/useOffersData";

export type CustomerSummary = {
  id: string;
  phone: string;
  name: string;
  since: number;           // when they first logged in
  stars: number;           // stars this month
  rewards: number;         // free desserts waiting to be used
  drinkStars: number;      // how many of those stars came from orders big enough for a free beverage
  drinks: number;          // free beverages waiting to be used
  orderCount: number;
  spent: number;
  lastVisit: number | null;
  ordersThisMonth: number;
};
export type { StarRules };
export type CustomersData = { customers: CustomerSummary[]; rules: StarRules; monthStart: number };

/* This month in India, as 'YYYY-MM' and as the moment it began (stars restart then) */
export function monthInIndia() {
  const month = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }).slice(0, 7);
  return { month, start: Date.parse(`${month}-01T00:00:00+05:30`) };
}

type CustomerRow = {
  id: string; phone: string; name: string; stars: number; drink_stars: number; stars_month: string; rewards: number; drinks: number; joined_at: string;
};
type OrderSumRow = { customer_id: string | null; total: number; placed_at: string };

export async function readCustomers(): Promise<CustomersData> {
  const supabase = needAdminSupabase();
  const { month, start } = monthInIndia();
  const [customerRows, orderRows, settings] = await Promise.all([
    adminReadAll<CustomerRow>((from, to) => supabase.from("customers").select("id, phone, name, stars, drink_stars, stars_month, rewards, drinks, joined_at").order("joined_at").order("id").range(from, to)),
    adminReadAll<OrderSumRow>((from, to) => supabase.from("orders").select("customer_id, total, placed_at").not("placed_at", "is", null).neq("status", "cancelled").order("id").range(from, to)), // cancelled orders aren't spending
    adminRead(supabase.from("cafe_settings").select(STAR_RULE_COLUMNS).maybeSingle()),
  ]);
  const ordersByCustomer = new Map<string, OrderSumRow[]>(); // orders from deleted accounts belong to nobody
  for (const row of orderRows) if (row.customer_id) ordersByCustomer.set(row.customer_id, [...(ordersByCustomer.get(row.customer_id) ?? []), row]);

  const customers = customerRows.map((row): CustomerSummary => {
    const orders = ordersByCustomer.get(row.id) ?? [];
    const times = orders.map((order) => Date.parse(order.placed_at));
    return {
      id: row.id, phone: row.phone, name: row.name, since: Date.parse(row.joined_at),
      // last month's stars don't count any more; rewards waiting don't run out
      stars: row.stars_month === month ? row.stars : 0,
      drinkStars: row.stars_month === month ? row.drink_stars : 0,
      rewards: row.rewards,
      drinks: row.drinks,
      orderCount: orders.length,
      spent: orders.reduce((sum, order) => sum + order.total, 0),
      lastVisit: times.length ? Math.max(...times) : null,
      ordersThisMonth: times.filter((time) => time >= start).length,
    };
  });
  const rulesRow = settings as unknown as Parameters<typeof toStarRules>[0] | null;
  if (!rulesRow) throw new AdminRequestError("The cafe's settings are missing in Supabase. Run npm run supabase:seed-menu.");
  return { customers, rules: toStarRules(rulesRow), monthStart: start };
}

/* One customer's 10 most recent orders, newest first, for the "See orders" window */
export async function readCustomerOrders(customerId: string): Promise<LiveOrder[]> {
  const rows = await adminRead(needAdminSupabase().from("orders").select(ORDER_COLUMNS)
    .eq("customer_id", customerId).not("placed_at", "is", null).order("placed_at", { ascending: false }).limit(10));
  return (rows as unknown as OrderRow[]).map(toLiveOrder);
}
