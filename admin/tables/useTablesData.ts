/* Tables, from Supabase: today's orders, when each table was last cleared (supabase/migrations/005_table-clearings.sql)
   and how many tables the cafe has (cafe_settings). A table is in use from its first order of the day after it was last cleared. */
import { AdminRequestError, adminRead, adminSave, explainSupabaseError, needAdminSupabase } from "../supabase/adminSupabaseRequests";
import { startOfDay } from "../sample-data/sampleCafeHistory";
import { readOrders, type LiveOrder } from "../live-orders/useLiveOrders";

export type TablesData = {
  orders: LiveOrder[];                      // today's orders, oldest first
  tableCount: number;
  clearedAt: Record<number, number>;        // table number → when it was last cleared
};

export type TableState = "free" | "ordering" | "eating";
export type TableSummary = { number: number; state: TableState; orders: LiveOrder[]; guests: string; total: number; seatedAt: number | null };

/* Every table, 1 to tableCount: its orders since it was last cleared, and whether it's free,
   waiting for food (an order not served yet) or eating (all served) */
export function summariseTables({ orders, tableCount, clearedAt }: TablesData): TableSummary[] {
  return Array.from({ length: tableCount }, (_, index) => {
    const number = index + 1;
    const tableOrders = orders.filter((order) => order.table === number && order.placedAt > (clearedAt[number] ?? 0));
    const state: TableState = tableOrders.length === 0 ? "free" : tableOrders.some((order) => order.status !== "served") ? "ordering" : "eating";
    return {
      number, state, orders: tableOrders,
      guests: [...new Set(tableOrders.map((order) => order.customerName))].join(", "),
      total: tableOrders.reduce((sum, order) => sum + order.total, 0),
      seatedAt: tableOrders[0]?.placedAt ?? null,
    };
  });
}

type ClearingRow ={ table_number: number; cleared_at: string };

export async function readTables(): Promise<TablesData> {
  const supabase = needAdminSupabase();
  const todayStart = new Date(startOfDay(Date.now())).toISOString();
  const [orders, clearings, settings] = await Promise.all([
    readOrders((query) => query.gte("placed_at", todayStart)),
    readClearings(),
    adminRead(supabase.from("cafe_settings").select("table_count").maybeSingle()),
  ]);
  return {
    orders,
    tableCount: (settings as { table_count: number } | null)?.table_count ?? 0,
    clearedAt: Object.fromEntries(clearings.map((row) => [row.table_number, Date.parse(row.cleared_at)])),
  };
}

// Says plainly when 005_table-clearings.sql hasn't been run yet, instead of a vague "didn't work"
async function readClearings(): Promise<ClearingRow[]> {
  const { data, error } = await needAdminSupabase().from("table_clearings").select("table_number, cleared_at");
  if (error) {
    const isMissing = error.code === "PGRST205" || error.code === "42P01";
    throw new AdminRequestError(isMissing
      ? "Tables aren't set up in Supabase yet. Run supabase/migrations/005_table-clearings.sql in the Supabase SQL Editor."
      : explainSupabaseError(error));
  }
  return data as ClearingRow[];
}

/* Marks the table as cleared now (the database's clock). Any active staff member may do this. */
export async function clearTable(tableNumber: number): Promise<void> {
  const supabase = needAdminSupabase();
  await adminSave(
    supabase.from("table_clearings").upsert({ table_number: tableNumber }, { onConflict: "table_number" }).select("table_number"),
    { mustChangeRows: true },
  );
}
