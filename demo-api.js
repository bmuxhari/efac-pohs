/* Demo only: the same answers as server/api.js, kept in this browser. No message is sent,
   and the café does not receive these orders. */
import { findItem, isTable, priceNow, priceOrder, rewardFor, rewardRule, rewardCard, rewardEnds, prizeSlots, prizeChoices, landOn, FIRST_ORDER, BIG_ORDER, isChoiceOffer } from "./menu-data.js";
const KEY = "kaapi-demo-2"; // 2: customers have an email, not a phone number
const fail = (status, msg) => { throw Object.assign(new Error(msg), { status }); };
const load = () => { try { return moved(JSON.parse(localStorage.getItem(KEY))) || fresh(); } catch { return fresh(); } };
const moved = (db) => { db?.orders.forEach((o) => { o.placedAt ??= o.paidAt; }); return db; }; // saved when orders were paid for on the site
const fresh = () => ({ users: {}, orders: [], session: null });
const dayOf = (at) => new Date(at).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }); // KOT numbers start from 1 each day, bill numbers never do
const save = (db) => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { fail(500, "Your browser is blocking storage, so the demo can't save your order. Try a normal (not private) window."); } };
const month = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }).slice(0, 7);

export function demoApi(path, body, headers) {
  const db = load(), u = db.users[db.session];
  if (u && u.month !== month()) { u.month = month(); u.stars = 0; u.drinkStars = 0; }
  // the rewards (040_rewards.sql): each reward's stars, month and kept toss or spin; and the first-order offer, until the first order
  const loyalty = () => ({ cards: u.cards || {}, firstOrder: !db.orders.some((o) => o.email === u.email && o.placedAt && o.status !== "cancelled") });
  const me = () => ({ id: u.id, name: u.name, phone: u.phone || null, email: u.email, loyalty: loyalty() });
  const readItems = () => {
    const items = (body.items || []).map(({ id, qty, note }) => ({ ...findItem(id), qty, note })).filter((m) => m.id).map((m) => ({ id: m.id, name: m.name, price: priceNow(m), qty: m.qty, ...(m.note && { note: m.note }) }));
    return items.length ? items : fail(400, "Your order is empty.");
  };
  const readDetails = () => {
    const name = String(body.name || "").trim(), phone = String(body.phone || "").replace(/\D/g, "").slice(-10);
    if (name.length < 2) fail(400, "Please enter your name (2 to 40 letters).");
    if (!/^[6-9]\d{9}$/.test(phone)) fail(400, "Enter a valid 10-digit mobile number.");
    return { name, phone };
  };
  const needUser = () => u || fail(401, "Please log in again.");

  switch (path + (body ? " post" : "")) {
    case "config": return { demo: true };
    case "menu": return { menu: null }; // the demo keeps the starting menu in menu-data.js
    case "tables-in-use": needUser(); return { inUse: [] }; // one person in one browser: nobody else is sitting anywhere
    case "me": return { user: u ? me() : null };
    case "google-login post": { // no Google here: everyone is the same demo customer
      const email = "demo@example.com", { name, phone } = readDetails();
      db.users[email] ||= { id: "demo", email, stars: 0, rewards: 0, month: month() };
      Object.assign(db.users[email], { name, phone });
      db.session = email;
      save(db);
      return { user: db.users[email] };
    }
    case "logout post": db.session = null; save(db); return { ok: true };
    case "account-delete post": {
      needUser();
      delete db.users[u.email];
      db.orders.forEach((o) => { if (o.email === u.email) { o.email = null; o.name = "Guest"; } });
      db.session = null; save(db);
      return { ok: true };
    }
    case "orders": {
      needUser();
      const mine = db.orders.filter((o) => o.email === u.email && o.placedAt);
      const history = mine.filter((o) => o.status !== "cancelled" && (o.starRule || o.reward)).reverse()
        .map((o) => ({ number: o.number, placedAt: o.placedAt, subtotal: o.subtotal, starRule: o.starRule || null, windowStart: o.windowStart || null, rewardRule: o.reward?.rule || null, rewardLabel: o.reward?.item?.name || o.reward?.label || null, rewardStart: o.rewardStart || null }));
      return { user: me(), orders: mine.slice(-10).reverse(), history };
    }
    case "orders post": {
      needUser();
      const table = Number(body.table);
      if (!isTable(table)) fail(400, "Please choose your table first.");
      const items = readItems(), now = Date.now();
      const bill = priceOrder(items, { loyalty: loyalty() }, now, body.reward || {});
      if (bill.needs) fail(409, bill.needs === "pick" ? "Please choose your free item in your cart first." : bill.needs === "first" ? "Please choose money off or a spin for your first order." : bill.needs === "big" ? "Please choose money off or a spin for your big order." : "Please toss or spin for your reward in your cart first.");
      const { reward, freeLine, needs, needsRule, prize, skipped, lostPrize, ...prices } = bill;
      const o = { id: crypto.getRandomValues(new Uint32Array(2)).join("-"), number: Math.max(0, ...db.orders.map((x) => x.number)) + 1, kotNumber: db.orders.filter((x) => dayOf(x.placedAt) === dayOf(now)).length + 1, email: u.email, name: u.name, table, people: Number(body.people) || null,
        items: freeLine ? [...items, { id: freeLine.id, name: freeLine.name, price: 0, qty: 1 }] : items, ...prices, status: "placed", createdAt: now, placedAt: now,
        reward: reward && { rule: reward.rule, label: reward.prize.label, kind: reward.prize.kind, percent: reward.prize.percent ?? (reward.item && prices.percent ? prices.percent : null), item: reward.item, off: reward.off }, starRule: null, rewardReady: false };
      // one star, for the reward this order's size falls in; or that reward is used (the same as place_customer_order)
      const rule = rewardFor(o.subtotal), cards = (u.cards ||= {});
      if (reward?.rule === BIG_ORDER && cards[BIG_ORDER]) cards[BIG_ORDER].prize = null; // the big order's spin is used up
      if (rule) {
        const card = { ...rewardCard({ loyalty: { cards } }, rule.id, now) };
        if (reward && reward.rule === rule.id) { o.rewardStart = card.startedAt; cards[rule.id] = { stars: 0, ready: false, startedAt: null, endsAt: null, prize: null }; }
        else if (card.ready) cards[rule.id] = card; // kept for later ("Not now"): no star
        else {
          if (!card.startedAt) { card.startedAt = now; card.endsAt = rewardEnds(now, rule.validMonths); }
          card.stars++; o.starRule = rule.id; o.windowStart = card.startedAt;
          if (card.stars >= rule.starsNeeded) { card.stars = rule.starsNeeded; card.ready = true; o.rewardReady = true; }
          cards[rule.id] = card;
        }
      }
      db.orders.push(o);
      save(db);
      return { order: o, user: me() };
    }
    case "reward-spin post": {
      needUser();
      const rule = rewardRule(String(body.rule)), card = rewardCard({ loyalty: loyalty() }, body.rule);
      const bill = priceOrder(readItems(), { loyalty: loyalty() }, Date.now(), { first: "spin", big: "spin" });
      if (!rule) fail(400, "That reward isn't on right now.");
      if (bill.needs !== "spin" || bill.needsRule !== rule.id) return card.prize ? { prize: card.prize, user: me() } : fail(409, `Your order isn't in the range for ${rule.name} right now.`);
      if (card.prize && (card.prize.kind === "percent" || prizeChoices(card.prize).length)) return { prize: card.prize, user: me() }; // one spin
      const slots = prizeSlots(rule);
      if (!slots.length) fail(503, `${rule.name} has nothing in stock to win right now.`);
      const cards = (u.cards ||= {});
      cards[rule.id] = { ...(isChoiceOffer(rule.id) ? { stars: 0, ready: false, startedAt: null, endsAt: null } : card), prize: landOn(rule, slots, Math.floor(Math.random() * slots.length)) };
      save(db);
      return { prize: cards[rule.id].prize, user: me() };
    }
    case "kitchen": {
      // today's orders, newest first (orders no longer move through steps)
      if (headers["x-kitchen-pin"] !== "1234") fail(401, "Wrong PIN.");
      const midnight = new Date().setHours(0, 0, 0, 0);
      return { orders: db.orders.filter((o) => o.placedAt && o.status !== "cancelled" && new Date(o.placedAt) >= midnight).sort((a, b) => new Date(b.placedAt) - new Date(a.placedAt)) };
    }
  }
  fail(404, "Not found.");
}
