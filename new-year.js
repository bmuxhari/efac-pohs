/* New Year on the home page:
   - the hero: glowing fairy lights, gold-foil confetti and a gold year, and confetti when the cup is tapped
   - "New Year's Eve live music night": a small card with the event poster, until the event ends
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

/* the New Year's Eve live music night */
const EVENT_END = new Date(2027, 0, 1, 0, 0).getTime(); // the section goes away when the event ends
const PHONES = [["9972272028", "99722 72028"]];
const POSTER = "images/ny-music-night.jpg", POSTER_WEB = "images/ny-music-night-900.jpg";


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
      bulbs += `<i class="ny-bulb" style="left:${(x / 10).toFixed(2)}%;top:${(y - 1).toFixed(1)}px;--c:${BULB_TONES[(n * 3) % 5]};--d:-${((n * 1.37) % 6).toFixed(2)}s;--f:${(4 + ((n * 7) % 5) * 1.3).toFixed(1)}s;--sw:${(3.2 + ((n * 5) % 7) * 0.35).toFixed(2)}s"><b><s></s></b></i>`;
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

/* ================= New Year's Eve live music night ================= */
const WA_LOGO = `<svg class="ny-wa-logo" viewBox="0 0 24 24" aria-hidden="true"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413z"/></svg>`;
/* a café wall: the poster framed under a warm spotlight, beside a chalkboard with the details */
function musicNight() {
  const sec = document.createElement("section");
  sec.className = "ny-event";
  sec.id = "music-night";
  sec.setAttribute("aria-labelledby", "nyEventTitle");
  const icon = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const wa = `https://wa.me/91${PHONES[0][0]}?text=${encodeURIComponent("Hi! I'd like to book seats for the New Year's Eve live music night on 31 December.")}`;
  const note = `<path d="M9 18V5l11-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>`;
  sec.innerHTML = `
    <div class="ny-event__wall">
      <figure class="ny-event__frame">
        <button type="button" class="ny-event__poster" aria-label="Open the event poster full size">
          <img src="${POSTER_WEB}" alt="Event poster: New Year Live Music Night, Bollywood Night, at Social Crust. 31 December 2026, Thursday, 10:30 pm to 12 am. ₹333 facility ticket." width="900" height="1200" loading="lazy" decoding="async" />
        </button>
      </figure>
      <div class="ny-board">
        <div class="ny-board__slate">
          <p class="ny-board__eyebrow"><span>New Year's Eve</span></p>
          <h2 id="nyEventTitle" class="ny-board__title">Live Music Night</h2>
          <p class="ny-board__sub">${icon(note)}Bollywood edition</p>
          <ul class="ny-board__list">
            <li><small>Date</small><b>Thu, 31 Dec</b></li>
            <li><small>Time</small><b>10:30 pm – 12 am</b></li>
            <li><small>Ticket</small><b class="ny-board__price">₹333</b></li>
          </ul>
          <p class="ny-board__small">Entry · Dance along to live music · Party vibes</p>
        </div>
      </div>
    </div>
    <div class="ny-event__bar">
      <p>Seats are limited. <span>Book yours today.</span></p>
      <div class="ny-event__btns">
        <a class="btn btn--orange btn--sm" href="tel:+91${PHONES[0][0]}">${icon('<path d="M6.5 3.5h3l1.5 4-2 1.3a11 11 0 0 0 6.2 6.2l1.3-2 4 1.5v3a2 2 0 0 1-2 2A16 16 0 0 1 4.5 5.5a2 2 0 0 1 2-2z"/>')}Call ${PHONES[0][1]}</a>
        <a class="ny-event__wa" href="${wa}" target="_blank" rel="noopener">${WA_LOGO}WhatsApp</a>
      </div>
    </div>
    <dialog class="ny-lightbox" aria-label="Event poster">
      <img src="${POSTER}" alt="Event poster: New Year Live Music Night, Bollywood Night, 31 December 2026, 10:30 pm to 12 am, ₹333 facility ticket" />
      <button type="button" class="ny-lightbox__close" aria-label="Close">✕</button>
    </dialog>`;
  $(".ny-event__wall", sec).prepend(fairyLights("ny-lights--event", 3, 22, 6));
  const box = $(".ny-lightbox", sec);
  $(".ny-event__poster", sec).addEventListener("click", () => box.showModal());
  $(".ny-lightbox__close", sec).addEventListener("click", () => box.close());
  box.addEventListener("click", (e) => { if (e.target === box) box.close(); });
  return sec;
}

/* ================= Start ================= */
export function startNewYear() {
  if (force === "0" || (!inSeason && force !== "1")) return;
  document.body.classList.add("ny");
  const hero = $("#home"), bg = $(".hero__bg");
  if (hero) {
    hero.prepend(fairyLights("ny-lights--hero"));
    if (bg) bg.insertAdjacentHTML("beforeend", `<span class="ny-year" aria-hidden="true">${YEAR}</span>`);
    if (!reduceMotion) (bg || hero).append(foilConfetti(30));
  }
  const stage = $(".stage");
  if (stage) popOnTap(stage);
  if (hero) {
    if (Date.now() < EVENT_END || force === "1") hero.after(musicNight());
  }
}
