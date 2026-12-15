/* The Dashboard's real numbers from Supabase: the last 14 days of orders, how many orders nobody has opened yet,
   the tables (and which are in use) and which of today's customers had ordered before today. */
import { adminReadAll, needAdminSupabase } from "../supabase/adminSupabaseRequests";
import { DAY, startOfDay } from "../sample-data/sampleCafeHistory";
import { readNewOrderCount, readOrders, type LiveOrder } from "../live-orders/useLiveOrders";
import { readTables, summariseTables } from "../tables/useTablesData";

export type DashboardData = {
  orders: LiveOrder[];
  newCount: number | null;           // null until 024_order-seen.sql has been run
  tableCount: number;                // tables in use by the café (removed ones left out)
  tablesInUse: number;               // with guests: from the first order until everyone has paid or it's cleared
  returningCustomerIds: Set<string>; // today's customers who had ordered before today
};

export async function readDashboard(): Promise<DashboardData> {
  const supabase = needAdminSupabase();
  const todayStart = startOfDay(Date.now());
  const fourteenDaysAgo = new Date(todayStart - 13 * DAY).toISOString();
  const [orders, tableData, newCount] = await Promise.all([
    readOrders((query) => query.gte("placed_at", fourteenDaysAgo)),
    readTables(),
    readNewOrderCount().catch(() => null), // the rest of the dashboard still shows before 024 is run
  ]);
  const tables = summariseTables(tableData);
  const todaysCustomerIds = [...new Set(orders.filter((order) => order.placedAt >= todayStart).map((order) => order.customerId).filter((id): id is string => Boolean(id)))]; // a deleted account's orders have none
  const earlierOrders = todaysCustomerIds.length
    ? await adminReadAll<{ customer_id: string }>((from, to) => supabase.from("orders").select("customer_id")
      .in("customer_id", todaysCustomerIds).lt("placed_at", new Date(todayStart).toISOString()).neq("status", "cancelled").order("id").range(from, to))
    : [];
  return {
    orders, newCount,
    tableCount: tables.length,
    tablesInUse: tables.filter((table) => table.state !== "free").length,
    returningCustomerIds: new Set(earlierOrders.map((row) => row.customer_id)),
  };
}
