/* Kaapi ordering API. Plain Node, no framework. See .env.example for the keys. */
import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { makeKeys, publicKeyOf, pushHostOk, sendPush } from "./push.js";
import { MENU, findItem, ORDER_NEWS, stageOf, TABLES, STARS_NEEDED, STAR_MIN_ORDER, DRINK_MIN_ORDER, SPIN_MIN_ORDER, PRIZES, priceOrder } from "../menu-data.js";

const MIN = 60_000, DAY = 24 * 60 * MIN;
const OTP_LIFE = 5 * MIN, RESEND_WAIT = 30_000, SESSION_LIFE = 30 * DAY;
const FLOW = ["placed", "preparing", "ready", "served"];

const sha = (s) => createHash("sha256").update(s).digest("hex");
const same = (a, b) => timingSafeEqual(Buffer.from(sha(String(a))), Buffer.from(sha(String(b))));
const monthNow = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }).slice(0, 7);
class Fail extends Error { constructor(status, msg) { super(msg); this.status = status; } }

export function createApi({ dev = false } = {}) {
  if (existsSync(".env")) process.loadEnvFile(".env");
  const env = process.env;
  const allowDemo = dev || env.DEMO_MODE === "true";
  const whatsapp = Boolean(env.WHATSAPP_TOKEN && env.WHATSAPP_PHONE_ID && env.WHATSAPP_TEMPLATE);
  const pin = env.KITCHEN_PIN || (allowDemo ? "1234" : "");

  /* ---------- storage: one JSON file ---------- */
  const file = resolve(env.DATA_FILE || "data/kaapi-db.json");
  const db = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { users: {}, sessions: {}, orders: [], nextOrder: 101 };
  for (const o of db.orders) if (o.paidAt) { o.placedAt = o.paidAt; delete o.paidAt; } // saved when orders were paid for on the site
  function save() {
    mkdirSync(dirname(file), { recursive: true });
    const text = JSON.stringify(db, null, 1);
    writeFileSync(file + ".tmp", text);
    try { renameSync(file + ".tmp", file); } catch { writeFileSync(file, text); } // OneDrive can briefly lock the file
  }

  /* ---------- push: tells a customer their order moved on, even with the site closed ---------- */
  if (!db.vapid) { db.vapid = makeKeys(); save(); }
  const pushFrom = env.VAPID_SUBJECT || "mailto:admin@localhost"; // set VAPID_SUBJECT in .env to the café's real email or site
  const photoOf = (o) => { const m = o.items.map((i) => findItem(i.id)).find((m) => m && existsSync(resolve("public/images", m.img))); return m ? "/images/" + m.img : undefined; };
  function pushOrder(o) {
    const u = db.users[o.phone];
    if (!ORDER_NEWS[o.status] || o.status === "placed" || !u?.push?.length) return;
    const [title, body] = ORDER_NEWS[o.status](o);
    const message = { title, body, image: photoOf(o), tag: "order-" + o.id, step: FLOW.indexOf(o.status), url: "/orders.html#order" };
    for (const sub of u.push) sendPush(sub, message, db.vapid, pushFrom).then((r) => {
      if (r === "gone") { u.push = u.push.filter((x) => x.endpoint !== sub.endpoint); save(); }
    }).catch(() => {});
  }

  /* every 15 seconds, open orders move on by the clock, and their customers hear about it */
  const tick = setInterval(() => {
    let changed = false;
    for (const o of db.orders) {
      if (!o.placedAt || o.status === "served") continue;
      const s = stageOf(o);
      if (s !== o.status) { o.status = s; changed = true; pushOrder(o); }
    }
    if (changed) save();
  }, 15_000);
  tick.unref?.();

  /* ---------- rate limits (memory) ---------- */
  const hits = new Map();
  function limit(key, max, windowMs, msg) {
    const now = Date.now(), list = (hits.get(key) || []).filter((t) => now - t < windowMs);
    if (list.length >= max) throw new Fail(429, msg);
    list.push(now); hits.set(key, list);
    if (hits.size > 5000) hits.clear();
  }

  /* ---------- users, stars ---------- */
  const otps = new Map();
  const cookieToken = (req) => /(?:^|;\s*)kaapi=([a-f0-9]{64})/.exec(req.headers.cookie || "")?.[1];
  function currentUser(req) {
    const t = cookieToken(req), s = t && db.sessions[sha(t)];
    return s && s.until > Date.now() ? db.users[s.phone] : null;
  }
  function needUser(req) {
    const u = currentUser(req);
    if (!u) throw new Fail(401, "Please log in again.");
    return u;
  }
  function rollMonth(u) { if (u.month !== monthNow()) { u.month = monthNow(); u.stars = 0; u.drinkStars = 0; } }
  const publicUser = (u) => { rollMonth(u); return { name: u.name, phone: u.phone, stars: u.stars, rewards: u.rewards, drinkStars: u.drinkStars || 0, drinks: u.drinks || 0 }; };
  const publicOrder = ({ id, number, table, items, subtotal, freeDrink, drinkOff, discount, percent, usedReward, total, status, starEarned, rewardEarned, drinkStarEarned, drinkRewardEarned, spin, prize, createdAt, placedAt }) =>
    ({ id, number, table, items, subtotal, freeDrink, drinkOff, discount, percent, usedReward, total, status, starEarned, rewardEarned, drinkStarEarned, drinkRewardEarned, spin, prize, createdAt, placedAt });

  async function sendWhatsApp(phone, code) {
    const r = await fetch(`https://graph.facebook.com/${env.WHATSAPP_API_VERSION || "v23.0"}/${env.WHATSAPP_PHONE_ID}/messages`, {
      method: "POST", signal: AbortSignal.timeout(12_000),
      headers: { Authorization: `Bearer ${env.WHATSAPP_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp", to: "91" + phone, type: "template",
        template: {
          name: env.WHATSAPP_TEMPLATE, language: { code: env.WHATSAPP_TEMPLATE_LANG || "en_US" },
          components: [
            { type: "body", parameters: [{ type: "text", text: code }] },
            { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: code }] },
          ],
        },
      }),
    }).catch((e) => ({ ok: false, status: e.name }));
    if (!r.ok) {
      console.error("[kaapi] WhatsApp send failed:", r.status, r.text ? await r.text() : "");
      throw new Fail(502, "We couldn't send the WhatsApp code. Please try again in a minute.");
    }
  }

  const readPhone = (v) => {
    const p = String(v || "").replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, "");
    if (!/^[6-9]\d{9}$/.test(p)) throw new Fail(400, "Enter a valid 10-digit WhatsApp number.");
    return p;
  };

  function place(order, user) {
    order.status = "placed"; order.placedAt = Date.now();
    if (order.usedReward) user.rewards--;
    if (order.freeDrink) user.drinks--;
    rollMonth(user);
    order.spin = order.subtotal >= SPIN_MIN_ORDER;
    // stars go by the food and drink total, before discounts; an order of 1,999 or more earns both kinds
    if (order.subtotal >= DRINK_MIN_ORDER) {
      order.drinkStarEarned = true;
      user.drinkStars = (user.drinkStars || 0) + 1;
      if (user.drinkStars >= STARS_NEEDED) { user.drinkStars = 0; user.drinks = (user.drinks || 0) + 1; order.drinkRewardEarned = true; }
    }
    if (order.subtotal >= STAR_MIN_ORDER) {
      order.starEarned = true;
      user.stars++;
      if (user.stars >= STARS_NEEDED) { user.stars = 0; user.rewards++; order.rewardEarned = true; }
    }
    save();
  }

  function needPin(req) {
    if (!pin) throw new Fail(503, "Set KITCHEN_PIN on the server first.");
    const key = "pin" + req.socket.remoteAddress;
    if ((hits.get(key) || []).filter((t) => Date.now() - t < 10 * MIN).length >= 10) throw new Fail(429, "Too many wrong PINs. Wait 10 minutes.");
    if (!same(req.headers["x-kitchen-pin"] || "", pin)) {
      limit(key, 10, 10 * MIN, "Too many wrong PINs. Wait 10 minutes.");
      throw new Fail(401, "Wrong PIN.");
    }
  }

  const routes = {
    "GET /api/config": () => ({ demoOtp: !whatsapp && allowDemo, pushKey: publicKeyOf(db.vapid) }),

    /* this browser wants to hear about the customer's orders */
    "POST /api/push": (req, body) => {
      const u = needUser(req), endpoint = String(body.endpoint || ""), p256dh = String(body.keys?.p256dh || ""), auth = String(body.keys?.auth || "");
      if (!pushHostOk(endpoint, dev) || endpoint.length > 1000 || !/^[\w-]{80,100}$/.test(p256dh) || !/^[\w-]{16,30}$/.test(auth)) throw new Fail(400, "That browser can't take notifications.");
      u.push = [...(u.push || []).filter((x) => x.endpoint !== endpoint), { endpoint, keys: { p256dh, auth } }].slice(-5);
      save();
      return { ok: true };
    },

    "GET /api/me": (req) => { const u = currentUser(req); return { user: u ? publicUser(u) : null }; },

    "POST /api/otp": async (req, body) => {
      const name = String(body.name || "").trim().slice(0, 40), phone = readPhone(body.phone);
      if (name.length < 2) throw new Fail(400, "Please enter your name.");
      if (!whatsapp && !allowDemo) throw new Fail(503, "WhatsApp login isn't set up yet. Please ask our staff.");
      const old = otps.get(phone);
      if (old && Date.now() - old.sentAt < RESEND_WAIT) throw new Fail(429, "Please wait a few seconds before asking for another code.");
      limit("otp" + phone, 5, 60 * MIN, "Too many codes requested. Please try again in an hour.");
      limit("otpip" + req.socket.remoteAddress, 60, 60 * MIN, "Too many codes requested. Please try again later.");
      const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
      otps.set(phone, { hash: sha(phone + code), name, tries: 0, sentAt: Date.now() });
      if (!whatsapp) return { sent: true, demoCode: code };
      try { await sendWhatsApp(phone, code); } catch (e) { otps.delete(phone); throw e; }
      return { sent: true };
    },

    "POST /api/verify": (req, body, res) => {
      const phone = readPhone(body.phone), o = otps.get(phone);
      if (!o || Date.now() - o.sentAt > OTP_LIFE) throw new Fail(400, "That code has expired. Please ask for a new one.");
      if (o.tries >= 5) throw new Fail(429, "Too many wrong tries. Please ask for a new code.");
      o.tries++;
      if (!same(o.hash, sha(phone + String(body.code || "")))) throw new Fail(400, "That code isn't right. Please check and try again.");
      otps.delete(phone);
      const u = db.users[phone] ||= { phone, stars: 0, rewards: 0, month: monthNow(), since: Date.now() };
      u.name = o.name;
      const token = randomBytes(32).toString("hex");
      for (const k in db.sessions) if (db.sessions[k].until < Date.now()) delete db.sessions[k];
      db.sessions[sha(token)] = { phone, until: Date.now() + SESSION_LIFE };
      save();
      const secure = req.headers["x-forwarded-proto"] === "https" ? "; Secure" : "";
      res.setHeader("Set-Cookie", `kaapi=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_LIFE / 1000}${secure}`);
      return { user: publicUser(u) };
    },

    "POST /api/logout": (req, body, res) => {
      const u = currentUser(req), t = cookieToken(req);
      if (u?.push && body?.endpoint) u.push = u.push.filter((x) => x.endpoint !== body.endpoint); // this browser stops hearing about the orders
      if (t) { delete db.sessions[sha(t)]; save(); }
      res.setHeader("Set-Cookie", "kaapi=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0");
      return { ok: true };
    },

    /* removes the account, signs it out everywhere, and takes the name and number off its past orders */
    "POST /api/account/delete": (req, body, res) => {
      const u = needUser(req), phone = u.phone;
      delete db.users[phone];
      for (const k in db.sessions) if (db.sessions[k].phone === phone) delete db.sessions[k];
      for (const o of db.orders) if (o.phone === phone) { o.phone = null; o.name = "Guest"; }
      save();
      res.setHeader("Set-Cookie", "kaapi=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0");
      return { ok: true };
    },

    "GET /api/orders": (req) => {
      const u = needUser(req);
      return { user: publicUser(u), orders: db.orders.filter((o) => o.phone === u.phone && o.placedAt).slice(-10).reverse().map(publicOrder) };
    },

    "POST /api/orders": (req, body) => {
      const u = needUser(req), table = Number(body.table);
      if (!Number.isInteger(table) || table < 1 || table > TABLES) throw new Fail(400, "Please choose your table first.");
      const sent = body.key && db.orders.find((o) => o.phone === u.phone && o.key === String(body.key)); // the same tap sent twice
      if (sent) return { order: publicOrder(sent), user: publicUser(u) };
      if (!Array.isArray(body.items) || !body.items.length || body.items.length > MENU.length * 3) throw new Fail(400, "Your order is empty.");
      const items = [...new Map(body.items.map((i) => [i?.id, i])).values()].map((i) => {
        const m = findItem(i?.id), qty = Number(i?.qty);
        const dishes = m?.dish ? Number(body.items.find((x) => x?.id === m.dish)?.qty) || 0 : 20; // no more add-ons than dishes
        if (!m || !Number.isInteger(qty) || qty < 1 || qty > 20 || qty > dishes) throw new Fail(400, "Something in your order has changed. Please check it again.");
        return { id: m.id, name: m.name, price: m.price, qty };
      });
      limit("order" + u.phone, 20, 60 * MIN, "Too many orders. Please wait a while.");
      rollMonth(u);
      const order = { id: randomBytes(8).toString("hex"), number: db.nextOrder++, phone: u.phone, name: u.name, table, items, ...priceOrder(items, u), key: String(body.key || "").slice(0, 60), createdAt: Date.now() };
      db.orders.push(order);
      place(order, u);
      return { order: publicOrder(order), user: publicUser(u) };
    },

    "POST /api/spin": (req, body) => {
      const u = needUser(req), order = db.orders.find((o) => o.id === body.orderId && o.phone === u.phone && o.placedAt);
      if (!order?.spin) throw new Fail(400, "This order doesn't have a spin.");
      if (!order.prize) { order.prize = PRIZES[randomInt(PRIZES.length)]; save(); } // one spin only: asking again gives the same treat
      return { order: publicOrder(order) };
    },

    "GET /api/kitchen": (req) => {
      needPin(req);
      return { orders: db.orders.filter((o) => (o.placedAt && o.status !== "served") || (o.prize && !o.prizeGiven)).map((o) => ({ ...publicOrder(o), name: o.name })) };
    },
    "POST /api/kitchen": (req, body) => {
      needPin(req);
      const o = db.orders.find((x) => x.id === body.id), i = o ? FLOW.indexOf(o.status) : -1;
      if (o?.status === "served" && o.prize && !o.prizeGiven) o.prizeGiven = true; // they spun after the food was served
      else if (i < 0 || i === FLOW.length - 1) throw new Fail(400, "That order can't be moved on.");
      else if (o.status === body.from) { // a double tap won't skip a step
        o.status = FLOW[i + 1];
        pushOrder(o);
        if (o.status === "served" && o.prize) o.prizeGiven = body.prize === o.prize;
      }
      save();
      return { ok: true };
    },
  };

  async function readBody(req) {
    if (!/^application\/json/.test(req.headers["content-type"] || "")) throw new Fail(415, "Send JSON.");
    let text = "";
    for await (const chunk of req) { text += chunk; if (text.length > 20_000) throw new Fail(413, "Too large."); }
    try { const v = JSON.parse(text || "{}"); return v && typeof v === "object" ? v : {}; } catch { throw new Fail(400, "Bad JSON."); }
  }

  return async function api(req, res, next) {
    const path = (req.url || "").split("?")[0];
    if (!path.startsWith("/api/")) return next();
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Cache-Control", "no-store");
    try {
      const route = Object.hasOwn(routes, `${req.method} ${path}`) && routes[`${req.method} ${path}`];
      if (!route) throw new Fail(404, "Not found.");
      const body = req.method === "POST" ? await readBody(req) : null;
      res.end(JSON.stringify(await route(req, body, res)));
    } catch (e) {
      if (!(e instanceof Fail)) console.error("[kaapi]", e);
      res.statusCode = e.status || 500;
      res.end(JSON.stringify({ error: e instanceof Fail ? e.message : "Something went wrong. Please try again." }));
    }
  };
}
