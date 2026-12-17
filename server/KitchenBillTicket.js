/* The table's final bill, as ESC/POS commands for the BOT printer ("Print on BOT" in the admin, 045_bill-prints.sql).
   The same lines as the bill on screen and the printed paper (admin/tables/printTableBill.ts, billPaperFor): every order of
   the table on one bill, the same dish on one line, add-ons under their dish, reward items as FREE, then the money. */
import { CHARGES, FIRST_ORDER } from "../menu-data.js";
import { plain, wrap, kotLineWidth } from "./KitchenKotTicket.js";

const ESC = 0x1b, GS = 0x1d;
const INIT = [ESC, 0x40], LEFT = [ESC, 0x61, 0], CENTRE = [ESC, 0x61, 1];
const BOLD_ON = [ESC, 0x45, 1], BOLD_OFF = [ESC, 0x45, 0];
const NORMAL = [GS, 0x21, 0x00], TALL = [GS, 0x21, 0x01];
const CUT = [GS, 0x56, 0x42, 0x00];

const money = (n) => Number(n || 0).toLocaleString("en-IN");
const numbersText = (list) => (list.length > 3 ? `${list[0]} to ${list[list.length - 1]}` : list.join(", "));
const rewardName = (rule) => (rule === FIRST_ORDER ? "First order" : `Reward ${String(rule).replace(/^r/, "")}`);
const offLabel = (o) => (o.reward_rule ? `${rewardName(o.reward_rule)} ${o.discount_percent}% off` : `${o.used_reward ? "Loyalty" : "Offer"} ${o.discount_percent}% off`);
const ist = (ms, options) => new Date(ms).toLocaleString("en-GB", { timeZone: "Asia/Kolkata", ...options });
const clock = (ms) => ist(ms, { hour: "2-digit", minute: "2-digit" });

/* The bill's lines for these order rows (Supabase orders with order_items), oldest first. Cancelled ones are left out. */
export function billFor(rows) {
  const orders = rows.filter((o) => o.status !== "cancelled" && o.placed_at).sort((a, b) => Date.parse(a.placed_at) - Date.parse(b.placed_at));
  if (!orders.length) return null;
  const lines = [];
  const add = (name, qty, amount, isAddOn, isFree) => {
    const same = lines.find((l) => l.name === name && l.isAddOn === isAddOn && l.isFree === isFree && (isFree || l.amount / l.qty === amount / qty));
    if (same) { same.qty += qty; same.amount += amount; } else lines.push({ name, qty, amount, isAddOn, isFree });
  };
  for (const o of orders) {
    const freeLeft = [{ name: o.free_dessert_name, price: o.dessert_off }, { name: o.free_drink_name, price: o.drink_off }].filter((f) => f.name);
    for (const i of [...(o.order_items || [])].sort((a, b) => a.id - b.id)) {
      const isAddOn = String(i.menu_item_id).includes("~");
      let qty = i.quantity;
      const oldFree = !isAddOn ? freeLeft.findIndex((f) => f.name === i.item_name && f.price === i.unit_price) : -1;
      if (oldFree >= 0) { freeLeft.splice(oldFree, 1); qty -= 1; add(i.item_name, 1, 0, false, true); }
      if (qty > 0) add(isAddOn ? `+ ${i.item_name.replace(/ for .*/, "")}` : i.item_name.replace(/ \(FREE\)$/, ""), qty, i.unit_price * qty, isAddOn, i.unit_price === 0 && !isAddOn);
    }
  }
  const sum = (list, f) => list.reduce((t, o) => t + (Number(f(o)) || 0), 0);
  const offs = new Map();
  for (const o of orders) if (o.discount > 0) offs.set(offLabel(o), (offs.get(offLabel(o)) || 0) + o.discount);
  const first = orders[0], last = orders[orders.length - 1], start = Date.parse(first.placed_at), end = Date.parse(last.placed_at);
  return {
    date: `${ist(start, { day: "2-digit" })}-${ist(start, { month: "short" })}-${ist(start, { year: "numeric" })}`,
    time: first === last ? clock(start) : `${clock(start)} to ${clock(end)}`,
    billNumbers: numbersText(orders.map((o) => o.running_bill_number ?? o.bill_number ?? o.order_number)),
    kotNumbers: numbersText(orders.map((o) => o.bill_number ?? o.order_number)),
    customers: [...new Set(orders.map((o) => o.customer_name).filter(Boolean))].join(", "),
    table: first.table_number,
    lines,
    itemCount: lines.filter((l) => !l.isAddOn).reduce((n, l) => n + l.qty, 0),
    subtotal: sum(orders, (o) => o.subtotal - (o.dessert_off || 0) - (o.drink_off || 0)),
    offLines: [...offs].map(([label, amount]) => ({ label, amount })),
    serviceCharge: sum(orders, (o) => o.service_charge), cgst: sum(orders, (o) => o.cgst), sgst: sum(orders, (o) => o.sgst),
    total: sum(orders, (o) => o.total),
    paid: sum(orders.filter((o) => o.paid_at), (o) => o.total),
  };
}

/* bill: from billFor. width: letters on one line (kotLineWidth) */
export function kitchenBillTicket(bill, { width = kotLineWidth(80) } = {}) {
  const out = [];
  const cmd = (...cmds) => cmds.forEach((c) => out.push(...c));
  const text = (s) => out.push(...Buffer.from(plain(s) + "\n", "ascii"));
  const rule = (ch = "-") => text(ch.repeat(width));
  const pair = (left, end) => {
    left = plain(left); end = plain(end);
    if (left.length + 1 + end.length <= width) return text(left + end.padStart(width - left.length));
    text(left); wrap(end, width).forEach((l) => text(l.padStart(width)));
  };
  // Item, then Qty and Amt in their own columns on the right; a long name carries on below
  const QTY = 4, AMT = 9, NAME = width - QTY - AMT;
  const itemLine = (name, qty, amt, indent = 0) => {
    const [firstLine, ...more] = wrap(name, NAME - 1 - indent, 2).map((l) => " ".repeat(indent) + l);
    text(firstLine.padEnd(NAME) + String(qty).padStart(QTY) + String(amt).padStart(AMT));
    more.forEach((l) => text(" ".repeat(indent) + l));
  };

  cmd(INIT, LEFT); rule("=");
  cmd(CENTRE, TALL, BOLD_ON); text("TABLE BILL"); cmd(NORMAL, BOLD_OFF, LEFT);
  rule("=");
  pair(`Date: ${bill.date}`, `Time: ${bill.time}`);
  pair(`Bill No: ${bill.billNumbers}`, `KOT: #${bill.kotNumbers}`);
  if (bill.customers) wrap(`Customer: ${bill.customers}`, width, 2).forEach(text);
  cmd(CENTRE, TALL, BOLD_ON); text(`Table No: T${bill.table}`); cmd(NORMAL, BOLD_OFF, LEFT);
  rule();
  text("Item".padEnd(NAME) + "Qty".padStart(QTY) + "Amt".padStart(AMT));
  rule();
  for (const l of bill.lines) itemLine(l.name, l.qty, l.isFree ? "FREE" : money(l.amount), l.isAddOn ? 1 : 0);
  text(`Items: ${bill.itemCount}`);
  rule();
  pair("Subtotal", money(bill.subtotal));
  for (const off of bill.offLines) pair(off.label, `-${money(off.amount)}`);
  if (bill.serviceCharge) pair(`Service charge ${CHARGES.service}%`, money(bill.serviceCharge));
  if (bill.cgst) pair(`CGST ${CHARGES.cgst}%`, money(bill.cgst));
  if (bill.sgst) pair(`SGST ${CHARGES.sgst}%`, money(bill.sgst));
  rule("=");
  cmd(TALL, BOLD_ON); pair("TOTAL", `Rs ${money(bill.total)}`); cmd(NORMAL, BOLD_OFF);
  if (bill.paid > 0 && bill.paid < bill.total) {
    pair("Paid already", `-${money(bill.paid)}`);
    cmd(TALL, BOLD_ON); pair("To pay", `Rs ${money(bill.total - bill.paid)}`); cmd(NORMAL, BOLD_OFF);
  } else if (bill.paid >= bill.total && bill.total > 0) { cmd(CENTRE); text("PAID"); cmd(LEFT); }
  rule("=");
  cmd(CENTRE); text("Thank you! Visit again"); cmd(LEFT);
  text(""); text(""); text("");
  cmd(CUT);
  return Buffer.from(out);
}
