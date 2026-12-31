/* "Print summary" on Online orders: the apps' sales, what they kept, the payouts and the orders of the chosen dates and app,
   on the BOT printer in the café. It is a slip of its own: the café's day summary (Payments > Print day summary) never shows
   these orders. The numbers are worked out in the database as the button is pressed (request_online_summary_print,
   056_online-summary-print.sql) and the print helper on the café computer prints them (server/KitchenOnlineSummaryTicket.js). */
import { explainSupabaseError, needAdminSupabase } from "../supabase/adminSupabaseRequests";
import { dateText } from "../components/DateRangePicker";
import type { ChosenDates } from "../components/DateFilter";

const NOT_SET_UP = "Printing the online summary isn't set up yet. Run supabase/migrations/056_online-summary-print.sql in the Supabase SQL Editor.";
const HINTS: Record<string, string> = {
  not_allowed: "Your login can't print the online orders.",
  nothing_to_print: "There's nothing to print in these dates.",
};
const WAIT_FOR_PRINT = 16_000, LOOK_EVERY = 1500; // the print helper looks every 4 seconds

/* app: null for all of them. Waits until it is printed, so the message says what really happened */
export async function printOnlineSummary(range: ChosenDates, app: string | null): Promise<{ text: string; isError?: boolean }> {
  const supabase = needAdminSupabase();
  const { data: id, error } = await supabase.rpc("request_online_summary_print", {
    p_from: range.from > 0 ? dateText(range.from) : null,
    p_to: Number.isFinite(range.to) ? dateText(range.to - 1) : null, // range.to is the midnight after the last day
    p_app: app,
  });
  if (error) {
    if (error.code === "PGRST202" || /request_online_summary_print|online_summary_prints/.test(error.message)) return { text: NOT_SET_UP, isError: true };
    return { text: HINTS[error.message] ?? explainSupabaseError(error), isError: true };
  }
  const { data: isRunning } = await supabase.rpc("kot_helper_is_running");
  if (isRunning !== true) return { text: "The print helper on the café computer isn't running. Check the café computer is on (Kaapi KOT starts with it). If it starts within 30 minutes, the summary prints.", isError: true };
  for (const end = Date.now() + WAIT_FOR_PRINT; Date.now() < end;) {
    await new Promise((done) => setTimeout(done, LOOK_EVERY));
    const { data } = await supabase.from("online_summary_prints").select("printed_at, problem").eq("id", id).maybeSingle();
    if (data?.printed_at) return { text: "Online orders summary printed on the BOT printer" };
    if (data?.problem) return { text: "The BOT printer isn't answering. Check it is on and has paper. The summary prints once it's back, within 30 minutes.", isError: true };
  }
  return { text: "The summary was sent but hasn't printed. Check the BOT printer is switched on in Settings, and that the café computer has the newest Kaapi KOT.", isError: true };
}
