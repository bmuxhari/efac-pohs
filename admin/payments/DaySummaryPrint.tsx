/* End of day, on Payments (owner and managers): pick the day (today to begin with) and print its summary on the BOT
   printer: sales, payments, cancelled orders, refunds and the cash that should be in the drawer (printDaySummary.ts). */
import { useState } from "react";
import { CalendarDays, Printer } from "lucide-react";
import { AdminButton } from "../components/AdminButton";
import { formInputClass } from "../components/AdminModal";
import { dateText } from "../components/DateRangePicker";
import { problemMessage } from "../supabase/adminSupabaseRequests";
import { printDaySummary } from "./printDaySummary";
import styles from "./PaymentsPage.module.css";

export function DaySummaryPrint({ showToast }: { showToast: (text: string, tone?: "error") => void }) {
  const today = dateText(Date.now());
  const [day, setDay] = useState(today);
  const [isPrinting, setIsPrinting] = useState(false);
  const isRight = /^\d{4}-\d{2}-\d{2}$/.test(day) && day >= "2020-01-01" && day <= today;

  async function print() {
    if (!isRight || isPrinting) return;
    setIsPrinting(true);
    try {
      const answer = await printDaySummary(day);
      showToast(answer.text, answer.isError ? "error" : undefined);
    } catch (problem) {
      showToast(problemMessage(problem), "error");
    } finally { setIsPrinting(false); }
  }

  return (
    <div className={styles["day-summary"]} role="group" aria-label="Print the day summary">
      <CalendarDays aria-hidden="true" strokeWidth={1.8} className={styles["day-summary-icon"]} />
      <div className={styles["day-summary-copy"]}>
        <b>End of day</b>
        <span>Sales, payments, refunds and cash in the drawer, on the BOT printer.</span>
      </div>
      <label className={styles["day-summary-field"]}>
        <span>Day</span>
        <input type="date" className={formInputClass} value={day} min="2020-01-01" max={today} onChange={(event) => setDay(event.target.value)} />
      </label>
      <AdminButton Icon={Printer} onClick={() => void print()} disabled={!isRight || isPrinting}>
        {isPrinting ? "Sending…" : "Print day summary"}
      </AdminButton>
      {!isRight && <p className={styles["day-summary-problem"]} role="alert">{day > today ? "Pick today or an earlier day." : "Pick a day."}</p>}
    </div>
  );
}
