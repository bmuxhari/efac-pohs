/* The online orders summary on the BOT printer (Admin > Online orders > Print summary; 056_online-summary-print.sql):
   Zomato, Swiggy and other apps only, on a slip of its own. The café's day summary (KitchenDaySummaryTicket.js) never
   shows these orders. The numbers come worked out from the database with the print request (online_summary()); this only
   lays them out: the totals, each app, the payouts that reached the bank, and the orders. */
import { plain, wrap, kotLineWidth } from "./KitchenKotTicket.js";
import { BIG, BOLD_OFF, BOLD_ON, CENTRE, CUT, INIT, LEFT, NORMAL } from "./KitchenBillTicket.js";
import { dayText, stamp } from "./KitchenDaySummaryTicket.js";

/* summary: from online_summary() (056). cafe: { name, address, phone }. width: letters on one line */
export function kitchenOnlineSummaryTicket(summary, { width = kotLineWidth(80), cafe = null, printedAt = Date.now() } = {}) {
  const s = summary || {};
  const n = (v) => Number(v) || 0;
  const out = [];
  const cmd = (...cmds) => cmds.forEach((c) => out.push(...c));
  const text = (line) => out.push(...Buffer.from(plain(line) + "\n", "ascii"));
  const rule = () => text("-".repeat(width));
  const centre = (line) => wrap(line, width).forEach((l) => text(l.padStart(Math.floor((width + l.length) / 2))));
  // one text at each end; when they don't fit together, the right one goes below
  const pair = (left, end) => {
    left = plain(left); end = plain(String(end));
    if (left.length + 1 + end.length <= width) return text(left + end.padStart(width - left.length));
    wrap(left, width, 2).forEach(text); text(end.padStart(width));
  };
  const rs = (v) => n(v).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const less = (v) => (n(v) ? `-${rs(v)}` : rs(0));
  const heading = (title) => { cmd(BOLD_ON); wrap(title, width).forEach(text); cmd(BOLD_OFF); };
  const strong = (left, end) => { cmd(BOLD_ON); pair(left, end); cmd(BOLD_OFF); };
  const orders = (count) => `${n(count)} ${n(count) === 1 ? "order" : "orders"}`;
  const day = (date) => dayText(date).slice(0, 6); // "31-Dec"

  // the café, and what this is
  cmd(INIT, CENTRE);
  cmd(BIG, BOLD_ON); text(plain(cafe?.name || "Social Crust").slice(0, Math.floor(width / 2))); cmd(NORMAL, BOLD_OFF);
  cmd(LEFT);
  if (cafe?.address) centre(cafe.address);
  if (cafe?.phone) centre(`Phone: ${cafe.phone}`);
  rule();
  cmd(BOLD_ON); centre("ONLINE ORDERS SUMMARY"); cmd(BOLD_OFF);
  centre(!s.from && !s.to ? "All dates" : s.from === s.to ? dayText(s.from) : s.from && s.to ? `${dayText(s.from)} to ${dayText(s.to)}` : s.from ? `From ${dayText(s.from)}` : `Up to ${dayText(s.to)}`);
  if (s.app) centre(`${s.app} only`);
  rule();

  heading("SALES");
  pair("Orders", n(s.orders));
  pair("Sales on the Apps", rs(s.sales));
  pair("Kept by the Apps", less(s.deductions));
  strong("Payout Expected", rs(s.payout));
  pair("Already Paid Out", rs(n(s.payout) - n(s.waiting)));
  pair("Still to Come", rs(s.waiting));
  if (n(s.unknown)) wrap(`${n(s.unknown)} without deductions yet: in the sales, not in the payout.`, width).forEach(text);
  rule();

  // each app, when there is more than one
  if (s.apps?.length > 1) {
    for (const a of s.apps) {
      heading(`${String(a.app).toUpperCase()} (${orders(a.orders)})`);
      pair("Sales", rs(a.sales));
      pair("Kept by the App", less(a.deductions));
      pair("Payout", rs(a.payout));
      pair("Still to Come", rs(a.waiting));
    }
    rule();
  }

  // the payments that reached the bank in these dates
  if (n(s.payout_count)) {
    heading("PAYOUTS RECEIVED");
    for (const p of s.payouts || []) {
      pair(`${p.app} (${orders(p.orders)})`, day(p.received_on));
      pair("  Expected", rs(p.expected));
      pair("  In Bank", rs(p.received));
      if (n(p.difference)) pair(n(p.difference) < 0 ? "  Paid Short" : "  Paid Extra", rs(Math.abs(n(p.difference))));
      if (p.reference) pair("  UTR", p.reference);
    }
    if (!s.payouts) wrap(`${n(s.payout_count)} payouts: too many to list here. See Online orders in the admin.`, width).forEach(text);
    strong("Total Received", rs(s.received));
    if (n(s.short)) pair("Total Paid Short", rs(s.short));
    rule();
  }

  // the orders; a day's total is one line
  if (n(s.record_count)) {
    heading("ORDERS");
    for (const o of s.records || []) {
      pair(`${o.app} ${o.number ? `#${String(o.number).replace(/^#/, "")}` : `day total (${orders(o.orders)})`}`, day(o.sold_on));
      if (o.items) wrap(o.items, width - 2).forEach((l) => text(`  ${l}`));
      pair(`  Sales ${rs(o.sales)}`, o.payout === null ? "Payout not known" : `Payout ${rs(o.payout)}`);
      pair("", o.paid_out_on ? `Paid out ${day(o.paid_out_on)}` : "To come");
    }
    if (!s.records) wrap(`${n(s.record_count)} records: too many to list here. Use Download CSV on Online orders in the admin.`, width).forEach(text);
    rule();
  }

  centre("Online orders only. The cafe's own orders are not included.");
  centre(`Printed on ${stamp(printedAt)}`);
  if (s.printed_by) centre(`by ${s.printed_by}`);
  text(""); text(""); text("");
  cmd(CUT);
  return Buffer.from(out);
}
