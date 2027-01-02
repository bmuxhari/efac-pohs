/* npm run local:sql -- "select …"      runs SQL on the local database (or a file: npm run local:sql -- some-file.sql)
   npm run local:reset                  deletes the local database, so npm run dev starts again from a fresh one
   Neither can reach the live database: they only know the local one. */
import { existsSync, readFileSync, rmSync } from "node:fs";
import { createConnection } from "node:net";
import pg from "pg";
import { startDatabase, stopLeftBehind } from "./database.js";
import { API_PORT, DB, DB_PORT, LOCAL_DIR } from "./settings.js";

const [command, ...words] = process.argv.slice(2), text = words.join(" ").trim();
const say = (message) => { console.error(`\n  ${message}\n`); process.exitCode = 1; };

if (command === "reset") {
  const answers = (port) => new Promise((ok) => { const s = createConnection(port, "127.0.0.1"); s.once("connect", () => { s.destroy(); ok(true); }).once("error", () => ok(false)); });
  if (await answers(API_PORT)) say("The local database is running. Stop npm run dev first (Ctrl+C in its window), then try again.");
  else {
    if (await answers(DB_PORT)) await stopLeftBehind();
    rmSync(LOCAL_DIR, { recursive: true, force: true }); console.log("\n  The local database is deleted. npm run dev makes a new one.\n");
  }
} else if (command === "sql" && text) {
  if (!existsSync(LOCAL_DIR)) say("There is no local database yet. Run npm run dev first.");
  else {
    const stop = await startDatabase(), client = new pg.Client(DB);
    try {
      await client.connect();
      const answers = [await client.query(/\.sql$/i.test(text) ? readFileSync(text, "utf8") : text)].flat();
      for (const { rows, rowCount, command: did } of answers) { if (rows.length) console.table(rows); else if (rowCount !== null) console.log(`  ${did}: ${rowCount} rows`); }
    } catch (e) { say(e.message); } finally { await client.end().catch(() => {}); await stop(); }
  }
} else say('Use: npm run local:sql -- "select * from menu_items limit 5"');
