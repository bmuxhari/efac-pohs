/* Prints each new order's kitchen ticket (KOT) on the kitchen's LAN printer (an Essae, or any ESC/POS printer).
   It is on only when KOT_PRINTER_IP is set in .env, and the server must be on the café's own network.

   A LAN receipt printer takes a ticket as plain bytes on port 9100. Every few seconds, and right after
   an order is placed, the server looks for orders whose ticket hasn't printed (orders.kot_printed_at is empty,
   supabase/migrations/007_kot-printing.sql), marks one as printed and sends it. If the printer doesn't take it,
   the mark comes off again, so the ticket prints once the printer is back on. Each order prints once, even with
   two servers running, because only the one that marks the order first prints it. */
import { Socket } from "node:net";
import { getSupabase, hasSupabase } from "./supabase-client.js";
import { kitchenKotTicket } from "./KitchenKotTicket.js";

const LOOK_EVERY = 4000;           // how often to check for tickets still to print
const SEND_TIMEOUT = 8000;         // a printer that hasn't answered by then is off or unreachable
const KEEP_TRYING = 12 * 3600_000; // an order still unprinted after 12 hours is left (reprint it by hand)
const KOT_COLUMNS = "id, order_number, customer_name, table_number, free_drink_name, prize, placed_at, order_items(id, menu_item_id, item_name, quantity)";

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
  freeDrink: o.free_drink_name ? { name: o.free_drink_name } : null, prize: o.prize,
});

export function createKitchenKotPrinter(env = process.env) {
  const host = String(env.KOT_PRINTER_IP || "").trim();
  if (!host) {
    return {
      on: false, nudge() {}, health: () => ({ on: false }),
      reprint: async () => { throw new Error("No KOT printer is set up. Add KOT_PRINTER_IP to .env."); },
    };
  }
  const port = Number(env.KOT_PRINTER_PORT) || 9100;
  const ticket = { cafeName: env.KOT_CAFE_NAME || "Social Crust", width: env.KOT_PAPER_WIDTH === "58" ? 32 : 48 };
  const send = (o, reprint = false) => sendToKotPrinter(host, port, kitchenKotTicket(kotOrder(o), { ...ticket, reprint }));

  let problem = "", busy = false, again = false;
  const fine = () => { if (problem) console.log("[kaapi] KOT printer is working again."); problem = ""; };
  const trouble = (what, e) => {
    const msg = `${what}: ${e.message || e}`;
    if (msg !== problem) console.error(`[kaapi] KOT printer (${host}:${port}) ${msg}`); // once, not every few seconds
    problem = msg;
  };

  async function printWaiting() {
    if (!hasSupabase()) return;
    const db = getSupabase();
    const { data: waiting, error } = await db.from("orders").select(KOT_COLUMNS)
      .not("placed_at", "is", null).is("kot_printed_at", null)
      .gte("placed_at", new Date(Date.now() - KEEP_TRYING).toISOString())
      .order("placed_at", { ascending: true }).limit(10);
    if (error) return trouble("can't read orders (has 007_kot-printing.sql been run in Supabase?)", error);
    for (const o of waiting) {
      const { data: mine, error: markError } = await db.from("orders").update({ kot_printed_at: new Date().toISOString() })
        .eq("id", o.id).is("kot_printed_at", null).select("id");
      if (markError) return trouble("can't mark an order printed", markError);
      if (!mine.length) continue; // another server printed it
      try {
        await send(o);
        fine();
      } catch (e) {
        await db.from("orders").update({ kot_printed_at: null }).eq("id", o.id); // try again on the next look
        return trouble("isn't taking tickets", e);
      }
    }
  }

  // looks for tickets now; a look already running looks again when it ends, so no order waits for the next round
  function nudge() {
    if (busy) { again = true; return; }
    busy = true;
    (async () => {
      do { again = false; await printWaiting().catch((e) => trouble("failed", e)); } while (again);
    })().finally(() => { busy = false; });
  }
  setInterval(nudge, LOOK_EVERY).unref();
  nudge();
  console.log(`[kaapi] KOT printer on: ${host}:${port}`);

  return {
    on: true,
    nudge,
    health: () => ({ on: true, ok: !problem }),
    /* prints the ticket again, marked REPRINT (the kitchen screen's "Reprint KOT") */
    async reprint(id) {
      const { data: o, error } = await getSupabase().from("orders").select(KOT_COLUMNS).eq("id", id).not("placed_at", "is", null).maybeSingle();
      if (error) throw error;
      if (!o) return false;
      try { await send(o, true); fine(); } catch (e) { trouble("isn't taking tickets", e); throw e; }
      await getSupabase().from("orders").update({ kot_printed_at: new Date().toISOString() }).eq("id", id).is("kot_printed_at", null);
      return true;
    },
  };
}
