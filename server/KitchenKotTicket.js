/* The kitchen ticket (KOT) for one order, as ESC/POS printer commands.
   ESC/POS is the language of thermal receipt printers, Essae's included.
   No prices: the kitchen only needs what to make and where it goes. Add-ons print under their dish. */

const ESC = 0x1b, GS = 0x1d;
const INIT = [ESC, 0x40];                       // reset the printer
const LEFT = [ESC, 0x61, 0], CENTRE = [ESC, 0x61, 1];
const BOLD_ON = [ESC, 0x45, 1], BOLD_OFF = [ESC, 0x45, 0];
const NORMAL = [GS, 0x21, 0x00], TALL = [GS, 0x21, 0x01], BIG = [GS, 0x21, 0x11]; // normal, double height, double size
const CUT = [GS, 0x56, 0x42, 0x00];             // feed the paper up to the cutter and cut

// the printer only knows plain letters: "Café" becomes "Cafe", anything else becomes "?"
const plain = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-").replace(/[^\x20-\x7e]/g, "?");

// a long line broken into lines of "width" letters, later lines indented by "indent" spaces
function wrap(text, width, indent = 0) {
  const lines = [];
  let line = "";
  for (const word of plain(text).split(/\s+/).filter(Boolean)) {
    const room = width - (lines.length ? indent : 0);
    if (line && (line + " " + word).length > room) { lines.push(line); line = ""; }
    line = line ? line + " " + word : word;
    while (line.length > room) { lines.push(line.slice(0, room)); line = line.slice(room); }
  }
  if (line) lines.push(line);
  return lines.map((l, i) => (i ? " ".repeat(indent) + l : l));
}

/* order: { number, table, name, placedAt (ms), items: [{ id, name, qty }], freeDrink: { name } | null, freeDessert: { name } | null, prize }
   width: letters on one line: 48 for 80 mm paper, 32 for 58 mm. Double-height text keeps the same width. */
export function kitchenKotTicket(order, { cafeName = "Social Crust", width = 48, reprint = false } = {}) {
  const out = [];
  const add = (...cmds) => cmds.forEach((c) => out.push(...c));
  const text = (s) => out.push(...Buffer.from(plain(s) + "\n", "ascii"));
  const rule = (ch = "-") => text(ch.repeat(width));

  const when = new Date(order.placedAt || Date.now());
  const date = when.toLocaleDateString("en-GB", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric" });
  const time = when.toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" });

  add(INIT, CENTRE, BOLD_ON); text(cafeName); add(BOLD_OFF);
  text(reprint ? "KITCHEN ORDER TICKET (REPRINT)" : "KITCHEN ORDER TICKET");
  add(BIG, BOLD_ON); text(`KOT #${order.number}`); text(`TABLE ${order.table}`); add(NORMAL, BOLD_OFF, LEFT);
  rule("=");
  const left = `${date}  ${time}`, right = `Order #${order.number}`;
  text(left + " ".repeat(Math.max(1, width - left.length - right.length)) + right);
  if (order.name) wrap(`Customer: ${order.name}`, width, 2).forEach(text);
  rule("=");

  // each dish, then its add-ons ("<dish id>~<add-on id>"); an add-on whose dish isn't here prints on its own
  const dishes = order.items.filter((i) => !String(i.id).includes("~"));
  const addOns = order.items.filter((i) => String(i.id).includes("~"));
  const used = new Set();
  const line = (qty, name) => {
    const q = `${qty} x `;
    wrap(name, width - q.length).forEach((l, n) => text((n ? " ".repeat(q.length) : q) + l));
  };
  for (const d of dishes) {
    add(TALL, BOLD_ON); line(d.qty, d.name); add(NORMAL, BOLD_OFF);
    for (const a of addOns.filter((x) => String(x.id).split("~")[0] === String(d.id))) {
      used.add(a);
      wrap(`+ ${a.qty} x ${String(a.name).replace(/ for .*/, "")}`, width - 4, 2).forEach((l) => text("    " + l));
    }
  }
  for (const a of addOns.filter((x) => !used.has(x))) { add(BOLD_ON); line(a.qty, a.name); add(BOLD_OFF); }

  rule();
  const count = dishes.reduce((s, i) => s + i.qty, 0);
  text(`Items: ${count}`);
  if (order.freeDessert) wrap(`FREE DESSERT (stars): ${order.freeDessert.name}`, width, 2).forEach(text);
  if (order.freeDrink) wrap(`FREE DRINK (stars): ${order.freeDrink.name}`, width, 2).forEach(text);
  if (order.prize) wrap(`WHEEL TREAT: ${order.prize}`, width, 2).forEach(text);
  rule();
  text(""); text(""); text("");
  add(CUT);
  return Buffer.from(out);
}
