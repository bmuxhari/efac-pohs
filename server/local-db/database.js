/* The local PostgreSQL (the embedded-postgres package): starts it, makes the database the first time, and runs the files
   in supabase/migrations it hasn't had yet, in order. */
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { resolve } from "node:path";
import { promisify } from "node:util";
import EmbeddedPostgres from "embedded-postgres";
import pg from "pg";
import { DB, LOCAL_DIR, ROOT } from "./settings.js";

const DIR = resolve(LOCAL_DIR, "db"), MIGRATIONS = resolve(ROOT, "supabase/migrations");

async function ask(sql, values, database = DB.database) {
  const client = new pg.Client({ ...DB, database, connectionTimeoutMillis: 5000 });
  client.on("error", () => {});
  await client.connect();
  try { return (await client.query(sql, values)).rows; } finally { await client.end(); }
}

/* Gives back stop(). A local database that is running already (another window, or one left behind) is used as it is */
export async function startDatabase() {
  const running = await ask("show data_directory", [], "postgres").catch((e) => (e.code === "ECONNREFUSED" ? null : Promise.reject(e)));
  if (running) {
    if (realpathSync(running[0].data_directory).toLowerCase() !== realpathSync(DIR).toLowerCase()) throw new Error(`Port ${DB.port} is used by another database.`);
    return async () => {};
  }
  const log = [];
  const server = new EmbeddedPostgres({
    databaseDir: DIR, port: DB.port, user: DB.user, password: DB.password, authMethod: "scram-sha-256", persistent: true, autoRehydrateSymlinks: true,
    initdbFlags: ["--encoding=UTF8", "--locale=C"], // without these Windows picks an encoding that has no ₹
    postgresFlags: ["-c", "listen_addresses=127.0.0.1", "-c", "timezone=UTC"], // this computer only; UTC as in Supabase
    onLog: (line) => { log.push(String(line)); if (log.length > 50) log.shift(); }, onError: (e) => log.push(String(e)),
  });
  try {
    if (!existsSync(resolve(DIR, "PG_VERSION"))) { console.log("\n  Making the local database (only the first time)…"); await server.initialise(); }
    await server.start();
  } catch (e) { throw new Error(`The local database couldn't start. ${e?.message || ""}\n${log.join("").trim()}`); }
  return async () => { await ask("checkpoint", [], "postgres").catch(() => {}); await server.stop(); };
}

/* Stops a local database left running by a window that was closed suddenly (only the one in our own folder) */
export async function stopLeftBehind() {
  const { pg_ctl } = await import(`@embedded-postgres/${{ win32: "windows" }[process.platform] || process.platform}-${process.arch}`);
  await promisify(execFile)(pg_ctl, ["stop", "-D", DIR, "-m", "fast"]);
}

/* before: { "031_….sql": something to do just before that file } */
export async function migrate(before = {}) {
  const made = await ask("select 1 from pg_database where datname = $1", [DB.database], "postgres");
  if (!made.length) await ask(`create database ${DB.database}`, [], "postgres");
  const [{ ready }] = await ask("select to_regclass('local_dev.migrations') is not null as ready");
  if (!ready) await ask(readFileSync(new URL("./bootstrap.sql", import.meta.url), "utf8"));

  const had = new Map((await ask("select name, hash from local_dev.migrations")).map((m) => [m.name, m.hash]));
  const files = readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort(), changed = [];
  let count = 0;
  for (const name of files) {
    const sql = readFileSync(resolve(MIGRATIONS, name), "utf8"), hash = createHash("sha256").update(sql.replace(/\r\n/g, "\n")).digest("hex");
    if (had.has(name)) { if (had.get(name) !== hash) changed.push(name); continue; }
    await before[name]?.();
    try { await ask(sql); } catch (e) { throw new Error(`supabase/migrations/${name} didn't work: ${e.message}${e.hint ? ` (${e.hint})` : ""}`); }
    await ask("insert into local_dev.migrations (name, hash) values ($1, $2)", [name, hash]);
    count++;
  }
  if (count) console.log(`  ✓ ${count} ${count === 1 ? "migration" : "migrations"} run on the local database`);
  if (changed.length) console.warn(`  ! Edited since the local database had them, and not run again: ${changed.join(", ")}\n    To run one again: npm run local:sql -- supabase/migrations/<file>. To start over: npm run local:reset`);
}
