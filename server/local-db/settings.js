/* Local testing (npm run dev): where the local database lives, and the settings that keep it apart from the live one.
   Everything is under data/local, which git ignores and the website never serves. */
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

export const ROOT = fileURLToPath(new URL("../../", import.meta.url));
export const LOCAL_DIR = resolve(ROOT, "data/local");
export const SITE_PORT = 5180, API_PORT = 5181, DB_PORT = 5182;
export const SITE_URL = `http://localhost:${SITE_PORT}`, API_URL = `http://127.0.0.1:${API_PORT}`;
export const DB = { host: "127.0.0.1", port: DB_PORT, user: "postgres", password: "postgres", database: "kaapi_local" };
export const DB_LINK = `postgresql://${DB.user}:${DB.password}@${DB.host}:${DB.port}/${DB.database}`;
export const TEST_PASSWORD = "kaapi-local-1";
export const TEST_STAFF = ["owner", "manager", "cashier", "kitchen"].map((role) => ({ role, email: `${role}@kaapi.local`, name: `Test ${role}` }));

/* Made on this computer the first time; they open nothing but the local database */
export function localKeys() {
  const file = resolve(LOCAL_DIR, "keys.json");
  if (!existsSync(file)) {
    mkdirSync(LOCAL_DIR, { recursive: true });
    const key = () => randomBytes(24).toString("hex");
    writeFileSync(file, JSON.stringify({ publishable: `sb_publishable_local_${key()}`, secret: `sb_secret_local_${key()}`, jwt: key() }, null, 2));
  }
  return JSON.parse(readFileSync(file, "utf8"));
}

/* Switches this program to the local database. Every setting in .env is blanked first (a value already set, even an empty
   one, is never replaced by .env), so a live key, the café's printer or an alert key added later can't slip in.
   Only the Google login's public Client ID is kept: it says who a customer is, and holds no café data. */
const KEPT = ["GOOGLE_CLIENT_ID"];
const ALWAYS_BLANK = ["KOT_PRINTER_IP", "KOT_PRINTING", "KOT_PRINT_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT", "KITCHEN_PIN", "VERCEL"];
export function useLocalSettings() {
  const envFile = resolve(ROOT, ".env"), keys = localKeys();
  const inFile = existsSync(envFile) ? Object.keys(parseEnv(readFileSync(envFile, "utf8"))) : [];
  for (const name of [...inFile, ...ALWAYS_BLANK]) if (!KEPT.includes(name)) process.env[name] = "";
  Object.assign(process.env, {
    KAAPI_LOCAL: "on",
    SUPABASE_URL: API_URL, SUPABASE_SECRET_KEY: keys.secret,
    VITE_SUPABASE_URL: API_URL, VITE_SUPABASE_PUBLISHABLE_KEY: keys.publishable,
    SITE_URL, VITE_SITE_URL: SITE_URL,
    PUSH_KEYS_FILE: resolve(LOCAL_DIR, "push-keys.json"),
  });
  return keys;
}
