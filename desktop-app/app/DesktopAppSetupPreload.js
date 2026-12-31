/* The print key window's only link to the app (DesktopAppSetup.html): save the key, skip printing, or stop it.
   The app checks that each call comes from this window (DesktopAppMain.js). */
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("cafeDesktop", {
  info: () => ipcRenderer.invoke("desktop-setup-info"),
  saveKey: (key) => ipcRenderer.invoke("desktop-save-key", String(key || "")),
  skipPrinting: () => ipcRenderer.invoke("desktop-skip-printing"),
  stopPrinting: () => ipcRenderer.invoke("desktop-stop-printing"),
});
