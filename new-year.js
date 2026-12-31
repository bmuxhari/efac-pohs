/* New Year on the home page:
   - the hero: glowing fairy lights, gold-foil confetti and a gold year, and confetti when the cup is tapped
   - New Year wishes from the café: a chalkboard on a café wall under string lights, with a button to order
   - the wishes in the middle of the screen for 6 seconds each time the site is opened or refreshed (newYearPopup)
   Shown only from 20 December to 10 January (the visitor's own clock), so it goes away by itself.
   Preview it any day with ?newyear=1, hide it with ?newyear=0. */
import "./new-year.css";

const $ = (sel, root = document) => root.querySelector(sel);
const rand = (a, b) => a + Math.random() * (b - a);
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const now = new Date();
const force = new URLSearchParams(location.search).get("newyear");
const inSeason = (now.getMonth() === 11 && now.getDate() >= 20) || (now.getMonth() === 0 && now.getDate() <= 10);
const YEAR = now.getMonth() === 11 ? now.getFullYear() + 1 : now.getFullYear(); // the year being welcomed

/* ================= Decorations ================= */

/* café festoon lights: a twisted black cable hung from wall hooks, each span sagging a little differently, with
   clear glass globe bulbs (a glowing filament inside) hanging straight down from their sockets. The cable casts a soft
   shadow on the wall, each bulb throws a warm pool of light, and the bulbs sway and flicker a little, each at its own pace. */
const BULB_TONES = ["#ffc35e", "#ffd07a", "#ffbb55", "#ffd88f", "#ffc66a"]; // all warm white (about 2200K), as real café strings are
function fairyLights(className, spans = 5, sag = 26, perSpan = 5) {
  const el = document.createElement("div");
  el.className = `ny-lights ${className}`;
  el.setAttribute("aria-hidden", "true");
  const top = 8, H = Math.round(top + sag * 1.2 + 34); // room for the lowest bulb under the deepest sag
  el.style.height = `${H}px`;
  let wire = `M0 ${top}`, bulbs = "", hooks = "", n = 0;
  for (let s = 0; s < spans; s++) {
    const x0 = (1000 / spans) * s, x1 = x0 + 1000 / spans;
    const sg = sag * (0.82 + (((s * 37) % 11) / 11) * 0.36); // strings never hang evenly
    wire += ` Q${(x0 + x1) / 2} ${top + 2 * sg} ${x1} ${top}`;
    hooks += `<i class="ny-hook" style="left:${x0 / 10}%"></i>`;
    for (let k = 1; k <= perSpan; k++) {
      const t = k / (perSpan + 1), x = x0 + (x1 - x0) * t, y = top + 4 * sg * t * (1 - t);
      bulbs += `<i class="ny-bulb${n % 5 === 0 ? " ny-bulb--flicker" : ""}" style="left:${(x / 10).toFixed(2)}%;top:${(y - 1).toFixed(1)}px;--c:${BULB_TONES[(n * 3) % 5]};--d:-${((n * 1.37) % 6).toFixed(2)}s;--f:${(4 + ((n * 7) % 5) * 1.3).toFixed(1)}s;--sw:${(3.2 + ((n * 5) % 7) * 0.35).toFixed(2)}s"><b><s></s></b></i>`;
      n++;
    }
  }
  hooks += `<i class="ny-hook" style="left:100%"></i>`;
  el.innerHTML = `<svg viewBox="0 0 1000 ${H}" preserveAspectRatio="none"><path class="ny-lights__shadow" d="${wire}"/><path class="ny-lights__wire" d="${wire}"/><path class="ny-lights__twist" d="${wire}"/></svg>${hooks}${bulbs}`;
  return el;
}

/* gold and champagne foil confetti that tumbles as it falls (it catches the light as it turns) */
function foilConfetti(count) {
  const box = document.createElement("div");
  box.className = "ny-foil";
  box.setAttribute("aria-hidden", "true");
  const kinds = ["gold", "gold", "champagne", "rose", "silver"];
  box.innerHTML = Array.from({ length: count }, (_, i) => {
    const w = rand(6, 12);
    return `<span style="left:${rand(0, 100).toFixed(1)}%;--t:${rand(9, 17).toFixed(1)}s;--d:-${rand(0, 17).toFixed(1)}s;--x:${rand(-80, 80).toFixed(0)}px"><i class="ny-foil__${kinds[i % 5]}${i % 4 === 0 ? " ny-foil__round" : ""}" style="--w:${w.toFixed(1)}px;--f:${rand(0.9, 2.2).toFixed(2)}s;--ax:${rand(-1, 1).toFixed(2)};--ay:${rand(0.3, 1).toFixed(2)}"></i></span>`;
  }).join("");
  return box;
}

/* a burst of foil where the cup is tapped */
function popOnTap(stage) {
  stage.addEventListener("click", (e) => {
    if (reduceMotion) return;
    const r = stage.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    const kinds = ["gold", "champagne", "rose", "silver", "gold"];
    for (let i = 0; i < 34; i++) {
      const p = document.createElement("i");
      p.className = `ny-pop ny-foil__${kinds[i % 5]}`;
      p.style.cssText = `left:${x}px;top:${y}px;width:${rand(6, 11)}px;height:${rand(9, 16)}px`;
      stage.appendChild(p);
      const a = rand(-Math.PI, 0), d = rand(90, 220);
      p.animate([{ transform: "translate(-50%,-50%) rotate3d(1,1,0,0deg)", opacity: 1 }, { transform: `translate(calc(-50% + ${Math.cos(a) * d}px), calc(-50% + ${Math.sin(a) * d + 160}px)) rotate3d(${rand(-1, 1)},1,${rand(-1, 1)},${rand(540, 1260)}deg)`, opacity: 0 }],
        { duration: rand(1200, 1900), easing: "cubic-bezier(.2,.7,.4,1)", fill: "forwards" }).finished.then(() => p.remove());
    }
  });
}

/* ================= New Year wishes ================= */
/* balloons in the café's colours: a gold, orange, sage, champagne, deep green, rose and cream, plus gold foil ones */
const BALLOON_COLORS = ["#e0b25a", "#e2763a", "#93ab92", "#f1dfba", "#3e5a44", "#e8a48a", "#fbf6ec"];
const balloon = (color, style, cls = "") => `<span class="ny-balloon${cls}" style="${style}"><i style="--c:${color}"></i></span>`;
/* balloons that float up from the bottom of the wall; "front" ones pass in front of the board, at its sides only */
function risingBalloons(front) {
  const el = document.createElement("div");
  el.className = `ny-balloons ny-balloons--${front ? "front" : "back"}`;
  el.setAttribute("aria-hidden", "true");
  const n = front ? 6 : 14;
  el.innerHTML = Array.from({ length: n }, (_, i) => {
    const x = front ? (i % 2 ? rand(1, 13) : rand(87, 98)) : (i / n) * 96 + rand(0, 5);
    const foil = (i % 5 === 2 ? " ny-balloon--foil" : "") + (!front && i % 3 === 1 ? " ny-balloon--far" : "");
    const style = `left:${x.toFixed(1)}%;--t:${rand(11, 17).toFixed(1)}s;--d:${((i * (front ? 1.9 : 0.7)) % 10).toFixed(2)}s;--s:${(front ? rand(0.72, 0.86) : i % 3 === 1 ? rand(0.55, 0.7) : rand(0.85, 1.1)).toFixed(2)};--sw:${rand(2.4, 4.2).toFixed(2)}s`;
    return balloon(BALLOON_COLORS[(i * 3 + (front ? 1 : 0)) % 7], style, foil);
  }).join("");
  return el;
}
/* gold stars hanging on strings at the edges of the wall */
const STAR = (() => {
  const p = (r, deg) => `${(12 + r * Math.cos((deg * Math.PI) / 180)).toFixed(2)},${(12 + r * Math.sin((deg * Math.PI) / 180)).toFixed(2)}`;
  let f = "";
  for (let k = 0; k < 5; k++) {
    const a = -90 + 72 * k;
    f += `<polygon points="12,12 ${p(5, a - 36)} ${p(11.5, a)}" fill="${k < 3 ? "#fbe3a1" : "#e8c06a"}"/><polygon points="12,12 ${p(11.5, a)} ${p(5, a + 36)}" fill="${k < 2 ? "#c99436" : "#a87628"}"/>`;
  }
  return `<svg viewBox="0 0 24 24">${f}</svg>`;
})();
const stars = () => [[5, 70], [11.5, 120], [88.5, 95], [95, 60]].map(([x, len], i) => `<span class="ny-star" style="left:${x}%;--len:${len}px;--sw:${(3.2 + i * 0.5).toFixed(1)}s;--d:-${i * 0.8}s" aria-hidden="true">${STAR}</span>`).join("");
/* the café wall: string lights over a chalkboard with the café's wishes for the year, and a bar to order */
function newYearWishes() {
  const sec = document.createElement("section");
  sec.className = "ny-event ny-event--wish";
  sec.id = "new-year";
  sec.setAttribute("aria-labelledby", "nyWishTitle");
  sec.innerHTML = `
    <div class="ny-event__wall">
      <div class="ny-board">
        <div class="ny-board__slate">
          <p class="ny-board__eyebrow"><span>From all of us at Social Crust</span></p>
          <h2 id="nyWishTitle" class="ny-board__title">Happy New Year</h2>
          <p class="ny-board__year">${YEAR}</p>
          <p class="ny-board__msg">Thank you for every cup, every conversation and every visit this year. May ${YEAR} bring you warm mornings, good company and plenty to celebrate.</p>
          <ul class="ny-board__list">
            <li><small>Wishing you</small><b>Joy</b></li>
            <li><small>Wishing you</small><b>Good health</b></li>
            <li><small>Wishing you</small><b>Great coffee</b></li>
          </ul>
          <p class="ny-board__sign">With love, the Social Crust family</p>
        </div>
      </div>
    </div>
    <div class="ny-event__bar">
      <p>Start ${YEAR} with your favourite cup. <span>We're open and brewing.</span></p>
      <div class="ny-event__btns">
        <a class="btn btn--orange btn--sm" href="orders.html">Order now</a>
      </div>
    </div>`;
  const wall = $(".ny-event__wall", sec);
  wall.prepend(fairyLights("ny-lights--event", 3, 22, 6));
  wall.insertAdjacentHTML("beforeend", stars());
  if (!reduceMotion) {
    wall.append(risingBalloons(false), risingBalloons(true));
    // the balloons start rising when the wall comes into view
    new IntersectionObserver(([e], io) => { if (e.isIntersecting) { sec.classList.add("ny-event--go"); io.disconnect(); } }, { threshold: 0.25 }).observe(wall);
  }
  return sec;
}

/* ================= The wishes when the site opens ================= */
/* Every time the site is opened or refreshed: the wishes, with no box or background behind them, in the middle of the
   screen for 6 seconds, then they fade away. Resolves when they're gone, so the "Before you order" notice comes after. */
const seasonOn = () => force !== "0" && (inSeason || force === "1");
const WISH_MS = 6000; // how long the wishes stay on screen
export function newYearPopup() {
  if (!seasonOn()) return Promise.resolve();
  return new Promise((done) => {
    const el = document.createElement("div");
    el.className = "ny-hello";
    el.setAttribute("role", "status");
    el.innerHTML = `
      <p class="ny-hello__small">Social Crust wishes you a</p>
      <p class="ny-hello__title" aria-label="Happy New Year">${[..."Happy New Year"].map((ch, i) => `<span style="--i:${i}" aria-hidden="true">${ch === " " ? "&nbsp;" : ch}</span>`).join("")}</p>
      <p class="ny-hello__year">${YEAR}</p>
      <p class="ny-hello__line">Thank you for every cup. Here's to good coffee and good company.</p>`;
    document.body.append(el);
    document.body.classList.add("ny-hello-on"); // the hero's words and cup step back while the wishes are up
    if (!reduceMotion) {
      // gold foil confetti bursting out from behind the words
      const kinds = ["gold", "champagne", "gold", "rose", "silver"];
      setTimeout(() => {
        for (let i = 0; i < 46; i++) {
          const p = document.createElement("i");
          p.className = `ny-pop ny-foil__${kinds[i % 5]}`;
          p.style.cssText = `left:50%;top:48%;width:${rand(6, 11)}px;height:${rand(9, 16)}px`;
          el.appendChild(p);
          const a = rand(0, Math.PI * 2), d = rand(160, Math.min(innerWidth, 900) * 0.55);
          p.animate([{ transform: "translate(-50%,-50%) scale(.3)", opacity: 1 }, { transform: `translate(calc(-50% + ${Math.cos(a) * d}px), calc(-50% + ${Math.sin(a) * d * 0.7 + 140}px)) rotate3d(${rand(-1, 1)},1,${rand(-1, 1)},${rand(540, 1260)}deg)`, opacity: 0 }],
            { duration: rand(1800, 2800), easing: "cubic-bezier(.15,.7,.3,1)", fill: "forwards" });
        }
      }, 350);
    }
    setTimeout(() => {
      el.classList.add("ny-hello--out");
      document.body.classList.remove("ny-hello-on");
      setTimeout(() => { el.remove(); done(); }, 650);
    }, WISH_MS);
  });
}

/* animations stop while their part of the page is off screen, so scrolling stays smooth */
const pauseOffscreen = (el) => new IntersectionObserver(([e]) => el.classList.toggle("ny-off", !e.isIntersecting)).observe(el);

/* ================= Start ================= */
export function startNewYear() {
  if (!seasonOn()) return;
  document.body.classList.add("ny");
  const hero = $("#home"), bg = $(".hero__bg");
  if (hero) {
    hero.prepend(fairyLights("ny-lights--hero"));
    if (bg) bg.insertAdjacentHTML("beforeend", `<span class="ny-year" aria-hidden="true">${YEAR}</span>`);
    if (!reduceMotion) (bg || hero).append(foilConfetti(16));
  }
  const stage = $(".stage");
  if (stage) popOnTap(stage);
  if (hero) {
    pauseOffscreen(hero);
    const wishes = newYearWishes();
    hero.after(wishes);
    pauseOffscreen(wishes);
  }
}
