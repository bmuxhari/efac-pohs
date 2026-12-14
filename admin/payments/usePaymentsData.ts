/* Real bills from Supabase for the Payments page: the last 30 days of orders, each waiting to pay or paid
   (paid_at and payment_method, supabase/migrations/013_admin-alerts-and-payments.sql).
   Marking the last unpaid order on a table as paid frees the table for the next guests (a database trigger does it). */
import { adminReadAll, adminSave, AdminRequestError, explainSupabaseError, needAdminSupabase } from "../supabase/adminSupabaseRequests";
import { ORDER_COLUMNS, toLiveOrder, type OrderRow } from "../live-orders/useLiveOrders";
import { DAY, startOfDay, type HistoryOrder, type PaymentMethod } from "../sample-data/sampleCafeHistory";

export const PAYMENT_DAYS = 30; // the longest period the page shows
const NOT_SET_UP = "Payments aren't set up yet. Run supabase/migrations/013_admin-alerts-and-payments.sql in the Supabase SQL Editor.";

type PaymentRow = OrderRow & { paid_at: string | null; payment_method: PaymentMethod | null };

const toBill = (row: PaymentRow): HistoryOrder => {
  const order = toLiveOrder(row);
  return {
    id: order.id, number: order.number, table: order.table, customerPhone: "", customerName: order.customerName,
    items: order.items.map((item) => ({ ...item, category: "" })),
    subtotal: order.subtotal, freeDrinkName: order.freeDrinkName, drinkOff: order.drinkOff,
    percent: order.percent, usedReward: order.usedReward, discount: order.discount, total: order.total, placedAt: order.placedAt,
    paymentMethod: row.paid_at ? row.payment_method : null,
    paymentStatus: row.paid_at ? "paid" : "waiting",
    refundedAmount: 0, starEarned: order.starEarned,
  };
};

export async function readPayments(): Promise<HistoryOrder[]> {
  const supabase = needAdminSupabase();
  const since = new Date(startOfDay(Date.now()) - (PAYMENT_DAYS - 1) * DAY).toISOString();
  try {
    const rows = await adminReadAll<PaymentRow>((from, to) =>
      supabase.from("orders").select(`${ORDER_COLUMNS}, paid_at, payment_method`)
        .not("placed_at", "is", null).gte("placed_at", since).order("placed_at").order("id").range(from, to));
    return rows.map(toBill);
  } catch (problem) {
    // paid_at isn't there yet: 011 hasn't been run
    const { error } = await supabase.from("orders").select("paid_at").limit(1);
    if (error?.code === "42703" || /paid_at/.test(error?.message ?? "")) throw new AdminRequestError(NOT_SET_UP);
    throw problem;
  }
}

/* Marks the bill paid. Returns whether its table is now free (every order on it paid). */
export async function markBillPaid(bill: HistoryOrder, method: PaymentMethod): Promise<{ tableFreed: boolean }> {
  const supabase = needAdminSupabase();
  const lastCleared = async () => {
    const { data, error } = await supabase.from("table_clearings").select("cleared_at").eq("table_number", bill.table).maybeSingle();
    if (error) throw new AdminRequestError(explainSupabaseError(error));
    return (data as { cleared_at: string } | null)?.cleared_at ?? null;
  };
  const clearedBefore = await lastCleared();
  await adminSave(
    supabase.from("orders").update({ paid_at: new Date().toISOString(), payment_method: method }).eq("id", bill.id).is("paid_at", null).select("id"),
    { mustChangeRows: true },
  );
  return { tableFreed: (await lastCleared()) !== clearedBefore }; // the trigger cleared the table just now
}
