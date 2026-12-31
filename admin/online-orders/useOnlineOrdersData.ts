/* Orders from Zomato, Swiggy and other delivery apps, written down by hand (online_orders, 055_online-orders.sql),
   and the payments the apps make for them (online_payouts), each matched to its orders.
   Records for the accounts only: they aren't café bills, so they're not in Payments, Reports or the kitchen. */
import type { PostgrestError } from "@supabase/supabase-js";
import { adminRead, adminReadAll, adminSave, AdminRequestError, explainSupabaseError, needAdminSupabase } from "../supabase/adminSupabaseRequests";
import { dateText } from "../components/DateRangePicker";
import type { ChosenDates } from "../components/DateFilter";

export type OnlineOrder = {
  id: string; app: string;
  orderNumber: string | null;  // the app's own number; null: a whole day's total
  soldOn: string;              // "2026-12-31"
  orderCount: number; items: string | null; sales: number;
  deductions: number | null;   // what the app keeps; null: not known yet
  payout: number | null;       // sales less deductions
  payoutId: string | null;     // the payment it was in; null: the app hasn't paid it yet
  paidOutOn: string | null;    // the day that payment reached the bank
  note: string | null; addedBy: string | null;
};
export type OnlineOrderDraft = Omit<OnlineOrder, "id" | "payout" | "payoutId" | "paidOutOn" | "addedBy">;
export type OnlinePayout = {
  id: string; app: string; fromOn: string; toOn: string; orderCount: number;
  expected: number; received: number;
  difference: number;          // received less expected: below 0, the app paid too little
  receivedOn: string; reference: string | null; note: string | null; addedBy: string | null;
};
export type OnlinePayoutDraft = { orderIds: string[]; expected: number; received: number; receivedOn: string; reference: string; note: string };

type Row = {
  id: string; app: string; order_number: string | null; sold_on: string; order_count: number; items: string | null;
  sales: number; deductions: number | null; payout: number | null; payout_id: string | null; paid_out_on: string | null; note: string | null; created_by_name: string | null;
};

const NOT_SET_UP = "Online orders isn't set up yet. Run supabase/migrations/055_online-orders.sql in the Supabase SQL Editor.";
const isNotSetUp = (error: PostgrestError | null) => error?.code === "PGRST205" || error?.code === "42P01";

type PayoutRow = {
  id: string; app: string; from_on: string; to_on: string; order_count: number; expected: number; received: number; difference: number;
  received_on: string; reference: string | null; note: string | null; created_by_name: string | null;
};
const toOrder = (row: Row): OnlineOrder => ({
  id: row.id, app: row.app, orderNumber: row.order_number, soldOn: row.sold_on, orderCount: row.order_count, items: row.items,
  sales: Number(row.sales), deductions: row.deductions === null ? null : Number(row.deductions), payout: row.payout === null ? null : Number(row.payout),
  payoutId: row.payout_id, paidOutOn: row.paid_out_on, note: row.note, addedBy: row.created_by_name,
});

/* the orders sold in these dates */
export async function readOnlineOrders(range: ChosenDates): Promise<OnlineOrder[]> {
  const supabase = needAdminSupabase();
  const rows = await adminReadAll<Row>(async (first, last) => {
    let request = supabase.from("online_orders").select("*").order("sold_on", { ascending: false }).order("created_at", { ascending: false }).order("id");
    if (range.from > 0) request = request.gte("sold_on", dateText(range.from));
    if (Number.isFinite(range.to)) request = request.lt("sold_on", dateText(range.to));
    const answer = await request.range(first, last);
    if (isNotSetUp(answer.error)) throw new AdminRequestError(NOT_SET_UP);
    return answer;
  });
  return rows.map(toOrder);
}

/* every order an app still has to pay, whatever its date, oldest first */
export async function readWaitingOrders(): Promise<OnlineOrder[]> {
  const supabase = needAdminSupabase();
  return (await adminReadAll<Row>((first, last) => supabase.from("online_orders").select("*").is("payout_id", null).order("sold_on").order("created_at").order("id").range(first, last))).map(toOrder);
}
export async function readPayoutOrders(payoutId: string): Promise<OnlineOrder[]> {
  const supabase = needAdminSupabase();
  return (await adminReadAll<Row>((first, last) => supabase.from("online_orders").select("*").eq("payout_id", payoutId).order("sold_on").order("created_at").order("id").range(first, last))).map(toOrder);
}

/* the payments that reached the bank in these dates, newest first */
export async function readOnlinePayouts(range: ChosenDates): Promise<OnlinePayout[]> {
  const supabase = needAdminSupabase();
  const rows = await adminReadAll<PayoutRow>(async (first, last) => {
    let request = supabase.from("online_payouts").select("*").order("received_on", { ascending: false }).order("created_at", { ascending: false }).order("id");
    if (range.from > 0) request = request.gte("received_on", dateText(range.from));
    if (Number.isFinite(range.to)) request = request.lt("received_on", dateText(range.to));
    const answer = await request.range(first, last);
    if (isNotSetUp(answer.error)) throw new AdminRequestError(NOT_SET_UP);
    return answer;
  });
  return rows.map((row) => ({
    id: row.id, app: row.app, fromOn: row.from_on, toOn: row.to_on, orderCount: row.order_count,
    expected: Number(row.expected), received: Number(row.received), difference: Number(row.difference),
    receivedOn: row.received_on, reference: row.reference, note: row.note, addedBy: row.created_by_name,
  }));
}

/* id: the row being changed; null: a new one */
export async function saveOnlineOrder(draft: OnlineOrderDraft, id: string | null) {
  const supabase = needAdminSupabase();
  // a day's total and that day's single orders would count the same sales twice
  let sameDay = supabase.from("online_orders").select("id").ilike("app", draft.app.replace(/[\\%_]/g, "\\$&")).eq("sold_on", draft.soldOn);
  sameDay = draft.orderNumber ? sameDay.is("order_number", null) : sameDay.not("order_number", "is", null);
  if (id) sameDay = sameDay.neq("id", id);
  if ((await adminRead(sameDay.limit(1))).length) {
    throw new AdminRequestError(draft.orderNumber
      ? `${draft.app} already has a day's total for this date, so this order would be counted twice. Change the day's total instead.`
      : `${draft.app} already has single orders for this date, so a day's total would count them twice. Remove those first, or keep adding single orders.`);
  }
  const row = {
    app: draft.app, order_number: draft.orderNumber, sold_on: draft.soldOn, order_count: draft.orderCount, items: draft.items,
    sales: draft.sales, deductions: draft.deductions, note: draft.note,
  };
  const table = supabase.from("online_orders");
  await adminSave(id ? table.update(row).eq("id", id).select("id") : table.insert(row).select("id"), {
    mustChangeRows: true,
    messages: { 23505: draft.orderNumber ? `${draft.app} order ${draft.orderNumber} is already written down.` : `${draft.app} already has a total for this date. Change that one instead.` },
  });
}

/* Saves through a database function, which checks who is asking and that nothing changed meanwhile */
const PAYOUT_PROBLEMS: Record<string, string> = {
  not_allowed: "Only the owner or a manager can do this.",
  no_orders: "Tick at least one order.",
  orders_changed: "Some of these orders were changed or paid out meanwhile. Close this and open it again.",
  one_app: "A payout is from one app only.",
  bad_amount: "Enter the amount that reached the bank.",
  bad_date: "The date must be after its last order, up to today.",
  payout_not_found: "This payout is already gone.",
};
async function callPayoutFunction(name: string, values: Record<string, unknown>) {
  const { error } = await needAdminSupabase().rpc(name, values);
  if (!error) return;
  if (error.code === "PGRST202") throw new AdminRequestError(NOT_SET_UP);
  throw new AdminRequestError(PAYOUT_PROBLEMS[error.message] ?? explainSupabaseError(error, { 23505: "A payout with this bank reference is already recorded." }));
}
export const recordPayout = (draft: OnlinePayoutDraft) => callPayoutFunction("record_online_payout", {
  p_order_ids: draft.orderIds, p_expected: draft.expected, p_received: draft.received, p_received_on: draft.receivedOn, p_reference: draft.reference, p_note: draft.note,
});
export const undoPayout = (id: string) => callPayoutFunction("undo_online_payout", { p_payout_id: id });

export async function removeOnlineOrder(id: string) {
  const { data, error } = await needAdminSupabase().from("online_orders").delete().eq("id", id).select("id");
  if (error) throw new AdminRequestError(error.message === "in_payout" ? "This order is in a payout. Undo that payout first." : explainSupabaseError(error));
  if (!data?.length) throw new AdminRequestError("It wasn't removed. It may be gone already, or your login can't remove it.");
}
