/* npm run dev: start the site for testing, or just open it if it's already running.
   It uses a local database on this computer (server/local-db) and never the live one, whatever is in .env. */
import { exec } from "node:child_process";
import { createServer } from "vite";
import { API_URL, DB_LINK, SITE_URL, TEST_PASSWORD, TEST_STAFF } from "./local-db/settings.js";
import { startLocal } from "./local-db/start.js";

const url = `${SITE_URL}/`, opens = !process.argv.includes("--no-open");
const asks = (address, key) => fetch(address, { signal: AbortSignal.timeout(3000) }).then((r) => r.json()).then((c) => key in c).catch(() => false);
const [siteRuns, localRuns] = await Promise.all([asks(url + "api/config", "googleClientId"), asks(`${API_URL}/kaapi-local`, "kaapiLocal")]);

if (siteRuns && localRuns) {
  console.log(`\n  Kaapi is already running: ${url}\n  Opening it in your browser.\n`);
  if (opens) exec(process.platform === "win32" ? `start "" ${url}` : process.platform === "darwin" ? `open ${url}` : `xdg-open ${url}`);
} else if (siteRuns) {
  // started before the local database existed, so it may be using the live one: never open that for testing
  console.error(`\n  Another copy of Kaapi is running on ${url} without the local database, so it may be using the LIVE one.\n  Stop it (Ctrl+C in its window), then run npm run dev again.\n`);
  process.exitCode = 1;
} else {
  let local, server;
  try {
    local = await startLocal();
    server = await createServer({ server: { open: opens } });
    await server.listen();
    server.printUrls();
    console.log(`
  LOCAL TEST SITE: its own database on this computer. Nothing here reaches the live site or its orders.
    Admin     ${url}admin.html   (on this computer only)
    Log in    ${TEST_STAFF.map((s) => s.email).join(", ")}
    Password  ${TEST_PASSWORD}   ·   kitchen PIN 1234
    Database  ${DB_LINK}\n`);
  } catch (e) {
    console.error(`\n  The local test site couldn't start: ${e.message}\n`);
    await server?.close().catch(() => {});
    await local?.stop();
    process.exitCode = 1;
  }
}
