/* The Cafe Social Crust desktop app for the café computer: the admin dashboard in a window of its own, and the KOT, BOT, bill
   and summary printing that starts with it (server/KitchenKotKeyHelper.js), so Kaapi KOT isn't needed next to it.
   The dashboard is the live site's admin page: changes to the admin reach the app when the site is updated. Changes to the
   printing (server/Kitchen*.js) or to this app need a new version: raise "version" in desktop-app/package.json and push to
   main. GitHub makes the installer and the app updates itself (DesktopAppUpdates.js), keeping the print key and the login.
   Its files (%APPDATA%\Cafe Social Crust): print-key.dat, settings.json, print-log.txt. */
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, Notification, powerSaveBlocker, safeStorage, shell, Tray } from "electron";
import { appendFileSync, existsSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";
import { keyHelperSettings, startKeyHelper } from "../../server/KitchenKotKeyHelper.js";
import { startUpdates } from "./DesktopAppUpdates.js";

/* global __CAFE_DEFAULTS__ */
const DEFAULTS = __CAFE_DEFAULTS__; // the site and Supabase addresses, put in by build.mjs
const NAME = "Cafe Social Crust";
const SITE = new URL(DEFAULTS.SITE_URL).origin;
const ADMIN = `${SITE}/admin.html`;

// the same port as Kaapi KOT (kot-exe/kaapi-kot.js): only one of the two prints on a computer
const LOCK_PORT = 47719;
const LOG_MAX = 2 * 1024 * 1024;
const CHECK_EVERY = 5000;
const STARTING_FOR = 15_000;
const data = app.getPath("userData");
const file = (name) => join(data, name);
const logFile = file("print-log.txt");
const keyFile = file("print-key.dat");
const prefsFile = file("settings.json");
let lastProblem = "";

/* everything the print helper says goes to print-log.txt; the last problem is shown on the tray icon */
const time = () => (new Date()).toLocaleString("en-GB", { timeZone: "Asia/Kolkata", hour12: false });
function log(level, args) {
  const text = args.map((a) => a instanceof Error ? a.message : String(a)).join(" ").trim();
  if (level === "error") {
    const said = text.replace(/^\[kaapi\]\s*/, "").replace(/ and put it in kaapi-kot\.env\.?/, ", then paste it here: tray icon > Change the print key…");
    if (!/^Order alerts/.test(said) || !lastProblem) lastProblem = said;
  }
  try {
    if (existsSync(logFile) && statSync(logFile).size > LOG_MAX) renameSync(logFile, file("print-log-old.txt"));
    appendFileSync(logFile, `${time()} ${level === "error" ? "PROBLEM " : ""}${text}\r
`);
  } catch {
  }
}
console.log = (...a) => log("info", a);
console.info = console.log;
console.warn = (...a) => log("warn", a);
console.error = (...a) => log("error", a);
process.on("uncaughtException", (e) => console.error("Problem:", e?.stack || e));
process.on("unhandledRejection", (e) => console.error("Problem:", e?.stack || e));

/* settings.json, and the print key: kept encrypted for this Windows user, never in the program */
const readPrefs = () => {
  try {
    return JSON.parse(readFileSync(prefsFile, "utf8"));
  } catch {
    return {};
  }
};
const savePrefs = (change) => writeFileSync(prefsFile, JSON.stringify({ ...readPrefs(), ...change }, null, 2));
let printKey = "";
const readKey = () => printKey;
async function loadKey() {
  try {
    const bytes = readFileSync(keyFile);
    printKey = (await safeStorage.isAsyncEncryptionAvailable() ? (await safeStorage.decryptStringAsync(bytes)).result : bytes.toString("utf8")).trim();
  } catch (e) {
    printKey = "";
    if (e.code !== "ENOENT") console.error(`[app] The saved print key can't be read (${e.message}). Paste it again: tray icon > Set up printing…`);
  }
}
async function saveKey(key) {
  writeFileSync(keyFile, await safeStorage.isAsyncEncryptionAvailable() ? await safeStorage.encryptStringAsync(key) : Buffer.from(key, "utf8"));
  printKey = key;
}

// opened a second time: show the window that is already there
if (!app.requestSingleInstanceLock()) app.quit();
app.on("second-instance", () => showWindow());
let win = null;
let tray = null;
let setupWin = null;
let quitting = false;
let toldAboutTray = false;
let printer = null;
let printingSince = 0;
let updates = null;
let state = { kind: "starting", text: "" };
let badSince = 0;
let notified = false;

/* printing: the same print helper as Kaapi KOT, inside the app */
const takeLock = () => new Promise((resolve) => {
  const server = createServer();
  server.once("error", () => resolve(null));
  server.listen(LOCK_PORT, "127.0.0.1", () => resolve(server));
});
let lock = null;
let otherPrinter = false;
async function startPrinting() {
  const key = readKey();
  if (!key) {
    setState();
    return;
  }
  lock = lock || await takeLock();
  if (!lock) {
    otherPrinter = true;
    console.log("[app] Kaapi KOT (the separate print program) is printing on this computer, so the app doesn't.");
    setState();
    return;
  }
  try {
    printer = startKeyHelper({ ...DEFAULTS, KOT_PRINT_KEY: key });
    printingSince = Date.now();
    console.log(`[app] ${NAME} ${app.getVersion()} started printing. New orders print by themselves.`);
  } catch (e) {
    console.error(`[app] Printing can't start: ${e.message}`);
  }
  setState();
}

/* what the tray icon, the window title and the notification say about printing */
function currentState() {
  if (!readKey()) return readPrefs().skipPrinting ? { kind: "off", text: "Printing is off on this computer" } : { kind: "nokey", text: "Printing isn't set up on this computer" };
  if (otherPrinter) return { kind: "other", text: "The Kaapi KOT program prints on this computer" };
  if (!printer) return { kind: "problem", text: "⚠ Tickets are NOT printing", detail: `Printing can't start: ${lastProblem || "see the print log"}` };
  if (Date.now() - printingSince < STARTING_FOR) return { kind: "starting", text: "Printing is starting…" };
  if (printer.health().ok) return { kind: "ok", text: "Printing is working" };
  return { kind: "problem", text: "⚠ Tickets are NOT printing", detail: lastProblem || "See the print log." };
}
const cut = (s, n) => s.length > n ? `${s.slice(0, n - 1)}…` : s;
function setState() {
  const next = currentState();
  const changed = next.kind !== state.kind || next.text !== state.text || next.detail !== state.detail;
  state = next;
  if (next.kind === "ok") lastProblem = "";
  if (next.kind === "problem") {
    badSince = badSince || Date.now();
  } else {
    badSince = 0;
    notified = false;
  }
  if (badSince && !notified && Date.now() - badSince >= CHECK_EVERY * 2) {
    notified = true;
    if (Notification.isSupported()) {
      const note = new Notification({ title: "Tickets are NOT printing", body: `${cut(next.detail || "", 180)}
Orders wait and print once it is fixed.`, icon: logo(64) });
      note.on("click", showWindow);
      note.show();
    }
    win?.flashFrame(true);
  }
  if (changed) drawStatus();
}

// the logo, with a red or orange dot when tickets don't print
const logoPath = join(__dirname, "icon.png");
const logo = (size) => nativeImage.createFromPath(logoPath).resize({ width: size, height: size, quality: "best" });
function withDot(size, [r, g, b]) {
  const img = logo(size), { width, height } = img.getSize(), px = Buffer.from(img.toBitmap());
  const rad = Math.round(width * 0.24), cx = width - rad - 1, cy = height - rad - 1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const d = Math.hypot(x - cx, y - cy), i = (y * width + x) * 4;
    if (d <= rad - 1.5) {
      px[i] = b;
      px[i + 1] = g;
      px[i + 2] = r;
      px[i + 3] = 255;
    } else if (d <= rad) {
      px[i] = 255;
      px[i + 1] = 255;
      px[i + 2] = 255;
      px[i + 3] = 255;
    }
  }
  return nativeImage.createFromBitmap(px, { width, height });
}
const DOT = { problem: [220, 38, 38], nokey: [234, 140, 0], starting: null, ok: null, off: null, other: null };
function drawStatus() {
  const dot = DOT[state.kind];
  if (tray) {
    tray.setImage(dot ? withDot(32, dot) : logo(32));
    tray.setToolTip(cut(`${NAME}
${state.text}`, 120));
    tray.setContextMenu(trayMenu());
  }
  if (win) {
    win.setTitle(`${NAME} · ${state.text}${state.kind === "problem" ? " (tray icon by the clock: the reason)" : ""}`);
    win.setOverlayIcon(dot ? withDot(16, dot) : null, dot ? state.text : "");
  }
}
function trayMenu() {
  const hasKey = Boolean(readKey());
  return Menu.buildFromTemplate([
    { label: "Open the dashboard", click: showWindow },
    { type: "separator" },
    { label: state.text, enabled: false },
    ...state.detail ? [{ label: cut(state.detail, 110), enabled: false }] : [],
    { label: hasKey ? "Change the print key…" : "Set up printing…", click: showSetup },
    { label: "Open print log", click: () => shell.openPath(logFile) },
    { type: "separator" },
    ...updates?.ready() ? [{ label: `Restart to update (version ${updates.ready()})`, click: updates.install }] : [{ label: `Version ${app.getVersion()}`, enabled: false }],
    {
      label: "Start with Windows",
      type: "checkbox",
      checked: app.getLoginItemSettings().openAtLogin,
      enabled: app.isPackaged,
      click: (item) => app.setLoginItemSettings({ openAtLogin: item.checked })
    },
    { label: "Quit", click: askToQuit }
  ]);
}
function askToQuit() {
  if (printer) {
    showWindow();
    const choice = dialog.showMessageBoxSync(win, {
      type: "warning",
      title: NAME,
      buttons: ["Keep it running", "Quit"],
      defaultId: 0,
      cancelId: 0,
      message: "Quit Cafe Social Crust?",
      detail: "Tickets and bills won't print on this computer until the app is opened again."
    });
    if (choice !== 1) return;
  }
  quitting = true;
  app.quit();
}
function showWindow() {
  if (!win) return createWindow();
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}
const sameSite = (url) => {
  try {
    return new URL(url).origin === SITE;
  } catch {
    return false;
  }
};
const isOfflinePage = (url) => url.startsWith("file:") && url.includes("DesktopAppOffline.html");

/* the dashboard: the live admin page. Closing the window only hides it, so tickets keep printing */
function createWindow() {
  win = new BrowserWindow({
    width: 1366,
    height: 860,
    minWidth: 900,
    minHeight: 600,
    show: false,
    title: NAME,
    icon: logo(256),
    backgroundColor: "#f7f0e2",
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false }
  });
  win.once("ready-to-show", () => {
    win.maximize();
    win.show();
  });
  win.on("page-title-updated", (e) => e.preventDefault());
  win.on("focus", () => win.flashFrame(false));
  win.on("close", (e) => {
    if (quitting) return;
    e.preventDefault();
    win.hide();
    if (!toldAboutTray && tray) {
      toldAboutTray = true;
      tray.displayBalloon({ iconType: "info", title: `${NAME} is still running`, content: "Tickets keep printing. Open it again from this icon; Quit is in its menu." });
    }
  });
  win.on("closed", () => {
    win = null;
  });
  const wc = win.webContents;
  wc.setWindowOpenHandler(({ url }) => {
    if (!url || url === "about:blank") return { action: "allow", overrideBrowserWindowOptions: { autoHideMenuBar: true, icon: logo(256) } };
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  wc.on("will-navigate", (e, url) => {
    if (sameSite(url) || isOfflinePage(url)) return;
    e.preventDefault();
    if (/^https?:/.test(url)) shell.openExternal(url);
  });
  wc.on("did-fail-load", (_e, code, description, url, mainFrame) => {
    if (!mainFrame || code === -3 || isOfflinePage(url)) return;
    console.warn(`[app] The dashboard can't load (${description}). Trying again.`);
    win.loadFile(join(__dirname, "DesktopAppOffline.html"), { query: { to: sameSite(url) ? url : ADMIN, why: description } });
  });
  wc.on("context-menu", (_e, p) => {
    const items = p.isEditable ? [{ role: "cut" }, { role: "copy" }, { role: "paste" }, { type: "separator" }, { role: "selectAll" }] : p.selectionText ? [{ role: "copy" }] : [];
    if (items.length) Menu.buildFromTemplate(items).popup({ window: win });
  });
  win.loadURL(ADMIN);
  drawStatus();
  return win;
}
const appMenu = () => Menu.buildFromTemplate([
  { label: "View", submenu: [
    { role: "reload", accelerator: "F5" },
    { role: "reload", accelerator: "CmdOrCtrl+R", visible: false },
    { type: "separator" },
    { role: "zoomIn" },
    { role: "zoomIn", accelerator: "CmdOrCtrl+=", visible: false },
    { role: "zoomOut" },
    { role: "resetZoom" },
    { type: "separator" },
    { role: "togglefullscreen" }
  ] },
  { label: "Printing", submenu: [
    { label: "Set up or change the print key…", click: showSetup },
    { label: "Open print log", click: () => shell.openPath(logFile) }
  ] },
  { label: "Help", submenu: [
    { label: "Developer tools", accelerator: "CmdOrCtrl+Shift+I", click: () => BrowserWindow.getFocusedWindow()?.webContents.toggleDevTools() },
    { label: `Version ${app.getVersion()}`, enabled: false }
  ] }
]);

/* the print key window (DesktopAppSetup.html); only that window may call the four handlers below */
function showSetup() {
  if (setupWin) {
    setupWin.show();
    setupWin.focus();
    return;
  }
  setupWin = new BrowserWindow({
    width: 560,
    height: 540,
    resizable: false,
    minimizable: false,
    maximizable: false,
    parent: win?.isVisible() ? win : undefined,
    modal: false,
    title: `${NAME}: printing`,
    icon: logo(256),
    backgroundColor: "#f7f0e2",
    autoHideMenuBar: true,
    show: false,
    webPreferences: { preload: join(__dirname, "DesktopAppSetupPreload.js"), contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  setupWin.setMenu(null);
  setupWin.once("ready-to-show", () => setupWin.show());
  setupWin.on("closed", () => {
    setupWin = null;
  });
  setupWin.loadFile(join(__dirname, "DesktopAppSetup.html"));
}
const fromSetup = (e) => setupWin && e.sender === setupWin.webContents;
const restart = () => {
  quitting = true;
  app.relaunch();
  app.exit(0);
};
ipcMain.handle("desktop-setup-info", (e) => fromSetup(e) ? { hasKey: Boolean(readKey()), state: state.text, site: SITE } : null);
ipcMain.handle("desktop-save-key", async (e, key) => {
  if (!fromSetup(e)) return { ok: false };
  key = String(key || "").trim();
  const { missing } = keyHelperSettings({ ...DEFAULTS, KOT_PRINT_KEY: key });
  if (missing.length) return { ok: false, message: "That isn't a whole print key. It starts with kpk_ and is 68 letters long: copy it again from the admin." };
  await saveKey(key);
  savePrefs({ skipPrinting: false });
  console.log("[app] A print key was saved.");
  if (printer || otherPrinter) {
    setTimeout(restart, 600);
    return { ok: true, restarting: true };
  }
  await startPrinting();
  setTimeout(() => setupWin?.close(), 1200);
  return { ok: true };
});
ipcMain.handle("desktop-skip-printing", (e) => {
  if (!fromSetup(e)) return { ok: false };
  savePrefs({ skipPrinting: true });
  setState();
  drawStatus();
  setupWin?.close();
  return { ok: true };
});
ipcMain.handle("desktop-stop-printing", (e) => {
  if (!fromSetup(e)) return { ok: false };
  rmSync(keyFile, { force: true });
  printKey = "";
  savePrefs({ skipPrinting: true });
  console.log("[app] The print key was removed: this computer no longer prints.");
  setTimeout(restart, 600);
  return { ok: true, restarting: true };
});

// start: printing, the tray icon and the window
app.whenReady().then(async () => {
  app.setAppUserModelId("com.cafesocialcrust.admin");
  Menu.setApplicationMenu(appMenu());
  powerSaveBlocker.start("prevent-app-suspension");
  if (app.isPackaged && !readPrefs().loginItemSet) {
    app.setLoginItemSettings({ openAtLogin: true });
    savePrefs({ loginItemSet: true });
  }
  await loadKey();
  tray = new Tray(logo(32));
  tray.on("click", showWindow);
  createWindow();
  await startPrinting();
  if (!readKey() && !readPrefs().skipPrinting) setTimeout(showSetup, 1500);
  setInterval(setState, CHECK_EVERY);
  if (app.isPackaged) updates = startUpdates({ tried: () => readPrefs().updateTried, setTried: (version) => savePrefs({ updateTried: version }), onReady: drawStatus });
});
app.on("before-quit", () => {
  quitting = true;
});
app.on("window-all-closed", () => {
});
