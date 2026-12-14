/* Who is logged in to the admin panel. A Supabase Auth login only opens the admin if that person
   is listed in staff_members and still active; anyone else is logged straight back out. */
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { AuthError } from "@supabase/supabase-js";
import { adminSupabase, ADMIN_SUPABASE_NOT_SET_UP_MESSAGE } from "./adminSupabaseClient";

export type StaffRole = "owner" | "manager" | "cashier" | "kitchen";
export type StaffMember = { userId: string; email: string; fullName: string; role: StaffRole };

/* The logged-in staff member, for any admin page (App.tsx provides it) */
export const StaffMemberContext = createContext<StaffMember | null>(null);
export const useStaffMember = () => useContext(StaffMemberContext);
/* The same rule as the database (supabase/migrations/003): only owners and managers change the menu, offers and rules */
export const canChangeMenu = (staffMember: StaffMember | null) => staffMember?.role === "owner" || staffMember?.role === "manager";
/* Also the database's rule (supabase/migrations/001): customers' names and phone numbers are for owners and managers */
export const canSeeCustomers = canChangeMenu;
/* And 014_order-cancel.sql: only owners and managers cancel an order (with the reason) */
export const canCancelOrders = canChangeMenu;

export type AdminSession =
  | { status: "checking" }                                  // reading a saved login after a reload
  | { status: "logged-out"; notice: string }                // notice: why they were turned away, if they were
  | { status: "logged-in"; staffMember: StaffMember };

type StaffLookup = { staffMember: StaffMember } | { problem: string; shouldLogOut: boolean };

async function findStaffMember(userId: string, email: string): Promise<StaffLookup> {
  const { data, error } = await adminSupabase!
    .from("staff_members")
    .select("full_name, role, is_active")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) return { problem: "We couldn't check your staff access. Please try again.", shouldLogOut: false };
  if (!data) return { problem: "This login isn't on the staff list. Ask the cafe owner to add you.", shouldLogOut: true };
  if (!data.is_active) return { problem: "Your staff login has been turned off. Please ask the cafe owner.", shouldLogOut: true };
  return { staffMember: { userId, email, fullName: data.full_name, role: data.role as StaffRole } };
}

function explainLoginError(error: AuthError): string {
  if (error.code === "invalid_credentials") return "That email or password isn't right. Please check them and try again.";
  if (error.code === "email_not_confirmed") return "This email isn't confirmed yet. Ask the cafe owner to confirm it in Supabase.";
  if (error.status === 429 || error.code === "over_request_rate_limit") return "Too many tries. Please wait a few minutes and try again.";
  if (error.name === "AuthRetryableFetchError" || !error.status) return "We can't reach the server. Check your internet and try again.";
  return "We couldn't log you in. Please try again.";
}

export function useAdminSession() {
  const [session, setSession] = useState<AdminSession>(() =>
    adminSupabase ? { status: "checking" } : { status: "logged-out", notice: "" });

  // Lets a Supabase user in only if they are active staff. Returns the problem, or null when they are in.
  const admitStaffMember = useCallback(async (userId: string, email: string): Promise<string | null> => {
    const result = await findStaffMember(userId, email);
    if ("problem" in result) {
      if (result.shouldLogOut) await adminSupabase!.auth.signOut({ scope: "local" });
      setSession({ status: "logged-out", notice: result.problem });
      return result.problem;
    }
    setSession({ status: "logged-in", staffMember: result.staffMember });
    return null;
  }, []);

  // After a reload: pick up the saved login. Later: notice logging out (here or in another tab) or an expired login.
  useEffect(() => {
    if (!adminSupabase) return;
    let isCurrent = true;
    adminSupabase.auth.getSession().then(({ data }) => {
      if (!isCurrent) return;
      const user = data.session?.user;
      if (user) void admitStaffMember(user.id, user.email ?? "");
      else setSession({ status: "logged-out", notice: "" });
    });
    const { data: { subscription } } = adminSupabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") setSession((current) => (current.status === "logged-out" ? current : { status: "logged-out", notice: "" }));
    });
    return () => { isCurrent = false; subscription.unsubscribe(); };
  }, [admitStaffMember]);

  const logIn = useCallback(async (email: string, password: string): Promise<string | null> => {
    if (!adminSupabase) return ADMIN_SUPABASE_NOT_SET_UP_MESSAGE;
    setSession({ status: "logged-out", notice: "" });
    const { data, error } = await adminSupabase.auth.signInWithPassword({ email, password });
    if (error) return explainLoginError(error);
    return admitStaffMember(data.user.id, data.user.email ?? email);
  }, [admitStaffMember]);

  const logOut = useCallback(async () => {
    if (adminSupabase) await adminSupabase.auth.signOut({ scope: "local" });
    setSession({ status: "logged-out", notice: "" });
  }, []);

  return { session, logIn, logOut };
}
