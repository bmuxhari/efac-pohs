/* The café's menu and rules, used by the home page, the Orders page and the server.
   The real menu now lives in Supabase: the server loads it (server/supabase-menu.js) and the pages fetch it
   (menu-loader.js); applyMenu() at the bottom swaps it in. The list below is the starting menu: it fills
   Supabase the first time (npm run supabase:seed-menu) and is what the demo shows when there is no server.
   Each item is [name, price in rupees, optional note]. Its photo is public/images/menu/<name-in-lowercase-with-dashes>.jpg */
/* The address of a menu photo: "menu/latte.jpg" from public/images, or a full link for one uploaded in the admin.
   PHOTO_VERSION goes up by one when photo files are replaced under the same names (also in index.html's bakery photos),
   so browsers that kept the old pictures fetch the new ones. */
export const PHOTO_VERSION = 2;
export const photoSrc = (img) => (/^https:\/\//.test(img) ? img : `images/${img}?v=${PHOTO_VERSION}`);
const list = (cat, rows) => rows.map(([name, price, desc = ""]) => {
  const id = name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return { id, cat, name, desc, price, img: `menu/${id}.jpg` };
});
const CHEF = "Chef special", SLOW = "20 min";
/* [id, name, the item whose photo stands for it on the home page] */
export let CATEGORIES = [
  ["hot-coffee", "Hot coffee", "latte"],
  ["iced-coffee", "Iced coffee", "social-crust-ice-latte"],
  ["frappes", "Frappes", "classic-frappe"],
  ["matcha", "Matcha", "strawberry-matcha"],
  ["shakes", "Shakes", "strawberry-milk-shake"],
  ["mocktails", "Mocktails", "strawberry-and-watermelon-gatorade"],
  ["tea", "Tea and hot drinks", "lemon-iced-tea"],
  ["breakfast", "Breakfast", "mediterranean-croissant"],
  ["soups-salads", "Soups and salads", "spinach-walnut-salad"],
  ["appetizers", "Appetizers", "cajun-broccoli-crispy"],
  ["sandwiches", "Sandwiches and toasts", "peri-peri-paneer-panini"],
  ["burgers", "Burgers", "pull-me-up-veg-burger"],
  ["pide", "Pide", "exotic-vegetable-pide"],
  ["pasta", "Pasta", "pesto-pasta"],
  ["mains", "Rice bowls and mains", "creamy-butter-garlic-mushroom-rice-bowl"],
  ["desserts", "Desserts", "strawberry-cheesecake"],
  ["breads", "Breads to take away", "sourdough-bread"],
  ["add-ons", "Add-ons", "whipped-cream-for-drinks"],
];
export let MENU = [
  ...list("hot-coffee", [
    ["Espresso", 140],
    ["Americano", 190],
    ["Cappuccino", 190],
    ["Latte", 200],
    ["Irish Coffee", 210],
    ["Spanish Latte", 220, CHEF],
    ["Vanilla Latte", 220],
    ["Hot Mocha", 230],
    ["Coconut Jaggery Latte", 225, CHEF],
    ["Caramel Cinnamon Latte", 195, CHEF],
    ["Chococcino", 245],
    ["Pour-Over Coffee", 220],
  ]),
  ...list("iced-coffee", [
    ["Iced Americano", 190],
    ["Ice Cappuccino", 215],
    ["Ice Latte", 200],
    ["Iced Mocha", 220],
    ["Spanish Ice Latte", 230, CHEF],
    ["Social Crust Ice Latte", 260, CHEF],
    ["Vanilla Ice Latte", 225],
    ["Coconut Jaggery Ice Latte", 240, CHEF],
    ["Vietnamese Coffee", 225],
    ["Cold Coffee Milk Shake", 240],
    ["Pistachio Affogato", 245, CHEF],
    ["Hazelnut Affogato", 245, CHEF],
    ["Chocolate Affogato", 245, CHEF],
  ]),
  ...list("frappes", [
    ["Classic Frappe", 230],
    ["Hazelnut Frappe", 255],
    ["Vanilla Frappe", 255],
    ["Coffee Gola", 260, CHEF],
    ["Brownie Frappe", 260],
    ["Belgian Choco Frappe", 270],
  ]),
  ...list("matcha", [
    ["Classic Matcha", 245],
    ["Matcha Mango", 265],
    ["Strawberry Matcha", 265],
    ["Vanilla Matcha", 265],
  ]),
  ...list("shakes", [
    ["Crunchy Biscoff", 255, CHEF],
    ["Caramel Butterscotch", 255],
    ["Death by Chocolate Brownie", 255, CHEF],
    ["Oreo Cookie Blast", 255],
    ["Vanilla Milk Shake", 230],
    ["Strawberry Milk Shake", 240],
  ]),
  ...list("mocktails", [
    ["Guava Zing", 225, CHEF],
    ["Passion Fruit Mojito", 225],
    ["Spicy Watermelon Chiller", 225, CHEF],
    ["Strawberry and Watermelon Gatorade", 225, CHEF],
    ["Fresh Lime Soda", 160],
    ["Green Apple Mojito", 200],
    ["Watermelon Mojito", 200],
    ["Virgin Mint Mojito", 200],
    ["Orange Fruit Punch", 225],
    ["Peach Lemonade", 200],
    ["Strawberry Blush", 200],
    ["Kiwi Lemonade", 200],
  ]),
  ...list("tea", [
    ["Turmeric Ginger Herbal Tea", 120],
    ["Green Tea", 110],
    ["Ginger Honey Lemon Tea", 125, CHEF],
    ["Lemon Iced Tea", 225],
    ["Peach Iced Tea", 225],
    ["Hibiscus Iced Tea", 225],
    ["Belgian Hot Chocolate", 245, CHEF],
    ["Golden Milk", 200],
  ]),
  ...list("breakfast", [
    ["Mediterranean Croissant", 190],
    ["Greek Caress Croissant", 210],
    ["Eggless Omelette", 150],
    ["Bread Sandwich Omelette", 175],
    ["Hash Brown", 180],
    ["Pancake", 190],
    ["Waffle", 180],
    ["Breakfast Churros", 220],
    ["Dragon Smoothie Bowl", 180],
    ["Tropical Sunshine Bowl", 170],
  ]),
  ...list("soups-salads", [
    ["Mushroom Cappuccino", 195, CHEF],
    ["Tomato Basil Soup", 185],
    ["Curried Broccoli Soup", 185],
    ["Italian Garlic Soup with Croutons", 175, CHEF],
    ["Spinach Walnut Salad", 245],
    ["Greek Salad", 245],
    ["Broccoli and Exotic Veggie Toss", 255, CHEF],
  ]),
  ...list("appetizers", [
    ["Onion Rings", 215],
    ["Classic French Fries", 205],
    ["Peri Peri French Fries", 215],
    ["Cheesy French Fries", 235],
    ["Cheesy Garlic Bread", 245],
    ["Roasted Mushroom Cheese Garlic Bread", 245, CHEF],
    ["Stuffed Mushroom Cheese", 245, CHEF],
    ["Cajun Potato", 275],
    ["Cajun Broccoli Crispy", 245, CHEF],
    ["Jalapeno Cheese Balls", 245],
    ["Corn Ribs with Sriracha Sauce", 255],
    ["Loaded Nachos with Tomato Salsa and Sour Cream", 265],
  ]),
  ...list("sandwiches", [
    ["Vegetable Panini", 235],
    ["Mexican Fajita Vegetable Panini", 275, CHEF],
    ["Peri Peri Paneer Panini", 265],
    ["Beetroot Hummus Spicy Vegetable Toast", 225, CHEF],
    ["Spinach Corn Mushroom Toast", 245],
    ["Gochujang Sando", 245],
    ["Pesto Sando", 225],
  ]),
  ...list("burgers", [
    ["Chipotle Spicy Burger", 255],
    ["Pull-Me-Up Veg Burger", 215, CHEF],
    ["Classic Veg Burger", 235],
    ["Romesco Quorn Burger", 245, CHEF],
    ["Korean Cheese Garlic Bun", 175],
  ]),
  ...list("pide", [
    ["Broccoli and Spinach Pide", 345],
    ["Margherita Pide", 335],
    ["Chat Pizza", 295], // Monday and Wednesday only (SPECIALS)
    ["Turkish Basil Pesto Paneer Pide", 365, CHEF],
    ["Exotic Vegetable Pide", 335],
    ["Desi Paneer Tikka Pide", 345],
  ]),
  ...list("pasta", [
    ["Penne Alfredo", 275],
    ["Penne Arrabbiata", 275],
    ["Cannelloni Pasta", 275],
    ["Mac and Cheese", 285],
    ["Pink Sauce Pasta", 285, CHEF],
    ["Pesto Pasta", 295],
    ["Basil Pasta", 285], // Monday and Wednesday only (SPECIALS)
  ]),
  ...list("mains", [
    ["Mongolian Rice Bowl", 255, CHEF],
    ["Creamy Butter Garlic Mushroom Rice Bowl", 215],
    ["Creamy Masala Broccoli Herb Rice Bowl", 235],
    ["El Rancho Paneer with Mexican Rice", 245],
    ["Melanzane Parmigiana", 175, CHEF], // Monday and Wednesday only (SPECIALS)
  ]),
  ...list("desserts", [
    ["Double Chocolate Cookie with Ice Cream", 225],
    ["French Toast with Caramelised Banana", 225, SLOW],
    ["Classic Tres Leches", 225],
    ["Churros", 225, SLOW],
    ["Biscoff Cheesecake", 225],
    ["Dream Cake", 125],
    ["French Entremet of the Day", 235, CHEF],
    ["Strawberry Cheesecake", 225],
    ["Doughnut", 100],
    ["Bombolone", 125],
    ["Cookie of the Day", 75],
  ]),
  ...list("breads", [
    ["Focaccia", 85],
    ["Sourdough Bread", 180],
    ["Whole Wheat Bread", 120],
  ]),
  ...list("add-ons", [
    ["Whipped Cream for Drinks", 35],
    ["Whipped Cream for Desserts", 30],
    ["Ice Cream", 50],
    ["Extra Veggies", 30],
    ["Extra Cheese", 30],
  ]),
];
/* Add-ons a customer can put on a dish, by category. In the basket and in orders one is "<dish id>~<add-on id>". */
const DRINK = ["whipped-cream-for-drinks", "ice-cream"], MAIN = ["extra-veggies", "extra-cheese"];
export let ADD_ONS = {
  "hot-coffee": DRINK, "iced-coffee": DRINK, frappes: DRINK, matcha: DRINK, shakes: DRINK, mocktails: DRINK, tea: DRINK,
  pide: MAIN, pasta: MAIN, burgers: MAIN, mains: MAIN,
  desserts: ["whipped-cream-for-desserts", "ice-cream"],
};
/* Each item's own add-ons from Supabase, chosen in the admin (015_item-add-ons.sql): { latte: [["ice-cream", null], …] }.
   The second value is this item's own price for that add-on, or null for the add-on's usual price.
   null = not loaded from Supabase (demo mode, or a fresh database): then the category lists above are used. */
export let ITEM_ADD_ONS = null;
const addOnPicks = (dish) => ITEM_ADD_ONS ? ITEM_ADD_ONS[dish.id] || [] : (ADD_ONS[dish.cat] || []).map((id) => [id, null]);
export const addOnsFor = (dish) => (dish.noAddOns ? [] : addOnPicks(dish)) // noAddOns: switched off for this item in the admin
  .map(([id, ownPrice]) => { const a = MENU.find((m) => m.id === id); return a && { ...a, price: ownPrice ?? a.price }; })
  .filter((a) => a && !isOutOfStock(a)) // a sold-out or out-of-stock add-on is simply not offered
  .map((a) => {
    const label = a.name.replace(/ for .*/, "");
    return { ...a, id: `${dish.id}~${a.id}`, dish: dish.id, label, name: `${label} for ${dish.name}` };
  });
/* Stock, on items whose stock the admin tracks (supabase/migrations/018_product-stock.sql):
   stockLeft = how many more can be ordered (0 = out of stock: shown, but can't be added); lowStock = "Only 4 left".
   The database still has the last word when the order is placed. */
export const isOutOfStock = (item) => item.stockLeft === 0;
export const mostYouCanOrder = (item) => Math.min(20, item.stockLeft ?? 20);
export const stockNote = (item) => (item.lowStock && !isOutOfStock(item) ? `Only ${item.stockLeft} left` : ""); // out of stock: the button says it
/* a dish, or an add-on on a dish. Today's special dishes are found only while they are on (SPECIALS) */
export function findItem(id, now = Date.now()) {
  const dish = MENU.find((m) => m.id === String(id).split("~")[0] && isServedNow(m.id, now));
  return dish?.id === id ? dish : dish && addOnsFor(dish).find((a) => a.id === id);
}

/* The four shown first on the home page, before "View all" */
export let POPULAR = ["spanish-latte", "social-crust-ice-latte", "classic-matcha", "hazelnut-frappe"];

/* Café rules (starting values: the live ones are in Supabase, cafe_settings / order_offers / wheel_prizes) */
export let TABLES = 12; // the highest table number
// the café's name, phone, address and map link from the admin's Settings; null until the menu comes from Supabase
export let CAFE = null;
/* the tables in use: 1 to TABLES, less any the admin has removed (cafe_settings.removed_tables, 010_removed-tables.sql).
   Removed tables keep their number free, so every other table keeps its number and QR sticker. */
export let TABLE_NUMBERS = Array.from({ length: TABLES }, (_, i) => i + 1);
export const isTable = (n) => TABLE_NUMBERS.includes(n);
/* Ordering on the website (admin > Settings > Website ordering, 027_qr-ordering.sql). Off: the site shows the menu and
   the customer's own orders, and an order needs the QR sticker on the table. Its link (orders.html?table=10&key=…) is kept
   as this tab's "table pass" until the tab is closed; the server checks the code when the order is placed.
   The last value seen is kept in the browser, so the home page doesn't flash Add buttons before the menu has loaded. */
const savedWebOrdering = () => { try { return localStorage.getItem("kaapi-web-ordering") !== "off"; } catch { return true; } };
export let WEB_ORDERING = savedWebOrdering();
export const tablePass = () => { try { const p = JSON.parse(sessionStorage.getItem("kaapi-table-pass")); return p && isTable(p.table) && typeof p.key === "string" && p.key ? p : null; } catch { return null; } };
export const saveTablePass = (pass) => { try { if (pass) sessionStorage.setItem("kaapi-table-pass", JSON.stringify(pass)); else sessionStorage.removeItem("kaapi-table-pass"); } catch {} };
/* this visitor was found to be away from the café (ordering area, below): they see the menu but can't order. Kept until this tab is closed */
export const isAway = () => { try { return sessionStorage.getItem("kaapi-away") === "1"; } catch { return false; } };
export const setAway = (away) => { try { if (away) sessionStorage.setItem("kaapi-away", "1"); else sessionStorage.removeItem("kaapi-away"); } catch {} };
/* this visitor can order: website ordering is on, or they came from a table's QR in this tab; and they aren't away */
export const canOrderHere = () => (WEB_ORDERING || Boolean(tablePass())) && !isAway();
/* Ordering only near the café (admin > Settings > Ordering area, 034_ordering-area.sql): the page asks for the customer's
   location, and the server checks it: at log in or a QR scan, then on an order once the last check is over an hour old */
export let ORDERING_AREA_ON = false;
/* Orders move on only when staff move them (admin panel or kitchen screen), never by the clock */
/* what the order's notifications say: the dish names, like a delivery app */
export const dishesOf = (o) => { const d = o.items.map((i) => (i.qty > 1 ? `${i.qty} × ${i.name}` : i.name)); return d.length === 1 ? d[0] : d.length === 2 ? d.join(" and ") : `${d[0]}, ${d[1]} + ${d.length - 2} more`; };
const are = (o) => (o.items.reduce((a, i) => a + i.qty, 0) > 1 ? "are" : "is");
export const ORDER_NEWS = {
  placed: (o) => ["Order confirmed ✅", `We've got your order #${o.number}: ${dishesOf(o)}. Our baristas will start on it in a moment.`],
  preparing: (o) => ["Your order is being prepared 👩‍🍳", `${dishesOf(o)} ${are(o)} being made fresh for table ${o.table}. It'll be with you in about 10 mins.`],
  ready: (o) => ["Your order is ready ☕", `${dishesOf(o)} ${are(o) === "are" ? "are on their way" : "is on its way"} to table ${o.table}. Enjoy, and thanks for choosing Social Crust 💚`],
  cancelled: (o) => ["Your order was cancelled", `Order #${o.number} was cancelled by the café, so you won't be charged for it. Any reward you used on it is back in your account. Please ask our staff if you have a question.`],
};
/* Stars (loyalty points), by the food and drink total before tax, service and any discount. Two kinds, one star per order:
   STAR_MIN_ORDER or more earns a dessert star (customers.stars); DRINK_MIN_ORDER or more earns a beverage star instead (drink_stars).
   Five of a kind in one calendar month = a reward waiting for the next order of at least that amount: a brownie, cookie or
   croissant free (customers.rewards), or any one beverage free (customers.drinks). Without one in the order, it waits. */
export let STARS_NEEDED = 5;
export let STAR_MIN_ORDER = 499;    // earns a dessert star; the free dessert comes off orders this big
export let DRINK_MIN_ORDER = 999;   // earns a beverage star instead; the free beverage comes off orders this big
/* Money off on the reward order: with a reward of either kind waiting, an order of ₹1,999 or more gets 25% off,
   ₹3,999 or more 50% off, in place of the normal 5% / 10% offers, and a spin of the treat wheel. No free item.
   That order uses up one reward: the dessert one if there is one, or else the beverage one. [spend at least, percent off], smallest first */
export let REWARD_TIERS = [[1999, 25], [3999, 50]];
/* the menu sections the free drink can come from */
export const DRINK_CATS = ["hot-coffee", "iced-coffee", "frappes", "matcha", "shakes", "mocktails", "tea"];
export const isFreeDrink = (item) => !!item && DRINK_CATS.includes(item.cat);
/* what the free dessert can be: a brownie, a cookie or a croissant (not a shake or frappe named after one) */
export const isFreeDessert = (item) => !!item && /croissant|brownie|cookie/.test(item.id) && !DRINK_CATS.includes(item.cat) && item.cat !== "add-ons";

/* Opens the "write a review" box for Cafe Social Crust on Google (its Place ID is ChIJm4rlGgA_rjsRpudEt-K2W9w) */
export const GOOGLE_REVIEW_URL = "https://search.google.com/local/writereview?placeid=ChIJm4rlGgA_rjsRpudEt-K2W9w";

/* Offers on the size of one order, in rupees before any discount, smallest first */
export let OFFERS = [[999, 5], [1999, 10]]; // [spend at least, percent off]
/* On Saturday and Sunday the normal offers (OFFERS and the big-order spin) run only from 11am to 4pm, India time;
   on other days they run all day. Loyalty rewards are not affected. */
export const WEEKEND_OFFERS = { days: [6, 0], from: 11, to: 16 };
export function offersOn(now = Date.now()) {
  const d = new Date(now + IST), hour = d.getUTCHours(); // India time, read with the UTC getters
  return !WEEKEND_OFFERS.days.includes(d.getUTCDay()) || (hour >= WEEKEND_OFFERS.from && hour < WEEKEND_OFFERS.to);
}
export let SPIN_MIN_ORDER = 4000;            // one spin of the wheel per order this big
export let WHEEL_IS_ON = true;               // off = no order gets a spin
export let PRIZES = ["Cookie", "Churros", "Doughnut", "Ice cream", "Cheesecake", "Bombolone", "Tres leches", "Waffle", "Pancakes", "French fries", "Garlic bread", "Hash brown"]; // the treats that take turns on the wheel (wheelPrizes)
/* the photo shown with each prize once it is won (French fries was a prize earlier) */
export let PRIZE_PHOTOS = { Cookie: "cookie-of-the-day", Churros: "churros", Doughnut: "doughnut", "Ice cream": "ice-cream", Cheesecake: "strawberry-cheesecake", Bombolone: "bombolone", "Tres leches": "classic-tres-leches", "French fries": "classic-french-fries", Waffle: "waffle", Pancakes: "pancake", "Garlic bread": "cheesy-garlic-bread", "Hash brown": "hash-brown" };
/* The wheel shows ${WHEEL_SLICES} treats a week, taken from PRIZES, and they change every Monday at midnight (India time).
   With 12 treats, two weeks in a row never share one; then the list is mixed again for the next two weeks.
   The site and the server both use this, so the wheel always shows what can be won. Every slice has the same chance.
   A treat whose product is sold out, out of stock or deleted isn't shown: another treat from PRIZES takes its slice, and the
   others stay where they are. It comes back by itself once the product is in stock again. */
export const WHEEL_SLICES = 6;
const DAY = 86_400_000, IST = 19_800_000;

/* Today's special: these dishes are served only on Monday and Wednesday, 11am to 4pm, India time. Outside those hours they
   are not on the menu, in the search or on the home page, they drop out of carts, and the server refuses them.
   The first one gets the big photo in the pop-up (todays-special.js). percent: money off during the hours (0 = menu price).
   on: false takes these dishes off the site on every day. Chat Pizza and Basil Pasta: 031_todays-special.sql. */
export const SPECIALS = { on: true, items: ["melanzane-parmigiana", "chat-pizza", "basil-pasta"], days: [1, 3], from: 11, to: 16, percent: 0 };
const clock = (h) => `${h % 12 || 12}${h < 12 ? "am" : "pm"}`;
export const SPECIALS_DAYS = "Available only on Monday and Wednesday";
export const SPECIALS_HOURS = `${clock(SPECIALS.from)} to ${clock(SPECIALS.to)}`;
export function specialsOn(now = Date.now()) {
  if (!SPECIALS.on) return false;
  const d = new Date(now + IST); // India time, read with the UTC getters
  return SPECIALS.days.includes(d.getUTCDay()) && d.getUTCHours() >= SPECIALS.from && d.getUTCHours() < SPECIALS.to;
}
/* can this dish be ordered at this time? Always yes, except for today's special dishes. id: a dish, or an add-on on one */
export const isServedNow = (id, now = Date.now()) => !SPECIALS.items.includes(String(id).split("~")[0]) || specialsOn(now);
/* the menu as it is right now: without today's special dishes when they are not on */
export const menuNow = (now = Date.now()) => MENU.filter((m) => isServedNow(m.id, now));
/* the dishes on special right now (none outside the hours, or if they are sold out) */
export const specialItems = (now = Date.now()) => specialsOn(now) ? SPECIALS.items.map((id) => findItem(id, now)).filter(Boolean) : [];
/* what a dish costs right now: the special price during the hours, else its menu price */
export const priceNow = (item, now = Date.now()) => item && SPECIALS.items.includes(item.id) && specialsOn(now) ? Math.round(item.price * (100 - SPECIALS.percent) / 100) : item?.price;
export const weekNumber = (now = Date.now()) => Math.floor(((now + IST) / DAY + 3) / 7); // 1 Jan 1970 was a Thursday; weeks start on Monday
/* is the treat's product (PRIZE_PHOTOS: treat → menu item) on the menu and in stock? Sold-out items aren't in MENU */
const treatIsInStock = (name) => { const item = MENU.find((m) => m.id === PRIZE_PHOTOS[name]); return Boolean(item) && !isOutOfStock(item); };
export function wheelPrizes(now = Date.now(), pool = PRIZES, isInStock = treatIsInStock) {
  const list = [...new Set(pool)].sort((a, b) => a.localeCompare(b)); // the same whatever order they were saved in
  if (list.length <= WHEEL_SLICES) return list.filter(isInStock);
  const perRound = Math.floor(list.length / WHEEL_SLICES), week = weekNumber(now), round = Math.floor(week / perRound);
  let seed = (round * 2654435761) >>> 0; // a fixed shuffle for each round of weeks
  const rand = () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  const from = (week % perRound) * WHEEL_SLICES;
  const spares = [...list.slice(from + WHEEL_SLICES), ...list.slice(0, from)].filter(isInStock);
  return list.slice(from, from + WHEEL_SLICES).flatMap((name) => (isInStock(name) ? [name] : spares.splice(0, 1)));
}
/* Added to every bill after the discounts, in percent. GST is also due on the service charge, so it is worked out on both together.
   Each amount is a whole rupee. Every order starts with the service charge. By the consumer authority's rules it has to be
   optional, so the café takes it off when the customer asks (admin > Payments > View bill): set_bill_service_charge in
   supabase/migrations/036_bill-service-charge.sql works the bill out again with the same percents, so change both together. */
export const CHARGES = { service: 5, cgst: 2.5, sgst: 2.5 };
export let CHARGES_ON = true; // false until 033_gst-and-daily-bills.sql has been run in Supabase: bills are then as they were before it
export function chargesOn(food) {
  const part = (amount, percent) => Math.round(amount * percent / 100);
  if (!CHARGES_ON) return { serviceCharge: 0, cgst: 0, sgst: 0 };
  const serviceCharge = part(food, CHARGES.service);
  return { serviceCharge, cgst: part(food + serviceCharge, CHARGES.cgst), sgst: part(food + serviceCharge, CHARGES.sgst) };
}
/* What an order costs. items: [{ id, name, price, qty }]; user: { rewards, drinks } = free desserts and free beverages waiting.
   A free dessert waiting takes the dearest brownie, cookie or croissant off an order of STAR_MIN_ORDER or more; a free beverage
   the dearest beverage off an order of DRINK_MIN_ORDER or more (one piece or cup).
   The normal offers (OFFERS and the big-order spin) are only for orders that use no reward, and only while offersOn().
   An order big enough for REWARD_TIERS gets that money off and a spin instead (starOff).
   usedReward: any reward was used; usedDessertReward / usedDrinkReward say which.
   spin: the order gets a turn on the treat wheel (a big order, or a starOff one). */
export function priceOrder(items, { rewards = 0, drinks = 0 } = {}, now = Date.now()) {
  const subtotal = items.reduce((s, i) => s + i.price * i.qty, 0);
  const dearest = (fits) => items.filter((i) => !String(i.id).includes("~") && fits(findItem(i.id))).sort((a, b) => b.price - a.price)[0];
  const asFree = (i) => i ? { id: i.id, name: i.name, price: i.price } : null;
  const tier = (list) => list.reduce((b, [min, off]) => (subtotal >= min ? off : b), 0);
  const starPercent = rewards > 0 || drinks > 0 ? tier(REWARD_TIERS) : 0, starOff = starPercent > 0;
  const freeDrink = asFree(drinks > 0 && !starOff && subtotal >= DRINK_MIN_ORDER ? dearest(isFreeDrink) : null), drinkOff = freeDrink?.price || 0;
  const freeDessert = asFree(rewards > 0 && !starOff && subtotal >= STAR_MIN_ORDER ? dearest(isFreeDessert) : null), dessertOff = freeDessert?.price || 0;
  const normal = !starOff && !freeDrink && !freeDessert && offersOn(now); // the normal offers don't add to a reward
  const percent = starOff ? starPercent : normal ? tier(OFFERS) : 0, discount = Math.floor((subtotal - drinkOff - dessertOff) * percent / 100);
  const usedDessertReward = !!freeDessert || (starOff && rewards > 0), usedDrinkReward = !!freeDrink || (starOff && !usedDessertReward);
  const food = subtotal - drinkOff - dessertOff - discount, charges = chargesOn(food);
  return { subtotal, freeDrink, drinkOff, freeDessert, dessertOff, usedReward: usedDessertReward || usedDrinkReward, usedDessertReward, usedDrinkReward, starOff, spin: WHEEL_IS_ON && (starOff || (normal && subtotal >= SPIN_MIN_ORDER)), percent, discount, ...charges, total: food + charges.serviceCharge + charges.cgst + charges.sgst };
}
/* the bill for a subtotal alone, with no free treats (the admin's sample history uses it) */
export function discountFor(subtotal, now = Date.now()) {
  const { percent, discount } = priceOrder([{ id: "", price: subtotal, qty: 1 }], {}, now);
  return { percent, usedReward: false, discount };
}

/* Swaps in the menu and rules from Supabase. Every file that imports the names above sees the new values.
   Returns false (and changes nothing) if the menu given is empty or not in the right shape. */
export function applyMenu(menu) {
  if (!menu || !Array.isArray(menu.items) || !menu.items.length || !Array.isArray(menu.categories) || !menu.rules) return false;
  CATEGORIES = menu.categories;
  MENU = menu.items;
  ADD_ONS = menu.addOns || {};
  ITEM_ADD_ONS = menu.itemAddOns || null;
  POPULAR = menu.popular || [];
  TABLES = menu.rules.tables;
  const removed = new Set(Array.isArray(menu.rules.removedTables) ? menu.rules.removedTables : []);
  TABLE_NUMBERS = Array.from({ length: TABLES }, (_, i) => i + 1).filter((n) => !removed.has(n));
  STARS_NEEDED = menu.rules.starsNeeded;
  DRINK_MIN_ORDER = menu.rules.drinkMinOrder;
  STAR_MIN_ORDER = menu.rules.starMinOrder;
  REWARD_TIERS = menu.rules.rewardTiers;
  SPIN_MIN_ORDER = menu.rules.spinMinOrder;
  WHEEL_IS_ON = menu.rules.wheelIsOn !== false;
  WEB_ORDERING = menu.rules.webOrdering !== false;
  ORDERING_AREA_ON = menu.rules.orderingArea === true;
  if (!ORDERING_AREA_ON) setAway(false);
  CHARGES_ON = menu.rules.chargesOn !== false;
  try { localStorage.setItem("kaapi-web-ordering", WEB_ORDERING ? "on" : "off"); } catch {}
  OFFERS = menu.offers || [];
  PRIZES = menu.prizes || [];
  PRIZE_PHOTOS = menu.prizePhotos || {};
  CAFE = menu.cafe || null;
  return true;
}

/* Basket, shared between the home page and the menu page */
export const getCart = () => {
  try {
    const saved = JSON.parse(localStorage.getItem("kaapi-cart")) || {};
    return Object.fromEntries(Object.entries(saved).filter(([id, q]) => {
      const item = findItem(id);
      return item && Number.isInteger(q) && q > 0 && q <= (item.dish ? Math.min(saved[item.dish] || 0, 20) : 20); // no more add-ons than dishes
    }).map(([id, q]) => [id, Math.min(q, mostYouCanOrder(findItem(id)))]) // never more than is left in stock
      .filter(([, q]) => q > 0));
  } catch { return {}; }
};
export const saveCart = (cart) => { try { localStorage.setItem("kaapi-cart", JSON.stringify(cart)); } catch {} };
/* Whose cart it is, for a phone or computer more than one customer uses (the last 4 digits of their number).
   Items added before logging in belong to nobody yet, so whoever logs in keeps them.
   claimCart: this customer is logged in; another customer's cart is emptied. emptyCart: they logged out. */
const CART_OWNER = "kaapi-cart-owner";
export function claimCart(phone) {
  try {
    const me = String(phone).slice(-4), owner = localStorage.getItem(CART_OWNER);
    if (owner && owner !== me) saveCart({});
    localStorage.setItem(CART_OWNER, me);
  } catch {}
}
export function emptyCart() { saveCart({}); try { localStorage.removeItem(CART_OWNER); } catch {} }
