/* Demo only: the same answers as server/api.js, kept in this browser. No message is sent,
   and the café does not receive these orders. */
import { findItem, isTable, STARS_NEEDED, STAR_MIN_ORDER, DRINK_MIN_ORDER, wheelPrizes, priceNow, priceOrder } from "./menu-data.js";
const KEY = "kaapi-demo", FLOW = ["placed", "preparing", "ready", "served"];
const fail = (status, msg) => { throw Object.assign(new Error(msg), { status }); };
const load = () => { try { return moved(JSON.parse(localStorage.getItem(KEY))) || fresh(); } catch { return fresh(); } };
const moved = (db) => { db?.orders.forEach((o) => { o.placedAt ??= o.paidAt; }); return db; }; // saved when orders were paid for on the site
const fresh = () => ({ users: {}, orders: [], next: 101, session: null });
const save = (db) => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { fail(500, "Your browser is blocking storage, so the demo can't save your order. Try a normal (not private) window."); } };
const month = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }).slice(0, 7);
const readPhone = (v) => {
  const p = String(v || "").replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, "");
  return /^[6-9]\d{9}$/.test(p) ? p : fail(400, "Enter a valid 10-digit WhatsApp number.");
};
let otp;

export function demoApi(path, body, headers) {
  const db = load(), u = db.users[db.session];
  if (u && u.month !== month()) { u.month = month(); u.stars = 0; u.drinkStars = 0; }
  const me = () => ({ name: u.name, phone: u.phone, stars: u.stars, rewards: u.rewards, drinkStars: u.drinkStars || 0, drinks: u.drinks || 0 });
  const needUser = () => u || fail(401, "Please log in again.");

  switch (path + (body ? " post" : "")) {
    case "config": return { demoOtp: true };
    case "menu": return { menu: null }; // the demo keeps the starting menu in menu-data.js
    case "me": return { user: u ? me() : null };
    case "otp post": {
      const name = String(body.name || "").trim().slice(0, 40), phone = readPhone(body.phone);
      if (name.length < 2) fail(400, "Please enter your name.");
      otp = { phone, name, code: String(crypto.getRandomValues(new Uint32Array(1))[0] % 1e6).padStart(6, "0") };
      return { sent: true, demoCode: otp.code };
    }
    case "verify post": {
      const phone = readPhone(body.phone);
      if (!otp || otp.phone !== phone) fail(400, "That code has expired. Please ask for a new one.");
      if (otp.code !== String(body.code)) fail(400, "That code isn't right. Please check and try again.");
      const user = db.users[phone] ||= { phone, stars: 0, rewards: 0, month: month() };
      user.name = otp.name; db.session = phone; otp = null;
      save(db);
      return { user };
    }
    case "logout post": db.session = null; save(db); return { ok: true };
    case "account-delete post": {
      needUser();
      delete db.users[u.phone];
      db.orders.forEach((o) => { if (o.phone === u.phone) { o.phone = null; o.name = "Guest"; } });
      db.session = null; save(db);
      return { ok: true };
    }
    case "orders": needUser(); return { user: me(), orders: db.orders.filter((o) => o.phone === u.phone && o.placedAt).slice(-10).reverse() };
    case "orders post": {
      needUser();
      const table = Number(body.table);
      if (!isTable(table)) fail(400, "Please choose your table first.");
      const items = body.items.map(({ id, qty }) => ({ ...findItem(id), qty })).map((m) => ({ id: m.id, name: m.name, price: priceNow(m), qty: m.qty }));
      if (!items.length) fail(400, "Your order is empty.");
      const o = { id: crypto.getRandomValues(new Uint32Array(2)).join("-"), number: db.next++, phone: u.phone, name: u.name, table, items, ...priceOrder(items, u), status: "placed", createdAt: Date.now(), placedAt: Date.now() };
      if (o.usedDessertReward) u.rewards--;
      if (o.usedDrinkReward) u.drinks--;
      if (o.subtotal >= DRINK_MIN_ORDER) { // one star per order: a beverage star from here, a dessert star below
        o.drinkStarEarned = true;
        if ((u.drinkStars = (u.drinkStars || 0) + 1) >= STARS_NEEDED) { u.drinkStars = 0; u.drinks = (u.drinks || 0) + 1; o.drinkRewardEarned = true; }
      } else if (o.subtotal >= STAR_MIN_ORDER) {
        o.starEarned = true;
        if (++u.stars >= STARS_NEEDED) { u.stars = 0; u.rewards++; o.rewardEarned = true; }
      }
      db.orders.push(o);
      save(db);
      return { order: o, user: me() };
    }
    case "spin post": {
      needUser();
      const o = db.orders.find((x) => x.id === body.orderId && x.phone === u.phone && x.placedAt);
      if (!o?.spin) fail(400, "This order doesn't have a spin.");
      if (!o.prize) { const onWheel = wheelPrizes(); o.prize = onWheel[Math.floor(Math.random() * onWheel.length)]; save(db); }
      return { order: o };
    }
    case "kitchen": case "kitchen post": {
      if (headers["x-kitchen-pin"] !== "1234") fail(401, "Wrong PIN.");
      if (!body) return { orders: db.orders.filter((o) => o.placedAt && (o.status !== "served" || (o.prize && !o.prizeGiven))) };
      const o = db.orders.find((x) => x.id === body.id);
      if (o && o.status === body.from && o.status !== "served") { o.status = FLOW[FLOW.indexOf(o.status) + 1]; if (o.status === "served" && o.prize) o.prizeGiven = body.prize === o.prize; save(db); }
      else if (o?.status === "served" && o.prize) { o.prizeGiven = true; save(db); }
      return { ok: true };
    }
  }
  fail(404, "Not found.");
}
