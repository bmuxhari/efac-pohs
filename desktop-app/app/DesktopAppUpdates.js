/* New versions of the desktop app, by themselves: it looks at the project's Releases page on GitHub when it opens and every
   4 hours, and downloads a newer version in the background. The new version is put in
     - right after the app opens (the computer was just switched on), before service: the app closes and opens again by itself;
     - or when the app is quit, or from the tray (Restart to update).
   Never in the middle of the day by itself. Tickets ordered during the restart wait and print after it.
   Each version is tried once by itself after opening; if that didn't work, only the tray or Quit tries it again.
   The releases are made by .github/workflows/desktop-app.yml. */
import { autoUpdater } from "electron-updater";

const LOOK_EVERY = 4 * 3600_000;
const JUST_OPENED = 2 * 60_000;

/* tried / setTried: the version already tried by itself. onReady(version): it waits for a restart. Returns { ready(), install() } */
export function startUpdates({ tried, setTried, onReady, openedAt = Date.now() }) {
  let ready = null;
  autoUpdater.logger = null; // only the lines below go to the print log
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  const install = () => autoUpdater.quitAndInstall(true, true); // no questions, and open again after
  autoUpdater.on("update-available", ({ version }) => { if (version !== ready) console.log(`[app] Version ${version} is out. Downloading it.`); });
  autoUpdater.on("update-downloaded", ({ version }) => {
    if (version === ready) return;
    ready = version;
    if (Date.now() - openedAt < JUST_OPENED && tried() !== version) {
      setTried(version);
      console.log(`[app] Updating to version ${version}. The app opens again by itself.`);
      return install();
    }
    console.log(`[app] Version ${version} is ready. It is put in when the app is next opened or quit, or from the tray: Restart to update.`);
    onReady(version);
  });
  let problem = "";
  autoUpdater.on("error", (e) => { // no internet, mostly: tried again later, and printing carries on
    const text = String(e?.message || e).split("\n")[0].slice(0, 200);
    if (text !== problem) console.warn(`[app] Can't check for a new version: ${text}`);
    problem = text;
  });
  const look = () => autoUpdater.checkForUpdates().catch(() => {}); // said by "error" above
  look();
  setInterval(look, LOOK_EVERY);
  return { ready: () => ready, install };
}
