/* Starts everything local testing needs: the database, the stand-in for Supabase, the starting menu and the test staff. */
import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { hashPassword } from "./auth.js";
import { migrate, startDatabase } from "./database.js";
import { ROOT, TEST_PASSWORD, TEST_STAFF, useLocalSettings } from "./settings.js";
import { startSupabase } from "./supabase.js";

/* the same script that first filled the live menu, pointed at the local database by the settings above */
const seedMenu = () => new Promise((ok, no) => {
  let said = "";
  const child = spawn(process.execPath, [resolve(ROOT, "server/supabase-seed-menu.js")], { cwd: ROOT, env: process.env });
  for (const out of [child.stdout, child.stderr]) out.on("data", (d) => { said += d; });
  child.on("close", (code) => (code ? no(new Error(`The starting menu couldn't be added.\n${said}`)) : ok(console.log("  ✓ starting menu added (from menu-data.js)"))));
});

async function addTestStaff(pool) {
  for (const { role, email, name } of TEST_STAFF) {
    const { rows: [user] } = await pool.query("insert into auth.users (email, encrypted_password, email_confirmed_at) values ($1, $2, now()) on conflict (email) do nothing returning id", [email, hashPassword(TEST_PASSWORD)]);
    if (user) await pool.query("insert into public.staff_members (user_id, full_name, role) values ($1, $2, $3)", [user.id, name, role]);
  }
}

export async function startLocal() {
  const keys = useLocalSettings(), stopDatabase = await startDatabase();
  let supabase;
  try {
    // 031 adds dishes to sections of the menu, so the starting menu has to be there by then
    await migrate({
      "031_todays-special.sql": async () => { supabase = await startSupabase(keys); await seedMenu(); await addTestStaff(supabase.pool); },
      // 035 adds the café's real printer: here it gets an address nobody has, and is switched off
      "036_bill-service-charge.sql": () => supabase.pool.query("update public.kot_printers set ip = '10.255.255.1', is_on = false"),
    });
    supabase ??= await startSupabase(keys);
    supabase.readAgain();
  } catch (e) { await supabase?.stop(); await stopDatabase(); throw e; }
  return { stop: async () => { await supabase.stop(); await stopDatabase(); } };
}
