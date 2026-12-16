/* Prints kitchen tickets (KOT) on the café's LAN printers (Essae, or any ESC/POS printers).
   It prints only on a computer inside the café, on the same network as the printers: the print helper
   (npm run kot-helper, server/KitchenKotHelper.js), or npm start / npm run dev where KOT_PRINTER_IP is set.
   The live site on Vercel never prints: it can't reach a printer inside the café.

   The printers are the ones in the admin (Settings > Kitchen printers; kot_printers, 035_kot-printers.sql), read again
   every few seconds, so a change there needs no restart. Until 035 has been run, the one printer in .env is used.

   The print queue is in Supabase: an order whose kot_printed_at is empty is waiting for its ticket, and "Reprint KOT"
   puts it back (with kot_reprint, so the ticket says REPRINT). Every printer that is on prints every ticket. Before
   sending one, the ticket is claimed for that printer (kot_prints), so two computers never print it twice. If the printer
   doesn't take it, the claim comes off and it prints once the printer is back; the other printers carry on meanwhile.
   Once all of them have printed it, the order gets its kot_printed_at. */
import { Socket } from "node:net";
import { getSupabase, hasSupabase } from "./supabase-client.js";
import { kitchenKotTicket } from "./KitchenKotTicket.js";

const LOOK_EVERY = 4000;           // how often to check for tickets still to print
const SEND_TIMEOUT = 8000;         // a printer that hasn't answered by then is off or unreachable
const KEEP_TRYING = 12 * 3600_000; // a ticket still unprinted 12 hours after it was asked for is left
const KOT_COLUMNS = "*, order_items(id, menu_item_id, item_name, quantity)";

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
  number: o.bill_number ?? o.order_number, table: o.table_number, name: o.customer_name, placedAt: Date.parse(o.placed_at),
  items: [...o.order_items].sort((a, b) => a.id - b.id).map((i) => ({ id: i.menu_item_id, name: i.item_name, qty: i.quantity })),
  freeDrink: o.free_drink_name ? { name: o.free_drink_name } : null, freeDessert: o.free_dessert_name ? { name: o.free_dessert_name } : null, prize: o.prize,
});

/* A test ticket, for "Print a test" in the admin */
const testTicket = (printer, ticket) => kitchenKotTicket({ number: "TEST", table: "-", name: "", placedAt: Date.now(), items: [{ id: "test", name: `${printer.name} is working`, qty: 1 }] }, ticket);

/* keepAlive: the print helper. It always prints, and the program keeps running for the printers alone */
export function createKitchenKotPrinter(env = process.env, { keepAlive = false } = {}) {
  const envHost = String(env.KOT_PRINTER_IP || "").trim();
  if (env.VERCEL || !(keepAlive || envHost)) return { prints: false, nudge() {}, health: () => ({ ok: true }) };
  const envPrinter = envHost && { id: null, name: "Kitchen", ip: envHost, port: Number(env.KOT_PRINTER_PORT) || 9100, paper_width: env.KOT_PAPER_WIDTH === "58" ? 58 : 80 };

  const problems = new Map(); // what is wrong now, by printer ("" = Supabase or the setup); each is logged once, not every few seconds
  const fine = (key, label) => { if (problems.delete(key)) console.log(`[kaapi] ${label} is working again.`); };
  const trouble = (key, label, what, e) => {
    const msg = `${what}: ${e.message || e}`;
    if (msg !== problems.get(key)) console.error(`[kaapi] ${label} ${msg}`);
    problems.set(key, msg);
  };
  const keyOf = (p) => p.id || "env", labelOf = (p) => `KOT printer ${p.name} (${p.ip}:${p.port})`;

  /* The printers that are on. managed: they come from the admin (false: 035 hasn't been run, so the one in .env) */
  let cafeName = "Social Crust", listed = "";
  async function readPrinters(db) {
    const { data, error } = await db.from("kot_printers").select("id, name, ip, port, paper_width, problem, test_requested_at").eq("is_on", true).order("created_at");
    if (error && !/kot_printers/.test(error.message)) throw new Error(`can't read the printers: ${error.message}`);
    const settings = await db.from("cafe_settings").select("*").maybeSingle();
    if (settings.error) throw new Error(`can't read the settings: ${settings.error.message}`);
    cafeName = env.KOT_CAFE_NAME || settings.data?.cafe_name || "Social Crust";
    const found = error ? { managed: false, on: true, printers: envPrinter ? [envPrinter] : [] }
      : { managed: true, on: settings.data?.kot_printing_on !== false, printers: data };
    const list = !found.on ? "KOT printing is switched off in the admin." : found.printers.length ? `KOT printers: ${found.printers.map((p) => `${p.name} ${p.ip}:${p.port}`).join(", ")}`
      : `No KOT printer is ${found.managed ? "switched on. Add one in the admin, Settings > Kitchen printers." : "set up. Run supabase/migrations/035_kot-printers.sql, then add one in the admin."}`;
    if (list !== listed) console.log(`[kaapi] ${list}`);
    listed = list;
    return found;
  }

  /* One ticket for one printer. claim: true when this computer may print it; release: it didn't print after all */
  const managedTicket = (db, printer, o) => {
    const mine = (q) => q.eq("order_id", o.id).eq("printer_id", printer.id).eq("requested_at", o.kot_requested_at);
    return {
      claim: () => db.from("kot_prints").upsert({ order_id: o.id, printer_id: printer.id, requested_at: o.kot_requested_at }, { onConflict: "order_id,printer_id,requested_at", ignoreDuplicates: true }).select("order_id"),
      release: () => mine(db.from("kot_prints").delete()),
      done: () => mine(db.from("kot_prints").update({ printed_at: new Date().toISOString() })),
    };
  };
  const envTicket = (db, o) => ({ // before 035: the order itself is the claim
    claim: () => db.from("orders").update({ kot_printed_at: new Date().toISOString(), kot_reprint: false }).eq("id", o.id).is("kot_printed_at", null).select("id"),
    release: () => db.from("orders").update({ kot_printed_at: null, kot_reprint: o.kot_reprint }).eq("id", o.id),
    done: async () => ({}),
  });
  // how the printer is doing, for the admin
  const note = (db, printer, columns) => printer.id ? db.from("kot_printers").update(columns).eq("id", printer.id).eq("ip", printer.ip).eq("port", printer.port) : null; // not if it has just moved

  async function printOn(db, printer, waiting) {
    const key = keyOf(printer), label = labelOf(printer), ticket = { cafeName, width: printer.paper_width === 58 ? 32 : 48 };
    const send = async (bytes) => {
      try { await sendToKotPrinter(printer.ip, printer.port, bytes); } catch (e) {
        trouble(key, label, "isn't taking tickets", e);
        await note(db, printer, { problem: String(e.message || e).slice(0, 200), problem_at: new Date().toISOString() });
        return false;
      }
      fine(key, label);
      await note(db, printer, { problem: null, problem_at: null, last_printed_at: new Date().toISOString() });
      return true;
    };
    if (printer.test_requested_at) {
      const { data: mine } = await db.from("kot_printers").update({ test_requested_at: null }).eq("id", printer.id).eq("test_requested_at", printer.test_requested_at).select("id");
      if (mine?.length) { if (!(await send(testTicket(printer, ticket)))) return; console.log(`[kaapi] Test printed on ${printer.name}`); }
    }
    if (!waiting.length) return;
    const { data: orders, error } = await db.from("orders").select(KOT_COLUMNS).in("id", waiting.slice(0, 10).map((o) => o.id)).is("kot_printed_at", null).order("kot_requested_at");
    if (error) return trouble("", "KOT printing", "can't read orders", error);
    for (const o of orders) {
      const job = printer.id ? managedTicket(db, printer, o) : envTicket(db, o);
      const claimed = await job.claim();
      if (claimed.error) return trouble("", "KOT printing", "can't mark an order printed", claimed.error);
      if (!claimed.data.length) continue; // another computer is printing it
      if (!(await send(kitchenKotTicket(kotOrder(o), { ...ticket, reprint: o.kot_reprint })))) { await job.release(); return; } // try again on the next look
      await job.done();
      console.log(`[kaapi] KOT printed on ${printer.name}: #${o.bill_number ?? o.order_number}, table ${o.table_number}${o.kot_reprint ? " (reprint)" : ""}`);
    }
  }

  const working = new Set(); // printers busy right now: a slow one never holds up the others
  let checkedIn = 0;
  async function look() {
    if (!hasSupabase()) return trouble("", "KOT printing", "can't read orders", "SUPABASE_URL and SUPABASE_SECRET_KEY are missing from .env");
    const db = getSupabase(), { managed, on, printers } = await readPrinters(db);
    if (managed && Date.now() - checkedIn > 30_000) {
      const { error } = await db.rpc("note_kot_helper");
      if (error) console.error("[kaapi] KOT printing can't check in:", error.message); else checkedIn = Date.now();
    }
    for (const key of problems.keys()) if (key && !printers.some((p) => keyOf(p) === key)) problems.delete(key); // switched off or removed
    const { data: waiting, error } = !on ? { data: [] } : await db.from("orders").select("id, kot_requested_at" + (managed ? ", kot_prints(printer_id, requested_at, printed_at)" : ""))
      .not("placed_at", "is", null).is("kot_printed_at", null)
      .gte("kot_requested_at", new Date(Date.now() - KEEP_TRYING).toISOString())
      .order("kot_requested_at", { ascending: true }).limit(300);
    if (error) throw new Error(`can't read orders: ${error.message}`);
    fine("", "KOT printing");
    const printOf = (o, p) => o.kot_prints?.find((x) => x.printer_id === p.id && x.requested_at === o.kot_requested_at);
    if (managed && printers.length) for (const o of waiting.filter((o) => printers.every((p) => printOf(o, p)?.printed_at))) { // printed everywhere
      await db.from("orders").update({ kot_printed_at: new Date().toISOString(), kot_reprint: false }).eq("id", o.id).eq("kot_requested_at", o.kot_requested_at);
    }
    for (const printer of printers) {
      const key = keyOf(printer), todo = waiting.filter((o) => !printOf(o, printer)), test = printer.test_requested_at;
      if (working.has(key) || !(todo.length || test) || (!on && !test)) continue;
      working.add(key);
      printOn(db, printer, todo).catch((e) => trouble(key, labelOf(printer), "failed", e)).finally(() => { working.delete(key); if (!problems.has(key)) nudge(); });
    }
  }

  // looks for tickets now; a look already running looks again when it ends, so no ticket waits for the next round
  let busy = false, again = false;
  function nudge() {
    if (busy) { again = true; return; }
    busy = true;
    (async () => {
      do { again = false; await look().catch((e) => trouble("", "KOT printing", "has a problem", e)); } while (again);
    })().finally(() => { busy = false; });
  }
  const timer = setInterval(nudge, LOOK_EVERY);
  if (!keepAlive) timer.unref();
  nudge();

  return { prints: true, nudge, health: () => ({ ok: !problems.size }) };
}
