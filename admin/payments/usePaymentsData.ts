/* Real bills from Supabase for the Payments page: the orders on the dates picked, each waiting to pay, paid or cancelled,
   plus any older bill still not paid
   (paid_at and payment_method, supabase/migrations/013_admin-alerts-and-payments.sql; cancelling, 014_order-cancel.sql).
   Marking the last unpaid order on a table as paid frees the table for the next guests (a database trigger does it). */
import { adminReadAll, adminSave, AdminRequestError, explainSupabaseError, needAdminSupabase } from "../supabase/adminSupabaseRequests";
import { ORDER_COLUMNS, toLiveOrder, type OrderRow } from "../live-orders/useLiveOrders";
import { DAY, startOfDay, type HistoryOrder, type PaymentMethod } from "../sample-data/sampleCafeHistory";

export const PAYMENT_DAYS = 30; // when no dates are given: the last 30 days
const NOT_SET_UP = "Payments aren't set up yet. Run supabase/migrations/013_admin-alerts-and-payments.sql in the Supabase SQL Editor.";
const CANCEL_COLUMNS = ", cancel_reason, cancelled_by_name, cancelled_at";

type PaymentRow = OrderRow & {
  paid_at: string | null; payment_method: PaymentMethod | null;
  cancel_reason?: string | null; cancelled_by_name?: string | null; cancelled_at?: string | null;
};

export const toBill = (row: PaymentRow): HistoryOrder => {
  const order = toLiveOrder(row);
  const isCancelled = (row.status as string) === "cancelled";
  return {
    id: order.id, number: order.number, kotNumber: order.kotNumber, table: order.table, customerPhone: "", customerName: order.customerName,
    isInactiveCustomer: !order.customerId,
    items: order.items.map((item) => ({ ...item, category: "" })),
    subtotal: order.subtotal, freeDrinkName: order.freeDrinkName, drinkOff: order.drinkOff, freeDessertName: order.freeDessertName, dessertOff: order.dessertOff, reward: order.reward,
    percent: order.percent, usedReward: order.usedReward, discount: order.discount, serviceCharge: order.serviceCharge, cgst: order.cgst, sgst: order.sgst, total: order.total, placedAt: order.placedAt,
    paymentMethod: row.paid_at ? row.payment_method : null,
    paymentStatus: isCancelled ? "cancelled" : row.paid_at ? "paid" : "waiting",
    refundedAmount: 0, starEarned: order.starEarned,
    cancelReason: row.cancel_reason ?? null, cancelledBy: row.cancelled_by_name ?? null,
    cancelledAt: row.cancelled_at ? Date.parse(row.cancelled_at) : null,
  };
};

/* The dates the page shows: from (included) up to "to" (not included), as times. key tells one choice from another. */
export type PaymentRange = { key: string; from: number; to: number };
export type PaymentsData = { bills: HistoryOrder[]; olderUnpaid: HistoryOrder[]; range: PaymentRange };
export const lastDaysRange = (days: number, now = Date.now()): PaymentRange => {
  const from = startOfDay(now) - (days - 1) * DAY;
  return { key: `last-${days}:${from}`, from, to: startOfDay(now) + DAY };
};

type Narrow = (query: any) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
async function readBills(narrow: Narrow): Promise<HistoryOrder[]> {
  const supabase = needAdminSupabase();
  const read = (extra: string) => adminReadAll<PaymentRow>((from, to) =>
    narrow(supabase.from("orders").select(`${ORDER_COLUMNS}, paid_at, payment_method${extra}`).not("placed_at", "is", null))
      .order("placed_at").order("id").range(from, to)); // rows typed by adminReadAll<PaymentRow>
  try {
    // the cancel columns come from 014; until it's run, bills show without them
    const rows = await read(CANCEL_COLUMNS).catch(() => read(""));
    return rows.map(toBill);
  } catch (problem) {
    // paid_at isn't there yet: 013 hasn't been run
    const { error } = await supabase.from("orders").select("paid_at").limit(1);
    if (error?.code === "42703" || /paid_at/.test(error?.message ?? "")) throw new AdminRequestError(NOT_SET_UP);
    throw problem;
  }
}

/* The bills placed in the range (paid, yet to pay and cancelled) */
export function readPayments(range: PaymentRange = lastDaysRange(PAYMENT_DAYS)): Promise<HistoryOrder[]> {
  return readBills((query) => query.gte("placed_at", new Date(range.from).toISOString()).lt("placed_at", new Date(range.to).toISOString()));
}

/* For the page: the bills in the range, and any bill from before it that still hasn't been paid (so none is missed) */
export async function readPaymentsPage(range: PaymentRange): Promise<PaymentsData> {
  const [bills, olderUnpaid] = await Promise.all([
    readPayments(range),
    readBills((query) => query.lt("placed_at", new Date(range.from).toISOString()).is("paid_at", null).neq("status", "cancelled")),
  ]);
  return { bills, olderUnpaid, range };
}

/* Takes the service charge off a bill that isn't paid yet, or puts it back (036_bill-service-charge.sql works out the GST
   and the total again). The customer's bill on their phone follows within a few seconds. */
const CHARGE_PROBLEMS: Record<string, string> = {
  not_allowed: "You can't change the service charge with your login. Ask the owner.",
  order_not_found: "That order isn't there any more.",
  already_cancelled: "This order was cancelled, so its bill can't change.",
  already_paid: "This bill is already paid, so it can't change. It needs a refund instead.",
  no_charges_on_bill: "This bill is from before GST and the service charge, so it has none to change.",
};
export async function setServiceCharge(bill: HistoryOrder, isOn: boolean): Promise<{ total: number }> {
  const { data, error } = await needAdminSupabase().rpc("set_bill_service_charge", { p_order_id: bill.id, p_is_on: isOn });
  if (error) {
    if (CHARGE_PROBLEMS[error.message]) throw new AdminRequestError(CHARGE_PROBLEMS[error.message]);
    if (error.code === "PGRST202") throw new AdminRequestError("Changing the service charge isn't set up yet. Run supabase/migrations/036_bill-service-charge.sql in the Supabase SQL Editor.");
    throw new AdminRequestError(explainSupabaseError(error));
  }
  return { total: data as number };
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
    supabase.from("orders").update({ paid_at: new Date().toISOString(), payment_method: method }).eq("id", bill.id).is("paid_at", null).neq("status", "cancelled").select("id"),
    { mustChangeRows: true },
  );
  return { tableFreed: (await lastCleared()) !== clearedBefore }; // the trigger cleared the table just now
}
