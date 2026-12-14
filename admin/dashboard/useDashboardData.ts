/* The Dashboard's real numbers from Supabase: the last 14 days of orders (plus any older one still open),
   the number of tables, and which of today's customers had ordered before today. */
import { adminRead, adminReadAll, needAdminSupabase } from "../supabase/adminSupabaseRequests";
import { DAY, startOfDay } from "../sample-data/sampleCafeHistory";
import { readOrders, type LiveOrder } from "../live-orders/useLiveOrders";

export type DashboardData = {
  orders: LiveOrder[];
  tableCount: number;
  returningCustomerIds: Set<string>; // today's customers who had ordered before today
};

export async function readDashboard(): Promise<DashboardData> {
  const supabase = needAdminSupabase();
  const todayStart = startOfDay(Date.now());
  const fourteenDaysAgo = new Date(todayStart - 13 * DAY).toISOString();
  const [orders, settings] = await Promise.all([
    readOrders((query) => query.or(`placed_at.gte.${fourteenDaysAgo},status.neq.served`)),
    adminRead(supabase.from("cafe_settings").select("*").maybeSingle()), // every column: removed_tables may not exist yet
  ]);
  const todaysCustomerIds = [...new Set(orders.filter((order) => order.placedAt >= todayStart).map((order) => order.customerId).filter((id): id is string => Boolean(id)))]; // a deleted account's orders have none
  const earlierOrders = todaysCustomerIds.length
    ? await adminReadAll<{ customer_id: string }>((from, to) => supabase.from("orders").select("customer_id")
      .in("customer_id", todaysCustomerIds).lt("placed_at", new Date(todayStart).toISOString()).neq("status", "cancelled").order("id").range(from, to))
    : [];
  return {
    orders,
    // tables in use: 1 to table_count, less any removed (010_removed-tables.sql)
    tableCount: Math.max(0, ((settings as { table_count: number } | null)?.table_count ?? 0) - ((settings as { removed_tables?: number[] } | null)?.removed_tables?.length ?? 0)),
    returningCustomerIds: new Set(earlierOrders.map((row) => row.customer_id)),
  };
}
