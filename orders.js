import { api } from "./api-client.js";
import { loadMenu } from "./menu-loader.js";
import { paintCart, paintProfile, buyButton, smooth } from "./header.js";
import { MENU, CATEGORIES, addOnsFor, findItem, TABLE_NUMBERS, isTable, STARS_NEEDED, STAR_MIN_ORDER, DRINK_MIN_ORDER, GOOGLE_REVIEW_URL, OFFERS, REWARD_TIERS, SPIN_MIN_ORDER, WHEEL_IS_ON, wheelPrizes, PRIZE_PHOTOS, ORDER_NEWS, priceOrder, getCart, saveCart, applyMenu, isOutOfStock, mostYouCanOrder, stockNote, SPECIALS, specialsOn, specialItems, priceNow, WEEKEND_OFFERS, offersOn, isFreeDrink, isFreeDessert } from "./menu-data.js";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const rs = (n) => "₹" + Number(n).toLocaleString("en-IN");
/* a photo uploaded in the admin is a full https link (Supabase Storage); the others are files under public/images */
const photoSrc = (img) => (/^https:\/\//.test(img) ? img : "images/" + img);
const app = $("#app");
const state = { user: null, table: 0, view: "", login: null, draft: null, order: null, orders: [], cart: getCart(), next: "", fromCart: false, cat: "" };
let poll, tick;

/* ================= Talking to the server ================= */
async function call(path, body) {
  try { return await api(path, body); } catch (e) {
    if (e.status === 401 && state.user) { state.user = null; go("login"); }
    throw e;
  }
}
let toastT;
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg; t.classList.add("show");
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), 3200);
}

/* ================= Pieces ================= */
const STEPS = [["login", "Log in"], ["tables", "Table"], ["menu", "Menu"], ["status", "Bill and tracking"]];
function steps() {
  const at = STEPS.findIndex(([v]) => v === state.view);
  return `<ol class="steps" aria-label="Order steps">${STEPS.map(([, l], i) => `<li class="${i < at ? "done" : i === at ? "now" : ""}" ${i === at ? 'aria-current="step"' : ""}><span>${i < at ? '<svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>' : i + 1}</span>${l}</li>`).join("")}</ol>`;
}
const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z"/></svg>';
const COOKIE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 12A8.5 8.5 0 1 1 12 3.5a3 3 0 0 0 3.5 3.5 3 3 0 0 0 5 5z"/><path class="cookie__chips" d="M8.5 9.5h.01M8 14.5h.01M12.5 16h.01M12 11.5h.01M16 15h.01"/></svg>';
const CUP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 9h12v4.5a5.5 5.5 0 0 1-5.5 5.5h-1a5.5 5.5 0 0 1-5.5-5.5z"/><path class="cup__handle" d="M16.5 10.5h1.2a2.6 2.6 0 0 1 0 5.2h-1.6M8 3.5c-.6.8.6 1.6 0 2.6M11.5 3.5c-.6.8.6 1.6 0 2.6"/></svg>';
/* the two kinds of loyalty stars; each order earns one: a beverage star from DRINK_MIN_ORDER, a dessert star from STAR_MIN_ORDER.
   Five of a kind in a month: the next order that size gets one free. */
function starTracks() {
  const u = state.user || {}, big = REWARD_TIERS[0] ? ` From ${rs(REWARD_TIERS[0][0])}, you get money off${WHEEL_IS_ON ? " and a spin" : ""} instead.` : "";
  return [
    { kind: "dessert", icon: COOKIE, have: u.stars || 0, ready: u.rewards || 0, min: STAR_MIN_ORDER, title: "Free dessert", what: "Brownie, cookie or croissant", prize: "gets one free", picks: ["Brownie", "Cookies", "Croissant"], goal: "a free dessert", done: "Your free dessert is ready",
      note: `Add a brownie, cookie or croissant to an order of ${rs(STAR_MIN_ORDER)} or more. It comes off by itself.${big}` },
    { kind: "drink", icon: CUP, have: u.drinkStars || 0, ready: u.drinks || 0, min: DRINK_MIN_ORDER, title: "Free beverage", what: "Any one you like", prize: "gets one free", picks: ["Any beverage"], goal: "a free beverage", done: "Your free beverage is ready",
      note: `Add any beverage to an order of ${rs(DRINK_MIN_ORDER)} or more. It comes off by itself.${big}` },
  ];
}
/* how many of a row's stars are filled: all 5 once they are complete, then from the first again with the next order's star */
const starsShown = (t) => t.have || (t.ready ? STARS_NEEDED : 0);
function starCard() {
  return `<section class="stars"><div class="stars__intro"><h2>Loyalty points</h2><p>Points start fresh each month.</p></div>
    ${starTracks().map((t) => { const left = STARS_NEEDED - t.have; return `<div class="reward reward--${t.kind}${t.ready ? " reward--ready" : ""}">
      <div class="reward__text"><b>${t.ready ? t.done : `${left} more ${left === 1 ? "order" : "orders"} to ${t.goal}`}</b><small>${t.ready ? t.note : `Each order of ${rs(t.min)} or more counts. After ${STARS_NEEDED}, your next order of ${rs(t.min)} or more ${t.prize}.`}</small></div>
      <ul class="reward__picks" aria-label="Pick one">${t.picks.map((p) => `<li>${p}</li>`).join("")}</ul>
      <div class="stars__row" style="--n:${starsShown(t)}" role="img" aria-label="${t.have} of ${STARS_NEEDED} ${t.kind} points this month">${Array.from({ length: STARS_NEEDED }, (_, i) => `<span class="${i < starsShown(t) ? "on" : i === starsShown(t) ? "next" : ""}" style="--i:${i}">${t.icon}</span>`).join("")}</div></div>`; }).join("")}
  </section>`;
}
const nth = (n) => n + (n % 100 > 10 && n % 100 < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"); // 6 -> 6th
/* the menu header's loyalty card: a row of stars for the free dessert and one for the free beverage,
   then what a big 6th order gets instead (five orders, then a gift), then the rules */
function loyaltyCards() {
  const next = nth(STARS_NEEDED + 1), tracks = starTracks();
  const full = (t) => t.ready && !t.have; // all 5 filled, a reward ready. With newer stars on top, the row is about those and the reward gets a short note
  // one circle per star, then the gift; the next one to get glows
  const circles = (filled, icon) => Array.from({ length: STARS_NEEDED + 1 }, (_, i) => `<span class="${i < filled ? "on" : i === filled ? "next" : ""}" style="--i:${i}">${i < STARS_NEEDED ? icon : GIFT}</span>`).join("");
  const done = tracks.some((t) => t.ready) ? STARS_NEEDED : Math.max(...tracks.map((t) => t.have)); // either kind of reward opens the big one, so this follows the kind furthest along
  return `<section class="lp lp--loyal" style="--n:0" aria-labelledby="loyalTitle">
    <div class="lp__head"><span class="lp__icon">${STAR}</span><div><h2 id="loyalTitle">Loyalty points</h2><p>Collect ${STARS_NEEDED} stars of one kind. Your ${next} order gets the reward.</p></div></div>
    <div class="lp__tracks">${tracks.map((t) => `<article class="lp__track${full(t) ? " lp--ready" : ""}">
        <div class="lp__row"><div><h3>${full(t) ? t.done : t.title}</h3>${t.ready && !full(t) ? `<p class="lp__waiting">You have ${t.ready} ${t.title.toLowerCase()}${t.ready > 1 ? "s" : ""} to use</p>` : `<p>${t.what}</p>`}</div><span class="lp__count">${full(t) ? "Ready" : `${t.have} of ${STARS_NEEDED}`}</span></div>
        <div class="lp__stars" role="img" aria-label="${full(t) ? "Reward ready" : `${t.have} of ${STARS_NEEDED} ${t.kind === "drink" ? "beverage" : "dessert"} stars this month`}">${circles(starsShown(t), t.icon)}</div>
        <p class="lp__rule">${full(t) ? `Add it to an order of <b>${rs(t.min)} and above</b>` : `1 star on orders of <b>${rs(t.min)} and above</b>`}</p>
      </article>`).join("")}</div>
    ${REWARD_TIERS.length ? `<div class="lp__big"><div class="lp__six"><h3>Big ${next} order? Get this instead</h3>
      <div class="lp__stars" role="img" aria-label="${done === STARS_NEEDED ? `Ready on your next order` : `${done} of ${STARS_NEEDED} stars, then the ${next} order gets it`}">${circles(done, STAR)}</div></div><ul>${REWARD_TIERS.map(([min, off]) => `<li><b>${off}% off${WHEEL_IS_ON ? " + a spin" : ""}</b><span>on ${rs(min)} and above</span></li>`).join("")}</ul></div>` : ""}
    <p class="lp__note">Each order earns one star. Rewards stay until you use them.</p>
  </section>`;
}
const lines = () => MENU.filter((m) => state.cart[m.id]).flatMap((m) => [m, ...addOnsFor(m).filter((a) => state.cart[a.id])]).map((m) => ({ ...m, price: priceNow(m), qty: state.cart[m.id] }));
/* a dish's price; on special, the menu price struck through and the special price */
const priceTag = (m) => priceNow(m) !== m.price ? `<s>${rs(m.price)}</s> ${rs(priceNow(m))}` : rs(m.price);
/* "11am to 4pm" */
const hour = (h) => `${h % 12 || 12}${h < 12 ? "am" : "pm"}`;
const WEEKEND_HOURS = `${hour(WEEKEND_OFFERS.from)} to ${hour(WEEKEND_OFFERS.to)}`;
/* the right side of the menu header: today's specials (Mondays and Wednesdays, 11am to 4pm only),
   then the offers every order gets: money off big orders and the treat wheel */
const TAG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 12.6V4.5a1 1 0 0 1 1-1h8.1l8 8a1.4 1.4 0 0 1 0 2l-7.1 7.1a1.4 1.4 0 0 1-2 0z"/><circle cx="8.2" cy="8.2" r="1.4"/></svg>';
const GIFT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11h16v9H4zM3 7.5h18V11H3zM12 7.5V20"/><path d="M12 7.5C10.5 4 7 4 7 6s3 1.5 5 1.5c2 0 5 .5 5-1.5s-3.5-2-5 1.5"/></svg>';
function offersPanel() {
  const list = specialItems(), day = new Date().toLocaleDateString("en-IN", { weekday: "long", timeZone: "Asia/Kolkata" });
  const specials = list.length ? `<div class="specials"><div class="specials__head"><span class="specials__tag">${SPECIALS.percent}% off</span><h3>${day} specials</h3><p>Today only, ${hour(SPECIALS.from)} to ${hour(SPECIALS.to)}.</p></div>
    <ul class="specials__list">${list.map((m, i) => `<li class="special" style="--i:${i}"><div class="special__img"><img src="${photoSrc(m.img)}" alt="" decoding="async" /></div><div class="special__txt"><h4>${esc(m.name)}</h4><p><s>${rs(m.price)}</s><b>${rs(priceNow(m))}</b></p></div><div data-spec-step="${m.id}">${stepper(m)}</div></li>`).join("")}</ul></div>` : "";
  const spinOff = Math.max(0, ...OFFERS.filter(([min]) => SPIN_MIN_ORDER >= min).map(([, off]) => off)); // an order with a spin gets its money off too
  const deals = [
    ...OFFERS.map(([min, off]) => [TAG, `${off}% off`, `on orders of ${rs(min)} and above`]),
    ...(WHEEL_IS_ON ? [[GIFT, `A free treat${spinOff ? ` + ${spinOff}% off` : ""}`, `spin the wheel on orders of ${rs(SPIN_MIN_ORDER)} and above`]] : []),
  ];
  return `<aside class="lp lp--offers" style="--n:1" aria-labelledby="offersTitle"><div class="lp__head"><span class="lp__icon">${TAG}</span><div><h2 id="offersTitle">Offers</h2><p>${offersOn() ? "On every order of the minimum amount" : `Not on right now. Today's hours are ${WEEKEND_HOURS}`}</p></div></div>
    ${specials}${deals.length ? `<ul class="deals${offersOn() ? "" : " deals--off"}">${deals.map(([icon, what, when]) => `<li><span class="deals__icon">${icon}</span><span class="deals__txt"><b>${what}</b><small>${when}</small></span></li>`).join("")}</ul><p class="lp__note deals__note"><b>Saturday and Sunday: ${WEEKEND_HOURS} only.</b> Can't be used with a loyalty reward.</p>` : ""}</aside>`;
}
/* the specials and the weekend offers come on at 11am and go at 4pm without a reload */
const hoursNow = () => `${specialsOn()} ${offersOn()}`;
let hoursShown = hoursNow();
setInterval(() => { if (hoursNow() !== hoursShown) { hoursShown = hoursNow(); if (state.view === "menu" || state.view === "cart") render(); } }, 30_000);
function totals() {
  const items = lines();
  return { items, count: items.reduce((s, i) => s + i.qty, 0), ...priceOrder(items, state.user || {}) };
}
/* what the customer gets by spending a little more */
/* The treat wheel's mark is left out while the wheel is switched off (admin > Offers). */
/* with a reward waiting, its money off (and the spin that comes with it) takes the place of the normal offers from there up.
   The normal offers are left out when they are not running, or when this cart will use the reward for a free item */
function offerSteps(t) {
  const tiers = state.user?.rewards > 0 || state.user?.drinks > 0 ? REWARD_TIERS : [];
  const has = (fits) => t.items.some((i) => !i.dish && fits(i));
  const freeItem = (state.user?.rewards > 0 && has(isFreeDessert)) || (state.user?.drinks > 0 && has(isFreeDrink)), normal = offersOn() && !freeItem;
  const steps = (normal ? OFFERS : []).filter(([min]) => !tiers[0] || min < tiers[0][0]).map(([min, off]) => [min, `${off}% off`]);
  if (tiers[0]) return [...steps, ...tiers.map(([min, off]) => [min, `${off}% off`, WHEEL_IS_ON])];
  if (WHEEL_IS_ON && normal) {
    const same = steps.find(([min]) => min === SPIN_MIN_ORDER);
    if (same) same.push(true); else steps.push([SPIN_MIN_ORDER, "Free treat"]);
  }
  return steps.sort((a, b) => a[0] - b[0]);
}
function nextOffer(t) {
  const steps = offerSteps(t), next = steps.find(([min]) => t.subtotal < min);
  if (!next) {
    if (t.spin) return t.starOff ? `You get ${t.percent}% off and a spin of the treat wheel` : "You get a spin of the treat wheel";
    return steps.length ? "You get our best offer" : offersOn() ? "" : `Weekend offers run from ${WEEKEND_HOURS}`;
  }
  const get = next[2] ? `${next[1]} and a spin of the treat wheel` : next[1] === "Free treat" ? "a spin of the treat wheel" : next[1];
  return `Add ${rs(next[0] - t.subtotal)} more for ${get}`;
}
/* fills up as the order grows, with evenly spaced marks, one for each offer */
let filled = 0;
function spendMeter(t) {
  const steps = offerSteps(t);
  if (!steps.length) { filled = 0; return nextOffer(t) ? `<div class="offers"><p class="offer-note">${nextOffer(t)}</p></div>` : ""; }
  const x = (i) => i < 0 ? 0 : (i + .5) / steps.length, at = steps.findIndex(([min]) => t.subtotal < min), from = at > 0 ? steps[at - 1][0] : 0;
  const p = at < 0 ? 1 : x(at - 1) + (x(at) - x(at - 1)) * (t.subtotal - from) / (steps[at][0] - from), was = filled;
  filled = p;
  return `<div class="offers"><p class="offer-note">${nextOffer(t)}</p><div class="meter" style="--was:${was};--p:${p}" role="group" aria-label="Offers"><div class="meter__track"><i></i></div>${steps.map(([min, get], i) => `<div class="meter__mark ${t.subtotal >= min ? "got" : ""}" style="--x:${x(i)}"><b>${get}</b><span>${rs(min)}</span></div>`).join("")}</div></div>`;
}
const stepper = (m) => buyButton(m, state.cart[m.id]);
/* the add-ons for a dish, once it is in the cart */
const extras = (m) => state.cart[m.id] ? addOnsFor(m).map((a) => `<div class="extra"><span>${a.label} <b>+${rs(a.price)}</b></span><div data-step="${a.id}">${stepper(a)}</div></div>`).join("") : "";
const itemRows = (items) => items.map((i) => `<div class="bill__row"><span>${i.qty} × ${esc(i.name)}</span><span>${rs(i.price * i.qty)}</span></div>`).join("");
const billRows = (t) => `
  <div class="bill__row"><span>Subtotal</span><span>${rs(t.subtotal)}</span></div>
  ${t.dessertOff ? `<div class="bill__row bill__row--off"><span>Free dessert (${esc(t.freeDessert.name)})</span><span>−${rs(t.dessertOff)}</span></div>` : ""}
  ${t.drinkOff ? `<div class="bill__row bill__row--off"><span>Free beverage (${esc(t.freeDrink.name)})</span><span>−${rs(t.drinkOff)}</span></div>` : ""}
  ${t.discount ? `<div class="bill__row bill__row--off"><span>${t.starOff ? `Loyalty reward ${t.percent}% off` : `${t.percent}% off`}</span><span>−${rs(t.discount)}</span></div>` : ""}
  <div class="bill__row bill__row--sum"><span>Total</span><span>${rs(t.total)}</span></div>`;

/* the bill for a placed order, laid out like a printed till receipt; add-ons sit under their dish */
let printed = "";
function billSlip(o) {
  const when = new Date(o.placedAt), num = (n) => Number(n).toLocaleString("en-IN");
  const date = when.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }).replace(/ /g, "-");
  const time = when.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  const rows = o.items.map((i) => {
    const extra = String(i.id).includes("~");
    return `<div class="till__row${extra ? " till__row--extra" : ""}"><span>${extra ? "+ " + esc(i.name.replace(/ for .*/, "")) : esc(i.name)}</span><span>${i.qty}</span><span>${num(i.price * i.qty)}</span></div>`;
  }).join("");
  const off = o.usedReward && REWARD_TIERS.some(([, p]) => p === o.percent) ? `Loyalty ${o.percent}% off` : `Offer ${o.percent}% off`;
  const count = o.items.filter((i) => !String(i.id).includes("~")).reduce((s, i) => s + i.qty, 0);
  const print = printed !== o.id; printed = o.id; // it prints out once, not every time the page updates
  return `<section class="slip${print ? " slip--print" : ""}"><div class="slip__paper"><div class="receipt till">
    <i class="till__rule till__rule--double"></i><p class="till__title">TABLE</p><i class="till__rule till__rule--double"></i>
    <p class="till__sub">BILL</p>
    <div class="till__pair"><span>Date: ${date}</span><span>Time: ${time}</span></div>
    <div class="till__pair"><span>Bill No: ${o.number}</span><span>kot: #${o.number}</span></div>
    <p class="till__table">Table No: T${o.table}</p>
    <i class="till__rule"></i>
    <div class="till__row till__row--head"><span>Item</span><span>Qty</span><span>Amt</span></div>
    <i class="till__rule"></i>
    ${rows}
    <div class="till__row till__row--count"><span>Items: ${count}</span><span></span><span></span></div>
    <i class="till__rule"></i>
    <div class="till__row till__row--sum"><span>Subtotal</span><span></span><span>${num(o.subtotal)}</span></div>
    ${o.dessertOff ? `<div class="till__row till__row--sum"><span>Free dessert</span><span></span><span>-${num(o.dessertOff)}</span></div>` : ""}
    ${o.drinkOff ? `<div class="till__row till__row--sum"><span>Free beverage</span><span></span><span>-${num(o.drinkOff)}</span></div>` : ""}
    ${o.discount ? `<div class="till__row till__row--sum"><span>${off}</span><span></span><span>-${num(o.discount)}</span></div>` : ""}
    <i class="till__rule till__rule--double"></i>
    <div class="till__row till__total"><span>TOTAL</span><span></span><span>Rs ${num(o.total)}</span></div>
    <i class="till__rule till__rule--double"></i>  </div></div></section>`;
}
/* what this order did for the customer's stars */
function earnedNote(o) {
  if (o.drinkRewardEarned) return `<p class="won">That's ${STARS_NEEDED} beverage stars. Your next order of ${rs(DRINK_MIN_ORDER)} or more gets any one beverage free.</p>`;
  if (o.rewardEarned) return `<p class="won">That's ${STARS_NEEDED} dessert stars. Your next order of ${rs(STAR_MIN_ORDER)} or more gets a brownie, cookie or croissant free.</p>`;
  return o.starEarned || o.drinkStarEarned ? `<p class="won won--one">${STAR} You earned a ${o.drinkStarEarned ? "beverage" : "dessert"} star with this order.</p>` : "";
}
const NOW = { placed: "Order placed", preparing: "Being prepared", ready: "Ready" };
const trackBar = (o = state.order) => o?.spin && !o.prize ? `<button class="track" data-act="track"><span>Order #${o.number}: <b>you have a spin waiting</b></span><b>Spin now</b></button>` : o && NOW[o.status] ? `<button class="track" data-act="track"><span>Order #${o.number}: <b>${NOW[o.status]}</b></span><b>Track it</b></button>` : "";

/* suggestions on the cart page: one from each kind of food, with real photos */
const PAIRS = ["strawberry-cheesecake", "mediterranean-croissant", "peri-peri-paneer-panini", "cajun-broccoli-crispy", "classic-matcha", "social-crust-ice-latte"];
/* the café tables; the second picture, with the chairs pulled out and coffee served, shows on hover */
const tableArt = (n) => { const kind = (n - 1) % 2 ? "tan" : "green"; return `<span class="room"><img src="images/tables/table-${kind}.webp" alt="" /><img class="room__open" src="images/tables/table-${kind}-open.webp" alt="" /><b>${n}</b></span><span class="table__name">Table ${n}</span>`; };

/* the treat wheel: this week's treats (they change every Monday), one slice each with its name along it */
const at = (r, deg) => { const a = (deg - 90) * Math.PI / 180; return `${(r * Math.cos(a)).toFixed(2)} ${(r * Math.sin(a)).toFixed(2)}`; };
function wheel() {
  const prizes = wheelPrizes(), SLICE = 360 / prizes.length;
  const slices = prizes.map((p, i) => {
    const mid = i * SLICE;
    return `<path class="slice slice--${i}" d="M0 0L${at(90, mid - SLICE / 2)}A90 90 0 0 1 ${at(90, mid + SLICE / 2)}Z" />
      <g transform="rotate(${mid})"><text class="slice-t slice-t--${i}" transform="rotate(-90)" x="84" y="0" text-anchor="end" dominant-baseline="central">${p}</text></g>`;
  }).join("");
  const ticks = Array.from({ length: 56 }, (_, i) => `<path class="tick${i % 8 ? "" : " tick--big"}" transform="rotate(${i * 360 / 56})" d="M0 -95.5V-${i % 8 ? 93 : 91.5}" />`).join("");
  return `<div class="wheel" data-prizes="${esc(JSON.stringify(prizes))}"><svg viewBox="-102 -102 204 204" aria-hidden="true">
    <circle class="wheel__rim" r="100" /><g>${ticks}</g>
    <g id="wheelTurn">${slices}</g>
    <circle class="wheel__hub" r="19" /><image href="images/logo-sm.webp" x="-16" y="-16" width="32" height="32" />
  </svg><i class="wheel__pin"></i></div>`;
}
/* iPhones only allow order alerts for sites added to the Home Screen */
const onIphone = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const installed = () => navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
const alertsHint = () => onIphone() && !installed() ? `<section class="card hint"><h2>Want order alerts on iPhone?</h2>
    <p>iPhone only shows website alerts for sites on your Home Screen. Tap <b>Share</b>, then <b>Add to Home Screen</b>. Open Social Crust from there, log in, and allow notifications.</p></section>` : "";
/* after the bill: a link straight to the café's "write a review" box on Google */
const GOOGLE_G = '<svg class="g" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M22.6 12.2c0-.8-.1-1.5-.2-2.2H12v4.2h5.9a5 5 0 0 1-2.2 3.3v2.7h3.6c2.1-1.9 3.3-4.8 3.3-8z"/><path fill="#34A853" d="M12 23c3 0 5.5-1 7.3-2.7l-3.6-2.8c-1 .7-2.2 1.1-3.7 1.1-2.9 0-5.3-1.9-6.2-4.5H2.1v2.8A11 11 0 0 0 12 23z"/><path fill="#FBBC05" d="M5.8 14.1a6.6 6.6 0 0 1 0-4.2V7.1H2.1a11 11 0 0 0 0 9.8z"/><path fill="#EA4335" d="M12 5.4c1.6 0 3.1.6 4.2 1.7l3.2-3.2A11 11 0 0 0 2.1 7.1l3.7 2.8C6.7 7.3 9.1 5.4 12 5.4z"/></svg>';
const reviewCard = () => `<section class="card review" id="review">
    <div class="review__stars" aria-hidden="true">${STAR.repeat(5)}</div>
    <h2>Enjoyed your visit?</h2><p>Tell others on Google. It takes a minute and means a lot to us.</p>
    <a class="btn btn--cream review__btn" href="${GOOGLE_REVIEW_URL}" target="_blank" rel="noopener" data-act="google">${GOOGLE_G}Write a review on Google</a></section>`;
function spinCard(o) {
  if (!o.spin) return "";
  const photo = PRIZE_PHOTOS[o.prize];
  return `<section class="spin ${o.prize ? "spin--won" : ""}" id="spin">${o.prize
    ? `${photo ? `<img class="spin__prize" src="images/menu/${photo}.jpg" alt="${esc(o.prize)}" />` : ""}<div><h2 tabindex="-1">You won ${esc(o.prize)}</h2><p>It's on us. We'll bring it to table ${o.table}.</p></div>`
    : `<h2>Spin for a free treat</h2><p>Thank you for your order. Every spin wins.</p>${wheel()}<button class="btn btn--orange" data-act="spin">Spin the wheel</button>`}</section>`;
}

/* ================= Screens ================= */
const views = {
  login() {
    const l = state.login;
    return `<div class="scene">
      <i class="scene__hill" aria-hidden="true"></i>
      <section class="lcard">
        <img class="lcard__logo" src="images/logo-sm.webp" alt="" />
        ${l ? `<h1>Enter your code</h1>
          ${l.demoCode ? `<p class="demo"><b>Demo mode:</b> WhatsApp isn't connected yet, so nothing was sent to +91 ${esc(l.phone)}. Your code is <b>${l.demoCode}</b></p>` : `<p class="lcard__lede">Sent on WhatsApp to <b>+91 ${esc(l.phone)}</b></p>`}
          <form id="otpForm" novalidate>
            <label class="sr-only" for="code">6-digit code</label>
            <div class="pill"><input class="code" id="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="••••••" aria-describedby="err" /></div>
            <p class="err" id="err" role="alert"></p>
            <button class="lcard__btn" type="submit">Log in<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button>
          </form>
          <div class="login__links"><button data-act="resend" id="resend">Send a new code</button><button data-act="renumber">Change number</button></div>`
        : `<h1>${state.table ? `Table ${state.table}` : "Log in"}</h1>
          <p class="lcard__lede">${totals().count ? "Your cart is saved. Log in to order." : "Order from your table with WhatsApp."}</p>
          <form id="phoneForm" novalidate>
            <label class="sr-only" for="name">Your name</label>
            <div class="pill"><input id="name" autocomplete="given-name" maxlength="40" placeholder="Your name" value="${esc(state.draft?.name || "")}" /></div>
            <label class="sr-only" for="phone">WhatsApp number</label>
            <div class="pill pill--phone"><span>+91</span><input id="phone" type="tel" inputmode="numeric" autocomplete="tel-national" maxlength="15" placeholder="WhatsApp number" value="${esc(state.draft?.phone || "")}" aria-describedby="err" /></div>
            <div class="terms">
              <label class="terms__ok"><input id="agree" type="checkbox"${state.draft?.agree ? " checked" : ""} /><span>I accept the <a href="terms.html" target="_blank" rel="noopener">Terms &amp; Conditions</a> and <a href="privacy.html" target="_blank" rel="noopener">Privacy Policy</a></span></label>
              <p class="terms__note">We use your name and WhatsApp number only for login codes, your orders, rewards and order alerts.</p>
            </div>
            <p class="err" id="err" role="alert"></p>
            <button class="lcard__btn" type="submit">Continue<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button>
          </form>
          <p class="lcard__note">We'll send a one-time code on WhatsApp.</p>`}
      </section>
    </div>`;
  },

  tables() {
    return `${trackBar()}${starCard()}
      <div class="head"><div><h1>Hi ${esc(state.user.name.split(" ")[0])}, where are you sitting?</h1><p>Select your table to see the menu.</p></div></div>
      <div class="tables">${TABLE_NUMBERS.map((n, i) => `<button class="table" style="--i:${i}" data-table="${n}" aria-label="Select table ${n}">${tableArt(n)}</button>`).join("")}</div>`;
  },

  menu() {
    return `${trackBar()}
      <section class="mhead"><div class="mhead__top"><div><h1>Table ${state.table}</h1><p>Everything is eggless, and our breads are baked in house.</p></div><button class="mhead__change" data-act="tables"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h13l-3.5-3.5M20 16H7l3.5 3.5" /></svg>Change table</button></div><div class="mhead__grid" aria-label="Loyalty points and offers">${loyaltyCards()}${offersPanel()}</div></section>
      <div class="menu">
        <button class="catbtn" id="catbtn" data-act="cats" aria-expanded="false" aria-controls="catnav"><span>Categories</span><b id="catNow"></b><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9.5 6 6 6-6" /></svg></button>
        <div class="catbox" id="catbox"><nav class="catnav" id="catnav" aria-label="Menu categories">${CATEGORIES.map(([id, l, photo]) => `<a href="#cat-${id}" data-jump="cat-${id}"><img src="images/menu/${photo}.jpg" alt="" /><span>${l}</span></a>`).join("")}</nav></div>
        <div class="menu__list">
          <label class="find"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></svg><input id="find" type="search" placeholder="Search the menu" aria-label="Search the menu" autocomplete="off" /></label>
          <p class="find__none" id="findNone" role="status"></p>
          ${CATEGORIES.map(([id, l]) => `<section class="cat" id="cat-${id}"><div class="cat__head"><h2>${l}</h2><span>${MENU.filter((m) => m.cat === id).length} items</span></div><div class="items">${MENU.filter((m) => m.cat === id).map((m) => `
            <article class="item"><div class="item__img"><img src="${photoSrc(m.img)}" alt="" loading="lazy" decoding="async" /></div><div class="item__txt"><h3>${m.name}</h3><p>Eggless${m.desc ? ` · ${m.desc}` : ""}</p>${stockNote(m) ? `<span class="item-stock-note">${stockNote(m)}</span>` : ""}</div><span class="item__price">${priceTag(m)}</span><div data-step="${m.id}">${stepper(m)}</div><div class="extras" data-extras="${m.id}">${extras(m)}</div></article>`).join("")}</div></section>`).join("")}
        </div>
        <aside class="bill"><div class="receipt" id="bill"></div></aside>
      </div>
      <div class="bar" id="bar"></div>`;
  },

  cart() {
    const t = totals();
    if (!t.count) return `<div class="empty void">
      <section class="void__hero">
        <div class="void__txt"><h1>Your tray is empty</h1><p>Fresh coffee and bakes are a tap away.</p>
          <button class="btn btn--dark" data-act="browse">Browse the menu<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button></div>
        <div class="void__art"><img src="images/latte-top.jpg" alt="" /><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M0 0 H55 C 20 25, 30 60, 8 78 S 0 95, 0 100 Z"/></svg></div>
      </section></div>`;
    const tray = t.items.filter((i) => !i.dish), more = PAIRS.map(findItem).filter((m) => m && !state.cart[m.id] && !isOutOfStock(m)).slice(0, 4);
    return `<div class="cart">
      <div class="cart__main">
        <header class="cart__head"><div><h1>Your tray</h1><p>${t.count} ${t.count === 1 ? "item" : "items"}, made fresh when you order</p></div>
          ${state.user && state.table ? `<button class="cart__table" data-act="cartTable" aria-label="Change table, now table ${state.table}"><span>Table</span><b>${state.table}</b><small>Change</small></button>` : ""}</header>
        <div class="tray">${tray.map((i, n) => `<article class="dish" style="--n:${n}">
          <img src="${photoSrc(i.img)}" alt="" />
          <div class="dish__txt"><h3>${esc(i.name)}</h3><span>${rs(i.price)} each</span></div>
          <div class="dish__buy"><div data-step="${i.id}">${stepper(i)}</div><b>${rs(i.price * i.qty)}</b></div>
          <div class="extras">${extras(i)}</div></article>`).join("")}</div>
        ${more.length ? `<section class="cart__more"><h2>Goes well with your order</h2><div class="picks">${more.map((m) => `<article class="pick"><img src="${photoSrc(m.img)}" alt="" loading="lazy" decoding="async" /><div><h3>${esc(m.name)}</h3><b>${priceTag(m)}</b></div><button class="pick__add" data-id="${m.id}" data-qty="1" aria-label="Add ${esc(m.name)}"></button></article>`).join("")}</div></section>` : ""}
      </div>
      <aside class="chit"><div class="chit__paper">
        <div class="chit__top"><img src="images/logo-sm.webp" alt="" /><div><b>Order ticket</b><small>${state.table ? `Table ${state.table}` : "Social Crust"}</small></div></div>
        <div class="chit__items">${itemRows(t.items)}</div>
        <div class="chit__sum">${billRows(t)}</div>
        <p class="earn">${STAR}${earnLine(t)}</p>
        ${spendMeter(t)}
        <button class="btn btn--orange chit__go" data-act="checkout">${!state.user ? "Log in to order" : state.table ? `Place order · ${rs(t.total)}` : "Choose your table"}</button>
        <button class="chit__back" data-act="browse">Add more from the menu</button>
      </div></aside>
    </div>`;
  },

  /* your details and buttons on the left; loyalty points and recent orders on the right */
  profile() {
    const u = state.user, orders = state.orders, SHOWN = 3;
    const dayKey = (ms) => new Date(ms).toDateString();
    const day = (ms) => dayKey(ms) === dayKey(Date.now()) ? "Today" : dayKey(ms) === dayKey(Date.now() - 864e5) ? "Yesterday" : new Date(ms).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
    const clock = (ms) => new Date(ms).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true });
    // orders under their day, newest first
    const pastDays = (list) => [...new Set(list.map((o) => dayKey(o.placedAt)))].map((k) => {
      const of = list.filter((o) => dayKey(o.placedAt) === k);
      return `<h3 class="past-day">${day(of[0].placedAt)}</h3><ul class="past-list">${of.map(orderRow).join("")}</ul>`;
    }).join("");
    const orderRow = (o) => {
      const dishes = o.items.filter((i) => !String(i.id).includes("~")), photo = dishes.map((i) => findItem(i.id)?.img).find(Boolean);
      return `<li class="past${o.status === "cancelled" ? " past--off" : ""}">
        <span class="past__img">${photo ? `<img src="${photoSrc(photo)}" alt="" loading="lazy" decoding="async" />` : CUP}</span>
        <div class="past__txt"><b>${(dishes.length ? dishes : o.items).map((i) => `${i.qty} × ${esc(i.name)}`).join(", ")}</b><small>${clock(o.placedAt)} · Table ${o.table} · #${o.number}</small></div>
        <div class="past__sum"><b>${rs(o.total)}</b>${o.status === "cancelled" ? `<small class="past__tag past__tag--off">Cancelled</small>` : NOW[o.status] ? `<small class="past__tag past__tag--${o.status}">${NOW[o.status]}</small>` : ""}</div></li>`;
    };
    const points = (t) => {
      const full = t.ready && !t.have, left = STARS_NEEDED - t.have;
      return `<article class="pts${t.ready ? " pts--ready" : ""}">
        <div class="pts__top"><span class="pts__icon">${t.icon}</span><div><h3>${t.title}</h3><p>${t.ready && !full ? `<b>You have ${t.ready} to use</b>` : t.what}</p></div><span class="pts__count">${full ? "Ready" : `${t.have} of ${STARS_NEEDED}`}</span></div>
        <div class="pts__bar" role="img" aria-label="${full ? "Reward ready" : `${t.have} of ${STARS_NEEDED} stars this month`}">${Array.from({ length: STARS_NEEDED }, (_, i) => `<i class="${i < starsShown(t) ? "on" : ""}" style="--i:${i}"></i>`).join("")}</div>
        <p class="pts__say">${full ? `<b>You have ${t.ready} to use</b> on ${rs(t.min)} and above` : `<b>${left} more ${left === 1 ? "order" : "orders"}</b> of ${rs(t.min)} and above`}</p>
      </article>`;
    };
    return `<div class="me">
      <header class="me__card">
        <span class="me__avatar" aria-hidden="true">${esc([...u.name][0].toUpperCase())}</span>
        <div class="me__who"><h1>${esc(u.name)}</h1><p>+91 ${esc(u.phone.replace(/(\d{5})(\d{5})/, "$1 $2"))}</p></div>
        <div class="me__btns"><button class="me__order" data-act="browse">Order now<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button>
          <button class="me__out" data-act="logout"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M10 16l-4-4 4-4M6 12h10"/></svg>Log out</button></div>
      </header>
      <div class="me__main">
        <section class="me__box me__box--pts" aria-labelledby="ptsTitle"><div class="me__head me__head--stars"><div><h2 id="ptsTitle">Loyalty points</h2><p>Stars restart each month</p></div></div>
          <div class="pts-grid">${starTracks().map(points).join("")}</div></section>
        <section class="me__box" aria-labelledby="pastTitle"><div class="me__head"><h2 id="pastTitle">Recent orders</h2></div>
          ${orders.length ? `${pastDays(state.allPast ? orders : orders.slice(0, SHOWN))}${orders.length > SHOWN ? `<button class="past-more" data-act="past" aria-expanded="${!!state.allPast}">${state.allPast ? "Show fewer" : `Show ${orders.length - SHOWN} more`}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9.5 6 6 6-6" /></svg></button>` : ""}`
            : '<p class="me__empty">No orders yet. Your first one will show up here.</p>'}</section>
      </div>
      <div class="me__end">${state.sure ? `<section class="bye" role="alertdialog" aria-labelledby="byeTitle" aria-describedby="byeText">
        <h2 id="byeTitle">Delete your account?</h2>
        <p id="byeText">Your stars and rewards will be gone for good, and you'll be logged out. Past orders stay in the café's records without your name or number. You can delete it once all your orders are served and paid.</p>
        <div class="bye__btns"><button class="btn btn--cream btn--sm" data-act="keep">Keep my account</button><button class="btn btn--sm bye__yes" data-act="erase">Delete account</button></div>
      </section>` : `<button class="me__delete" data-act="sure"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/></svg>Delete account</button>`}</div></div>`;
  },

  status() {
    const o = state.order;
    // the café cancelled it (an emergency): nothing to pay, and any reward used on it is back
    if (o.status === "cancelled") return `<div class="narrow"><div><h1>This order was cancelled</h1>
      <p class="lede">The café cancelled order #${o.number}, so you won't be charged for it. Any reward you used on it is back in your account. Please ask our staff if you have a question.</p></div>
      <div class="actions"><button class="btn btn--green" data-act="again">Order something else</button></div></div>`;
    const flow = [["placed", "Order placed", "We've got it. Our baristas start in a moment."], ["preparing", "Being prepared", "Made fresh for you, about 10 mins to go."], ["ready", "Ready", `On its way to table ${o.table}.`]];
    const at = o.status === "served" ? 3 : flow.findIndex(([s]) => s === o.status);
    const title = ["Thank you, your order is placed", "We're making it now", "Your order is ready", "Enjoy your order"][at];
    return `<div class="narrow"><div><h1>${title}</h1><p class="lede">Here's your bill.</p></div>
      ${earnedNote(o)}
      ${billSlip(o)}
      ${spinCard(o)}
      <section class="card"><h2>Track your order</h2><ol class="track-list">${flow.map(([, l, d], i) => `<li class="${i < at ? "done" : i === at ? "now" : ""}"><i></i><div><b>${l}</b><small>${i <= at ? d : ""}</small></div></li>`).join("")}</ol></section>
      ${at === 3 ? "" : alertsHint()}
      ${reviewCard()}
      <div class="actions"><button class="btn btn--green" data-act="again">Order something else</button></div></div>`;
  },
};

function render() {
  app.innerHTML = (["login", "cart", "profile"].includes(state.view) ? "" : steps()) + views[state.view]();
  paintCart(state.cart); paintProfile(state.user);
  if (state.view === "login") $("#code")?.focus();
  if (state.view === "login" && state.login) countdown();
  spy?.disconnect(); boxSpy?.disconnect();
  if (state.view === "menu") { renderBill(); watchCategories(); }
}
/* marks the category being looked at */
let spy, boxSpy;
function watchCategories() {
  const nav = $("#catnav"), phone = matchMedia("(max-width: 600px)").matches;
  // how much of the screen top is taken by the header and the category list
  const taken = phone ? 124 : 68 + nav.offsetHeight;
  app.style.setProperty("--taken", taken + "px");
  spy = new IntersectionObserver((seen) => {
    const first = $(".cat:not([hidden])"); // above the first category, the first one counts
    const now = seen.filter((e) => e.isIntersecting).pop() || (first?.getBoundingClientRect().top > taken + 60 && { target: first });
    if (!now) return;
    $$("a", nav).forEach((a) => {
      const on = a.dataset.jump === now.target.id;
      a.classList.toggle("active", on);
      if (on) { a.setAttribute("aria-current", "true"); $("#catNow").textContent = a.textContent; } else a.removeAttribute("aria-current");
    });
  }, { rootMargin: `-${taken + 60}px 0px -${Math.max(0, innerHeight - taken - 130)}px 0px` });
  $$(".cat").forEach((c) => spy.observe(c));
  boxSpy = new IntersectionObserver(([e]) => { if (!$("#catnav").classList.contains("open")) $("#catbtn").classList.toggle("show", !e.isIntersecting && e.boundingClientRect.top < 60); }, { rootMargin: "-60px 0px 0px 0px" });
  boxSpy.observe($("#catbox"));
}
function showCats(open) {
  const box = $("#catbox");
  box.style.minHeight = open ? box.offsetHeight + "px" : ""; // the page must not jump while the list is out of its place
  $("#catnav").classList.toggle("open", open);
  $("#catbtn").setAttribute("aria-expanded", open);
}
addEventListener("resize", () => { if (state.view === "menu") { spy.disconnect(); boxSpy.disconnect(); watchCategories(); } });
function findItems(text) {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  let found = 0;
  $$(".cat").forEach((cat) => {
    const label = $("h2", cat).textContent;
    let any = 0;
    $$(".item", cat).forEach((item) => {
      const hit = words.every((word) => (label + " " + $("h3", item).textContent).toLowerCase().includes(word));
      item.hidden = !hit;
      any += hit;
    });
    cat.hidden = !any;
    found += any;
  });
  $("#findNone").textContent = found ? "" : `We don't have "${text.trim()}". Try another word.`;
}
document.addEventListener("input", (e) => { if (e.target.id === "find") findItems(e.target.value); });
function go(view, push = true) {
  if (!["login", "cart"].includes(view) && !state.user) { state.next = ["profile", "tables", "status"].includes(view) ? view : ""; view = "login"; }
  if (view === "login" && state.user) view = "tables";
  if (view === "menu" && !state.table) view = "tables";
  if (!views[view]) view = "tables";
  if (view === "status" && !state.order) view = "tables";
  if (!["tables", "login"].includes(view)) state.fromCart = false;
  state.view = view; state.spinning = false; state.sure = false; state.allPast = false;
  if (state.table) remember(state.table);
  clearInterval(poll); clearInterval(tick);
  if (push) history.pushState({ view }, "", location.pathname + (state.table && view !== "tables" ? `?table=${state.table}` : "") + (HASH[view] ? "#" + HASH[view] : ""));
  render();
  smooth.scrollTo(0, { immediate: true, force: true }); // a new page starts at the top, with no glide left over
  if (view !== "login") app.focus({ preventScroll: true });
  if (view === "menu" && state.cat) { const cat = document.getElementById("cat-" + state.cat); if (cat) smooth.scrollTo(cat, { immediate: true, force: true }); state.cat = ""; }
  if (view === "status" || NOW[state.order?.status]) poll = setInterval(refresh, 6000); // keeps watching an open order from any page, so a customer who leaves can be told
}

/* ================= Basket ================= */
/* the stars this order earns, and a nudge when a free treat is waiting but can't come off yet */
function earnLine(t) {
  const earn = t.subtotal >= DRINK_MIN_ORDER ? "You'll earn a beverage star" : t.subtotal >= STAR_MIN_ORDER ? "You'll earn a dessert star" : `${rs(STAR_MIN_ORDER - t.subtotal)} more for a dessert star`;
  const u = state.user || {}, waiting = t.starOff ? "" : [
    u.rewards > 0 && !t.freeDessert && (t.subtotal < STAR_MIN_ORDER ? `Your free dessert comes off orders of ${rs(STAR_MIN_ORDER)} or more` : "Add a brownie, cookie or croissant: one comes off free"),
    u.drinks > 0 && !t.freeDrink && (t.subtotal < DRINK_MIN_ORDER ? `Your free beverage comes off orders of ${rs(DRINK_MIN_ORDER)} or more` : "Add any beverage: one comes off free"),
  ].filter(Boolean).join(". ");
  return [earn, waiting].filter(Boolean).join(". ");
}
function renderBill() {
  const t = totals();
  $("#bill").innerHTML = `<h2>Your order</h2>${t.count
    ? `${itemRows(t.items)}<hr />${billRows(t)}
       <p class="earn">${STAR}${earnLine(t)}</p>
       <button class="btn btn--orange" data-act="place">Place order</button>
       ${spendMeter(t)}`
    : `<p>Nothing here yet. Add something you like.</p>${spendMeter(t)}`}`;
  const bar = $("#bar");
  bar.classList.toggle("show", t.count > 0);
  bar.innerHTML = t.count ? `<span><b>${rs(t.total)}</b><small>${nextOffer(t)}</small></span><button class="btn btn--orange" data-act="cart">View order</button>` : "";
}
function changeQty(id, by) {
  const item = findItem(id), forDishes = item.dish ? state.cart[item.dish] || 0 : 20, most = Math.min(forDishes, mostYouCanOrder(item));
  const q = Math.min(Math.max((state.cart[id] || 0) + by, 0), most);
  if (by > 0 && (state.cart[id] || 0) >= most) {
    if (most < forDishes) toast(most ? `Only ${most} ${item.name} left.` : `${item.name} is out of stock.`); // stock (menu-data.js)
    else if (item.dish) toast(`That's one for each ${findItem(item.dish).name}. Add another to have more.`);
  }
  if (q) state.cart[id] = q; else delete state.cart[id];
  addOnsFor(item).forEach((a) => { if (state.cart[a.id] > q) { if (q) state.cart[a.id] = q; else delete state.cart[a.id]; } });
  saveCart(state.cart); orderKey = "";
  if (state.view === "cart") {
    render();
    ($(`[data-step="${id}"] [data-qty="${by}"]`) || app).focus({ preventScroll: true });
    return;
  }
  paintCart(state.cart);
  document.querySelectorAll(`[data-spec-step="${id}"]`).forEach((b) => { b.innerHTML = stepper(item); });
  const box = $(`[data-step="${id}"]`);
  box.innerHTML = stepper(item);
  if (!item.dish) $(`[data-extras="${id}"]`).innerHTML = extras(item);
  (box.querySelector(`[data-qty="${by}"]`) || box.querySelector("button")).focus({ preventScroll: true });
  renderBill();
}

/* ================= Log in ================= */
function showError(msg) { const e = $("#err"); if (e) e.textContent = msg; else if (msg) toast(msg); }
async function busy(btn, job) {
  if (btn.disabled) return;
  btn.disabled = true;
  showError("");
  try { await job(); } catch (e) { showError(e.message); } finally { btn.disabled = false; }
}
async function askCode(draft) {
  const r = await call("otp", draft);
  state.login = { phone: draft.phone.replace(/\D/g, "").slice(-10), demoCode: r.demoCode, at: Date.now() };
  render();
}
function countdown() {
  clearInterval(tick);
  const step = () => {
    const b = $("#resend"), left = 30 - Math.floor((Date.now() - state.login?.at) / 1000);
    if (!b || !(left > 0)) { if (b) { b.disabled = false; b.textContent = "Send a new code"; } clearInterval(tick); return; }
    b.disabled = true; b.textContent = `Send a new code in ${left}s`;
  };
  step(); tick = setInterval(step, 1000);
}
document.addEventListener("submit", (e) => {
  e.preventDefault();
  const btn = e.target.querySelector("[type=submit]");
  if (e.target.id === "phoneForm") {
    state.draft = { name: $("#name").value.trim(), phone: $("#phone").value.trim(), agree: $("#agree").checked };
    if (!state.draft.agree) { $("#err").textContent = "Please accept the Terms & Conditions to continue."; $("#agree").focus(); return; }
    busy(btn, () => askCode(state.draft));
  }
  if (e.target.id === "otpForm") busy(btn, async () => {
    state.user = (await call("verify", { phone: state.login.phone, code: $("#code").value.trim() })).user;
    state.login = null;
    await loadOrders();
    listenForPush();
    const next = state.next; state.next = "";
    go(next || (state.table ? "menu" : "tables"));
  });
});

/* ================= Placing the order and following it ================= */
let orderKey = ""; // stays the same if a tap has to be sent again, so it can't become two orders
/* a chime and a system notification when the order moves on while the customer is away from the page */
let sound;
function readyAlerts() { // runs inside the "Place order" tap, which browsers require for sound and for asking
  try { sound ||= new (window.AudioContext || window.webkitAudioContext)(); sound.resume(); } catch {}
  try {
    if (!("Notification" in window)) return;
    const asked = Notification.permission === "default" ? Notification.requestPermission() : Promise.resolve(Notification.permission);
    asked.then((p) => { if (p !== "granted") return; if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {}); listenForPush(); }).catch(() => {});
  } catch {}
}
/* web push: the server can reach this browser even after the site is closed */
async function pushSub() {
  try { return "serviceWorker" in navigator ? await (await navigator.serviceWorker.getRegistration("/"))?.pushManager.getSubscription() : null; } catch { return null; }
}
let pushing; // one subscription at a time, even when log in and page load both ask
function listenForPush() { return (pushing ||= subscribe().finally(() => { pushing = null; })); }
async function subscribe() {
  try {
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || Notification.permission !== "granted") return;
    const { pushKey } = await call("config");
    if (!pushKey) return; // the in-browser demo has no server to push from
    const reg = await navigator.serviceWorker.register("/sw.js");
    await navigator.serviceWorker.ready;
    const key = Uint8Array.from(atob(pushKey.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
    // the browser's push service can be slow to answer: give up after a while and try again on the next check
    const join = () => Promise.race([reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }), new Promise((_, no) => setTimeout(() => no(new Error("slow")), 15000))]);
    let sub = await reg.pushManager.getSubscription();
    if (sub && new Uint8Array(sub.options.applicationServerKey || []).join() !== key.join()) { await sub.unsubscribe(); sub = null; } // made with an old key
    sub ||= await join();
    await call("push", sub.toJSON());
    state.push = true;
  } catch {}
}
async function stopPush() { // on log out: this browser stops hearing about the orders
  const sub = await pushSub();
  state.push = false;
  try { await sub?.unsubscribe(); } catch {}
  return sub?.endpoint;
}
function chime() { // a bright two-note bell, "ding-dong"
  if (!sound) return;
  const t = sound.currentTime;
  [[1318.5, 0], [1046.5, .22]].forEach(([hz, at]) => {
    [[1, "triangle", .2], [2.76, "sine", .05], [5.4, "sine", .02]].forEach(([k, type, peak]) => { // a bell's overtones
      const tone = sound.createOscillator(), vol = sound.createGain();
      tone.type = type; tone.frequency.value = hz * k;
      vol.gain.setValueAtTime(0, t + at);
      vol.gain.linearRampToValueAtTime(peak, t + at + .008);
      vol.gain.exponentialRampToValueAtTime(.0005, t + at + (k === 1 ? 1.1 : .5));
      tone.connect(vol).connect(sound.destination);
      tone.start(t + at); tone.stop(t + at + 1.15);
    });
  });
}
/* a system notification (and chime) the moment the customer leaves the site with an order on its way */
const OPEN_FOR = 20 * 60 * 1000; // an order counts as on its way for 20 minutes after it's placed
async function notify(title, body, tag, step, image) {
  const opts = { body, image, icon: "/images/logo-192.png", badge: "/images/logo-192.png", tag, renotify: true, vibrate: [90, 50, 90, 50, 200], data: { url: "/orders.html#order", step } };
  try { // phones only allow notifications through the service worker
    const reg = "serviceWorker" in navigator && (await navigator.serviceWorker.getRegistration("/"));
    if (reg) return await reg.showNotification(title, opts);
  } catch {}
  try { const n = new Notification(title, opts); n.onclick = () => { window.focus(); n.close(); }; } catch {}
}
function tellAway() { // once per step of each open order, while the customer is away from the page
  const o = state.order;
  if (!document.hidden || !o || !ORDER_NEWS[o.status] || Date.now() - new Date(o.placedAt) > OPEN_FOR) return;
  const key = "told-" + o.id;
  if (localStorage.getItem(key) === o.status) return;
  localStorage.setItem(key, o.status);
  chime();
  if (o.status !== "placed" && state.push) return; // with push on, the server sends this one, photo and all
  if (window.Notification?.permission !== "granted") return;
  const [title, body] = ORDER_NEWS[o.status](o), step = o.status === "cancelled" ? 9 : ["placed", "preparing", "ready"].indexOf(o.status);
  notify(title, body, "order-" + o.id, step, photoFor(o));
}
const photoFor = (o) => { const m = o.items.map((i) => findItem(i.id)).find((m) => m && !m.dish); return m ? (/^https:\/\//.test(m.img) ? m.img : "/images/" + m.img) : undefined; };
document.addEventListener("visibilitychange", tellAway);
addEventListener("pagehide", tellAway);
async function place() {
  readyAlerts();
  orderKey ||= crypto.getRandomValues(new Uint32Array(4)).join("-");
  let done;
  try { done = await call("orders", { table: state.table, items: lines().map(({ id, qty }) => ({ id, qty })), key: orderKey }); }
  catch (e) {
    if (e.status === 409) { // not enough stock (someone ordered it first): show the stock as it is now, then the message
      orderKey = "";
      await api("menu").then((answer) => applyMenu(answer.menu)).catch(() => {});
      state.cart = getCart(); saveCart(state.cart); render();
    }
    throw e;
  }
  orderKey = "";
  state.order = done.order; state.user = done.user;
  state.cart = {}; saveCart(state.cart);
  go("status");
}
async function loadOrders() {
  const r = await call("orders");
  state.user = r.user; state.orders = r.orders;
  const id = state.order?.id;
  state.order = r.orders.find((o) => o.id === id) || r.orders.find((o) => ["placed", "preparing", "ready"].includes(o.status) || (o.spin && !o.prize)) || null;
}
async function refresh() {
  if (state.spinning) return;
  if (!state.push && window.Notification?.permission === "granted") listenForPush(); // keeps trying until this browser can take pushes
  const before = state.order?.status;
  try { await loadOrders(); } catch { return; }
  if (state.spinning || !state.order || state.order.status === before) return;
  tellAway();
  if (state.view === "status") render();
  if (state.view === "menu") {
    const bar = $(".track");
    if (bar) bar.outerHTML = trackBar();
    toast(`Order #${state.order.number}: ${(NOW[state.order.status] || "Served").toLowerCase()}`);
  }
}

/* ================= The treat wheel ================= */
async function spin() {
  const { id } = state.order;
  state.spinning = true;
  let won;
  try { won = (await call("spin", { orderId: id })).order; } catch (e) { state.spinning = false; return toast(e.message); }
  const shown = JSON.parse($(".wheel")?.dataset.prizes || "[]"), SLICE = 360 / (shown.length || 1); // the treats on the wheel on screen
  const turn = $("#wheelTurn"), i = shown.indexOf(won.prize), calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (turn && i >= 0 && !calm) {
    $(".wheel").classList.add("turning");
    const end = 360 * 6 - i * SLICE + (Math.random() - .5) * SLICE * .6;
    await turn.animate([{ transform: "rotate(0deg)" }, { transform: `rotate(${end}deg)` }], { duration: 5600, easing: "cubic-bezier(.12, .75, .1, 1)", fill: "forwards" }).finished;
    $(".wheel")?.classList.remove("turning");
    await new Promise((r) => setTimeout(r, 900));
  }
  if (state.order?.id === id) state.order = won;
  if (!turn?.isConnected) return;
  state.spinning = false;
  $("#spin").outerHTML = spinCard(won);
  $("#spin h2").focus({ preventScroll: true });
  if (!calm) confetti($("#spin"));
}
function confetti(box) {
  for (let i = 0; i < 36; i++) {
    const c = document.createElement("i");
    c.className = "confetti"; c.style.background = ["#e2763a", "#3e5a44", "#b4c6b0", "#f2b48a"][i % 4];
    box.append(c);
    const x = (Math.random() - .5) * 520, y = -60 - Math.random() * 160;
    c.animate([{ transform: "translate(0, 0)", opacity: 1 }, { transform: `translate(${x * .7}px, ${y}px) rotate(${x}deg)`, opacity: 1, offset: .4 }, { transform: `translate(${x}px, ${220 + y}px) rotate(${x * 3}deg)`, opacity: 0 }],
      { duration: 1500 + Math.random() * 900, easing: "cubic-bezier(.2,.7,.4,1)" }).onfinish = () => c.remove();
  }
}

function openTable(n) { state.table = n; go(state.fromCart ? "cart" : "menu"); }

/* ================= Clicks ================= */
const actions = {
  resend: (b) => busy(b, () => askCode(state.draft)).then(() => state.login && countdown()),
  renumber: () => { state.login = null; render(); },
  tables: () => { state.table = 0; go("tables"); },
  menu: () => go("menu"),
  cats: (b) => showCats(b.getAttribute("aria-expanded") !== "true"),
  cart: () => go("cart"),
  profile: async () => { if (state.user) await loadOrders().catch(() => {}); go("profile"); },
  browse: () => go("menu"),
  cartTable: () => { state.table = 0; go("tables"); state.fromCart = true; },
  checkout: (b) => {
    if (!state.user) { go("login"); state.next = "cart"; }
    else if (!state.table) { go("tables"); state.fromCart = true; }
    else busy(b, place);
  },
  place: (b) => busy(b, place),
  track: () => go("status"),
  spin: (b) => busy(b, spin),
  google: () => window.open(GOOGLE_REVIEW_URL, "_blank", "noopener"),
  again: () => { state.table ||= state.order.table; go("menu"); },
  reorder: () => {
    const o = state.orders[0];
    o.items.forEach((i) => { if (findItem(i.id)) state.cart[i.id] = Math.min((state.cart[i.id] || 0) + i.qty, 20); });
    saveCart(state.cart); orderKey = "";
    go("cart"); toast("Added your last order to the cart");
  },
  past: () => {
    state.allPast = !state.allPast; render();
    $(".me").classList.add("me--still"); // the loyalty bars do not fill up again
    $(".past-more").focus({ preventScroll: true });
    if (!state.allPast) $("#pastTitle").scrollIntoView({ block: "center" }); // the list got shorter: back to its top
  },
  sure: () => { state.sure = true; render(); $(".bye .btn")?.focus(); },
  keep: () => { state.sure = false; render(); $(".me__delete")?.focus(); },
  erase: async (b) => {
    b.disabled = true;
    try { await call("account-delete", {}); await stopPush(); } catch (e) { b.disabled = false; return toast(e.message); }
    Object.assign(state, { user: null, order: null, orders: [], login: null, draft: null, next: "", table: 0, sure: false });
    try { sessionStorage.removeItem("kaapi-table"); } catch {}
    go("login"); toast("Your account has been deleted");
  },
  logout: async () => {
    try { await call("logout", { endpoint: await pushSub().then((s) => s?.endpoint) }); await stopPush(); } catch (e) { return toast(e.message); }
    Object.assign(state, { user: null, order: null, orders: [], login: null, draft: null, next: "", table: 0 });
    try { sessionStorage.removeItem("kaapi-table"); } catch {}
    go("login");
  },
};
document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-act],[data-qty],[data-table],[data-jump]");
  if (t?.dataset.qty) changeQty(t.dataset.id, Number(t.dataset.qty));
  else if (t?.dataset.table) {
    $$(".table").forEach((b) => b.classList.toggle("picked", b === t));
    setTimeout(() => { if (state.view === "tables" && t.isConnected) openTable(Number(t.dataset.table)); }, matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 420);
  } else if (t?.dataset.jump) { e.preventDefault(); showCats(false); const f = $("#find"); if (f.value) { f.value = ""; findItems(""); } smooth.scrollTo(document.getElementById(t.dataset.jump), { duration: 0.9 }); }
  else if (t) {
    if (t.tagName === "A") { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); }
    actions[t.dataset.act]?.(t);
  }
  const nav = $("#nav"), burger = $("#burger");
  const open = e.target.closest("#burger") ? !nav.classList.contains("open") : nav.classList.contains("open") && Boolean(e.target.closest("#nav"));
  nav.classList.toggle("open", open);
  burger.setAttribute("aria-expanded", open);
});
addEventListener("popstate", (e) => { readTable(); go(e.state?.view || fromHash() || (state.table ? "menu" : "tables"), false); });
addEventListener("pageshow", (e) => { if (e.persisted) { state.cart = getCart(); if (state.view) render(); } });

/* ================= Start ================= */
function readTable() {
  const n = Number(new URLSearchParams(location.search).get("table"));
  state.table = isTable(n) ? n : remembered(); // a removed table's old link falls back to choosing a table
}
/* the table picked earlier in this tab, so the cart still knows it after a visit to the home page */
function remember(n) { try { sessionStorage.setItem("kaapi-table", n); } catch {} }
function remembered() { try { const n = Number(sessionStorage.getItem("kaapi-table")); return isTable(n) ? n : 0; } catch { return 0; } }
const HASH = { cart: "cart", profile: "profile", tables: "tables", status: "order" };
const fromHash = () => ["cart", "profile", "tables", "status"].find((v) => location.hash === "#" + HASH[v]);
let retrying;
async function start() {
  await loadMenu();        // the menu, prices and table count from Supabase
  state.cart = getCart();  // drops anything that is no longer on the menu
  readTable();
  state.cat = new URLSearchParams(location.search).get("cat") || "";
  try {
    const me = await call("me");
    state.user = me.user;
    if (me.user) { await loadOrders(); listenForPush(); }
  } catch {
    // the café's server is out of reach for now: wait calmly and open by itself as soon as it answers
    clearTimeout(retrying);
    if (!$(".hold")) app.innerHTML = `<div class="hold" role="status"><span class="hold__cup" aria-hidden="true">${CUP}</span><h1>Getting things ready</h1><p>This opens by itself in a moment.</p><button class="hold__now" id="retry">Try now</button></div>`;
    $("#retry").onclick = () => { clearTimeout(retrying); start(); };
    retrying = setTimeout(start, 4000);
    return;
  }
  go(fromHash() || (!state.user ? "login" : state.table ? "menu" : "tables"), false);
  history.replaceState({ view: state.view }, "");
}
start();
if (window.Notification?.permission === "granted" && "serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {}); // ready to notify from the first visit after allowing
