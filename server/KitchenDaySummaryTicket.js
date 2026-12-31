/* The end-of-day summary on the BOT printer (Admin > Payments > Print day summary; 052_day-summary-print.sql).
   The numbers come worked out from the database with the print request (day_summary()); this only lays them out:
   the café at the top, then Sales, Payment summary, Cancelled & refunds and the Drawer summary (the cash that should be
   in the drawer). The names follow the café's old till slip: Order Count, Guest Count, Base Price, Average Per Cover… */
import { CHARGES } from "../menu-data.js";
import { plain, wrap, kotLineWidth } from "./KitchenKotTicket.js";
import { BIG, BOLD_OFF, BOLD_ON, CENTRE, CUT, INIT, LEFT, NORMAL, FALLBACK_GSTIN } from "./KitchenBillTicket.js";

const ist = (ms, options) => new Date(ms).toLocaleString("en-GB", { timeZone: "Asia/Kolkata", ...options });
// "2026-12-18" → "18-Dec-2026"
export const dayText = (day) => { const [y, m, d] = String(day).split("-").map(Number); return `${String(d).padStart(2, "0")}-${new Date(Date.UTC(y, m - 1, d)).toLocaleString("en-GB", { month: "short", timeZone: "UTC" })}-${y}`; };
export const stamp = (ms) => `${ist(ms, { day: "2-digit" })}-${ist(ms, { month: "short" })}-${ist(ms, { year: "numeric" })} ${ist(ms, { hour: "2-digit", minute: "2-digit" })}`;

/* summary: from day_summary() (052). cafe: { name, address, phone, gstNumber }. width: letters on one line */
export function kitchenDaySummaryTicket(summary, { width = kotLineWidth(80), cafe = null, printedAt = Date.now() } = {}) {
  const s = summary || {};
  const n = (v) => Number(v) || 0;
  const out = [];
  const cmd = (...cmds) => cmds.forEach((c) => out.push(...c));
  const text = (line) => out.push(...Buffer.from(plain(line) + "\n", "ascii"));
  const rule = () => text("-".repeat(width));
  const centre = (line) => wrap(line, width).forEach((l) => text(l.padStart(Math.floor((width + l.length) / 2))));
  const pair = (left, end) => {
    left = plain(left); end = plain(String(end));
    if (left.length + 1 + end.length <= width) return text(left + end.padStart(width - left.length));
    text(left); text(end.padStart(width));
  };
  const rs = (v) => n(v).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const heading = (title) => { cmd(BOLD_ON); text(title); cmd(BOLD_OFF); };
  const strong = (left, end) => { cmd(BOLD_ON); pair(left, end); cmd(BOLD_OFF); };

  // the café
  cmd(INIT, CENTRE);
  cmd(BIG, BOLD_ON); text(plain(cafe?.name || "Social Crust").slice(0, Math.floor(width / 2))); cmd(NORMAL, BOLD_OFF);
  cmd(LEFT);
  if (cafe?.address) centre(cafe.address);
  if (cafe?.phone) centre(`Phone: ${cafe.phone}`);
  centre(`GSTIN : ${cafe?.gstNumber || FALLBACK_GSTIN}`);
  rule();
  cmd(CENTRE, BOLD_ON); text("DAY SUMMARY"); cmd(BOLD_OFF); text(dayText(s.date)); cmd(LEFT);
  rule();

  // sales: the orders that weren't cancelled
  const roundOff = n(s.total) - (n(s.net_sales) + n(s.service_charge) + n(s.cgst) + n(s.sgst));
  heading("SALES");
  pair("Bills", n(s.bills));
  pair("Order Count", n(s.orders));
  pair("Guest Count", n(s.guests));
  pair("Base Price", rs(s.item_total));
  pair("Discount", n(s.discount) ? `-${rs(s.discount)}` : rs(0));
  pair("Net Sales", rs(s.net_sales));
  pair("Service Charge", rs(s.service_charge));
  pair(`CGST ${CHARGES.cgst}%`, rs(s.cgst));
  pair(`SGST ${CHARGES.sgst}%`, rs(s.sgst));
  if (roundOff) pair("Round Off", `${roundOff > 0 ? "+" : ""}${rs(roundOff)}`);
  strong("Total", rs(s.total));
  pair("Average Per Cover", rs(n(s.guests) ? n(s.total) / n(s.guests) : 0));
  pair("Average Per Table", rs(n(s.bills) ? n(s.total) / n(s.bills) : 0));
  rule();

  // payments: a split bill counts under each of its methods
  heading("PAYMENT SUMMARY");
  for (const method of ["UPI", "Cash", "Card"]) pair(method, rs(s.paid?.[method]));
  strong("Total Paid", rs(s.paid_total));
  pair(`Unpaid${n(s.unpaid_orders) ? ` (${n(s.unpaid_orders)} ${n(s.unpaid_orders) === 1 ? "order" : "orders"})` : ""}`, rs(s.unpaid));
  rule();

  // cancelled orders, and money given back that day
  heading("CANCELLED & REFUNDS");
  pair(`Cancelled (${n(s.cancelled_orders)} ${n(s.cancelled_orders) === 1 ? "order" : "orders"})`, rs(s.cancelled_value));
  pair(`Refunds (${n(s.refund_count)})`, rs(s.refund_total));
  for (const method of ["UPI", "Cash", "Card"]) if (n(s.refunds?.[method])) pair(`  by ${method}`, rs(s.refunds[method]));
  rule();

  // the cash that should be in the drawer
  heading("DRAWER SUMMARY");
  pair("Cash Taken", rs(s.paid?.Cash));
  pair("Refund", n(s.refunds?.Cash) ? `-${rs(s.refunds.Cash)}` : rs(0));
  strong("Total Expected", rs(s.cash_in_drawer));
  rule();

  centre(`Printed on ${stamp(printedAt)}`);
  if (s.printed_by) centre(`by ${s.printed_by}`);
  text(""); text(""); text("");
  cmd(CUT);
  return Buffer.from(out);
}
