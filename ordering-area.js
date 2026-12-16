/* The location pop-up (admin > Settings > Ordering area): asks the customer to share their location at log in and when they
   order, and explains what to do when it's blocked, can't be found or is too far away. The server does the checking
   (server/ordering-area.js). */
import "./ordering-area.css";
import { readPosition, positionPermission } from "./customer-position.js";

const PIN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>';
const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const blockedSteps = () => isApple()
  ? ["Open your iPhone's <b>Settings</b>, then <b>Privacy &amp; Security</b>, then <b>Location Services</b>, and turn it on.", "In the same list, tap your browser (<b>Safari Websites</b> or <b>Chrome</b>) and choose <b>While Using the App</b>.", "Come back here and tap <b>Try again</b>. If it still doesn't work, reload this page."]
  : ["Tap the icon to the left of the web address at the top of the page.", "Tap <b>Permissions</b>, then <b>Location</b>, and choose <b>Allow</b>.", "Come back here and tap <b>Try again</b>. If it still doesn't work, reload this page."];
const weakSteps = () => [`Turn on <b>Location</b> on your phone${isApple() ? ", with <b>Precise Location</b> on for your browser" : ", with <b>precise location</b> on"}.`, "Move closer to a window or the door.", "Tap <b>Try again</b>."];

/* each state of the pop-up: its heading, text, steps and button */
const SCREENS = {
  ask: () => ({ title: "Share your location to order", text: "We only take orders from people at the café. Tap the button, then choose <b>Allow</b> when your browser asks. We use your location only for this check and don't save it.", go: "Allow location" }),
  checking: () => ({ title: "Checking your location", text: "This takes a few seconds. If your browser asks, choose <b>Allow</b>." }),
  blocked: () => ({ title: "Location is blocked", text: "We need your location to take your order. To turn it on:", steps: blockedSteps(), go: "Try again" }),
  area_weak: (message) => ({ title: "We can't find you exactly", text: message || "We couldn't get your location.", steps: weakSteps(), go: "Try again" }),
  area_too_far: (message) => ({ title: "You're too far from the café", text: `${message} If you're at the café now, try again or ask our staff.`, go: "Check again" }),
};

/* Opens the pop-up and resolves to the phone's location, or null if the customer closes it.
   screen: "checking" reads the location straight away; any other waits for the button. */
function openPopUp(screen, message) {
  return new Promise((done) => {
    document.querySelector(".area")?.close();
    const box = document.createElement("dialog");
    box.className = "area";
    box.setAttribute("aria-labelledby", "areaTitle");
    box.tabIndex = -1;
    let over = false;
    const finish = (at) => {
      if (over) return;
      over = true;
      removeEventListener("popstate", leave);
      box.close(); box.remove();
      done(at);
    };
    const leave = () => finish(null);
    const show = (name, words) => {
      const { title, text, steps, go } = SCREENS[name](words);
      box.innerHTML = `<span class="area__icon${name === "checking" ? " area__icon--busy" : ""}">${PIN}</span>
        <div aria-live="polite"><h2 id="areaTitle">${title}</h2><p>${text}</p></div>
        ${steps ? `<ol>${steps.map((s) => `<li>${s}</li>`).join("")}</ol>` : ""}
        <div class="area__btns">${go ? `<button class="btn btn--orange" type="button" data-go>${go}</button>` : ""}<button class="area__later" type="button" data-later>${name === "checking" ? "Cancel" : "Not now"}</button></div>`;
      box.focus({ preventScroll: true });
    };
    const look = async () => {
      show("checking");
      try { finish(await readPosition()); }
      catch (e) { if (!over) show(e.code === 1 ? "blocked" : "area_weak"); }
    };
    box.addEventListener("click", (e) => {
      if (e.target.closest("[data-go]")) look();
      if (e.target.closest("[data-later]")) leave();
    });
    box.addEventListener("close", leave); // the Esc key or the phone's back button
    addEventListener("popstate", leave);
    document.body.append(box);
    box.showModal();
    if (screen === "checking") look(); else show(screen, message);
  });
}

/* at log in, and when a table's QR is scanned: ask, unless this browser already allows it */
export async function askForLocation() {
  const permission = await positionPermission();
  if (permission !== "granted") await openPopUp(permission === "denied" ? "blocked" : "ask");
}

/* for an order: the location right now, or null if the customer gives up.
   problem: the server's answer to the last try, if it said no */
export async function locationForOrder(problem) {
  if (SCREENS[problem?.code]) return openPopUp(problem.code, problem.message);
  const permission = await positionPermission();
  return openPopUp(permission === "granted" ? "checking" : permission === "denied" ? "blocked" : "ask");
}
export const isAreaProblem = (e) => /^area_/.test(e?.code || "");
