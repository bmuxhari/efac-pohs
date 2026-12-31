/* npm run build:desktop-app: makes desktop-app/out/Cafe-Social-Crust-Setup-<version>.exe, the installer for the café computer,
   and latest.yml, which tells installed apps about it. GitHub does this by itself (.github/workflows/desktop-app.yml) when
   "version" in package.json here is raised and pushed to main, and puts both on the Releases page.
   By hand: Windows, "npm install" in this folder first. Smart App Control (Windows Security) has to be off: it blocks the build.
   Only the public addresses in public-settings.json are built in, the same ones every visitor's browser gets from the website.
   The print key is typed into the app on the café computer.
   Keep the appId and the names: they make a new version replace the older app, and keep its print key and login. */
import { build } from "esbuild";
import { build as makeInstaller } from "electron-builder";
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url)), out = join(here, "out"), bundle = join(out, "app");
const info = JSON.parse(readFileSync(join(here, "package.json"), "utf8"));

if (process.platform !== "win32") throw new Error("Build the desktop app on Windows.");
const defaults = JSON.parse(readFileSync(join(here, "public-settings.json"), "utf8"));
// the public key only: a secret one must never be built into a program that leaves this computer
const jwtRole = (key) => { try { return JSON.parse(Buffer.from(key.split(".")[1], "base64url").toString()).role; } catch { return ""; } };
if (/^sb_secret_/.test(defaults.SUPABASE_PUBLISHABLE_KEY) || jwtRole(defaults.SUPABASE_PUBLISHABLE_KEY) === "service_role") {
  throw new Error("SUPABASE_PUBLISHABLE_KEY in public-settings.json is a secret key. Put the publishable (public) key there.");
}

// 1. the app and the print helper in one file, with its two pages and the logo
rmSync(out, { recursive: true, force: true });
mkdirSync(bundle, { recursive: true });
await build({
  entryPoints: [join(here, "app", "DesktopAppMain.js")], outfile: join(bundle, "main.cjs"), bundle: true, platform: "node", format: "cjs",
  target: "node22", external: ["electron"], define: { __CAFE_DEFAULTS__: JSON.stringify(defaults) }, logLevel: "warning", legalComments: "none",
});
for (const file of ["DesktopAppOffline.html", "DesktopAppSetup.html", "DesktopAppSetupPreload.js", "icon.png"]) copyFileSync(join(here, "app", file), join(bundle, file));
const { name, productName, version, description, author } = info;
writeFileSync(join(bundle, "package.json"), JSON.stringify({ name, productName, version, description, author, main: "main.cjs" }, null, 2));

// 2. the installer: one click, for this Windows user, no administrator needed
await makeInstaller({
  projectDir: bundle, publish: "never",
  config: {
    appId: "com.cafesocialcrust.admin", productName, copyright: author, electronVersion: info.devDependencies.electron, npmRebuild: false,
    publish: { provider: "github", owner: "bmuxhari", repo: "efac-pohs" }, // where installed apps look for a new version
    directories: { output: out }, files: ["**/*"], asar: true,
    win: { target: [{ target: "nsis", arch: ["x64"] }], icon: join(bundle, "icon.png") },
    nsis: { oneClick: true, perMachine: false, artifactName: "Cafe-Social-Crust-Setup-${version}.${ext}", shortcutName: productName },
  },
});
rmSync(bundle, { recursive: true, force: true });
console.log(`\n  Done: ${join(out, `Cafe-Social-Crust-Setup-${version}.exe`)}\n  Copy it to the café computer and open it. It replaces the older app and keeps the print key.\n`);
