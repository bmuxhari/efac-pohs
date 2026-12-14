/* Prints kitchen tickets (KOT) on the kitchen's LAN printer (an Essae, or any ESC/POS printer).
   It prints only where KOT_PRINTER_IP is set, on a computer inside the café, on the same network as the printer:
   the print helper (npm run kot-helper, server/KitchenKotHelper.js), or npm start / npm run dev run there.
   The live site on Vercel never prints: it can't reach a printer inside the café.

   The print queue is in Supabase (supabase/migrations/007_kot-printing.sql and 008_live-server.sql):
   an order whose kot_printed_at is empty is waiting for its ticket. Placing an order puts it in the queue,
   and "Reprint KOT" puts it back (with kot_reprint, so the ticket says REPRINT).
   Every few seconds the printer looks for waiting tickets, marks one as printed and sends it to port 9100,
   which is how LAN receipt printers take print jobs. If the printer doesn't take it, the mark comes off again
   and it prints once the printer is back. Two computers printing at once never print a ticket twice,
   because only the one that marks the order first prints it. */
import { Socket } from "node:net";
import { getSupabase, hasSupabase } from "./supabase-client.js";
import { kitchenKotTicket } from "./KitchenKotTicket.js";

const LOOK_EVERY = 4000;           // how often to check for tickets still to print
const SEND_TIMEOUT = 8000;         // a printer that hasn't answered by then is off or unreachable
const KEEP_TRYING = 12 * 3600_000; // a ticket still unprinted 12 hours after it was asked for is left
const KOT_COLUMNS = "id, order_number, customer_name, table_number, free_drink_name, free_dessert_name, prize, placed_at, kot_reprint, order_items(id, menu_item_id, item_name, quantity)";

/* sends the bytes to host:port, the way LAN receipt printers take print jobs */
export function sendToKotPrinter(host, port, bytes) {
  return new Promise((resolve, reject) => {
    const socket = new Socket();
    socket.setTimeout(SEND_TIMEOUT);
    socket.once("timeout", () => socket.destroy(new Error("the printer didn't answer")));
    socket.once("error", reject);
    socket.once("close", (failed) => { if (!failed) resolve(); });
    socket.connect(port, host, () => socket.end(bytes));
  });
}

// a Supabase order row → what the ticket needs
const kotOrder = (o) => ({
  number: o.order_number, table: o.table_number, name: o.customer_name, placedAt: Date.parse(o.placed_at),
  items: [...o.order_items].sort((a, b) => a.id - b.id).map((i) => ({ id: i.menu_item_id, name: i.item_name, qty: i.quantity })),
  freeDrink: o.free_drink_name ? { name: o.free_drink_name } : null, freeDessert: o.free_dessert_name ? { name: o.free_dessert_name } : null, prize: o.prize,
});

/* keepAlive: keep the program running for the printer alone (the print helper); a web server runs anyway */
export function createKitchenKotPrinter(env = process.env, { keepAlive = false } = {}) {
  const host = String(env.KOT_PRINTER_IP || "").trim();
  if (!host) return { prints: false, nudge() {}, health: () => ({ ok: true }) };
  const port = Number(env.KOT_PRINTER_PORT) || 9100;
  const ticket = { cafeName: env.KOT_CAFE_NAME || "Social Crust", width: env.KOT_PAPER_WIDTH === "58" ? 32 : 48 };

  let problem = "", busy = false, again = false;
  const fine = (what) => { if (problem) console.log("[kaapi] KOT printer is working again."); problem = ""; if (what) console.log(`[kaapi] KOT printed: ${what}`); };
  const trouble = (what, e) => {
    const msg = `${what}: ${e.message || e}`;
    if (msg !== problem) console.error(`[kaapi] KOT printer (${host}:${port}) ${msg}`); // once, not every few seconds
    problem = msg;
  };

  async function printWaiting() {
    if (!hasSupabase()) return trouble("can't read orders", "SUPABASE_URL and SUPABASE_SECRET_KEY are missing from .env");
    const db = getSupabase();
    const { data: waiting, error } = await db.from("orders").select(KOT_COLUMNS)
      .not("placed_at", "is", null).is("kot_printed_at", null)
      .gte("kot_requested_at", new Date(Date.now() - KEEP_TRYING).toISOString())
      .order("kot_requested_at", { ascending: true }).limit(10);
    if (error) return trouble("can't read orders (have 007_kot-printing.sql and 008_live-server.sql been run in Supabase?)", error);
    for (const o of waiting) {
      const { data: mine, error: markError } = await db.from("orders").update({ kot_printed_at: new Date().toISOString(), kot_reprint: false })
        .eq("id", o.id).is("kot_printed_at", null).select("id");
      if (markError) return trouble("can't mark an order printed", markError);
      if (!mine.length) continue; // another computer printed it
      try {
        await sendToKotPrinter(host, port, kitchenKotTicket(kotOrder(o), { ...ticket, reprint: o.kot_reprint }));
        fine(`#${o.order_number}, table ${o.table_number}${o.kot_reprint ? " (reprint)" : ""}`);
      } catch (e) {
        await db.from("orders").update({ kot_printed_at: null, kot_reprint: o.kot_reprint }).eq("id", o.id); // try again on the next look
        return trouble("isn't taking tickets", e);
      }
    }
  }

  // looks for tickets now; a look already running looks again when it ends, so no ticket waits for the next round
  function nudge() {
    if (busy) { again = true; return; }
    busy = true;
    (async () => {
      do { again = false; await printWaiting().catch((e) => trouble("failed", e)); } while (again);
    })().finally(() => { busy = false; });
  }
  const timer = setInterval(nudge, LOOK_EVERY);
  if (!keepAlive) timer.unref();
  nudge();
  console.log(`[kaapi] KOT printer on: ${host}:${port}`);

  return { prints: true, nudge, health: () => ({ ok: !problem }) };
}
