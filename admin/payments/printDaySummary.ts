/* "Print day summary" on Payments (owner and managers): the day's sales, payments, cancelled orders, refunds and the cash
   that should be in the drawer, on the BOT printer in the café. The numbers are worked out in the database as the
   button is pressed (request_day_summary_print, 052_day-summary-print.sql) and the print helper on the café computer
   prints them within a few seconds (server/KitchenDaySummaryTicket.js). Returns the message for the toast. */
import { explainSupabaseError, needAdminSupabase } from "../supabase/adminSupabaseRequests";

const NOT_SET_UP = "Printing the day summary isn't set up yet. Run supabase/migrations/052_day-summary-print.sql in the Supabase SQL Editor.";
const HINTS: Record<string, string> = {
  not_allowed: "Only the owner or a manager can print the day summary.",
  future_day: "Pick today or an earlier day.",
};

/* day: "2026-12-18" */
export async function printDaySummary(day: string): Promise<{ text: string; isError?: boolean }> {
  const supabase = needAdminSupabase();
  const { error } = await supabase.rpc("request_day_summary_print", { p_day: day });
  if (error) {
    if (error.code === "PGRST202" || /request_day_summary_print|day_summary_prints/.test(error.message)) return { text: NOT_SET_UP, isError: true };
    const known = Object.keys(HINTS).find((key) => error.message.includes(key));
    return { text: known ? HINTS[known] : explainSupabaseError(error), isError: true };
  }
  const { data: isRunning } = await supabase.rpc("kot_helper_is_running");
  return isRunning === true
    ? { text: "The day summary will print on the BOT printer in a few seconds" }
    : { text: "Day summary sent, but the print helper on the café computer isn't running. Check the café computer is on (Kaapi KOT starts with it). If it starts within 30 minutes, the summary prints.", isError: true };
}
