/* Real data for Roles & permissions: which admin pages each role can open (role_page_access,
   023_staff-settings-refunds.sql). Everyone on the staff can read it; only the owner can change it.
   What each role can CHANGE is set by the database's own rules, so it is shown, not edited, here. */
import { adminRead, adminSave, AdminRequestError, needAdminSupabase } from "../supabase/adminSupabaseRequests";
import type { AdminPageKey } from "../layout/AdminSidebar";

export type ListedRole = "manager" | "cashier" | "kitchen";
export const LISTED_ROLES: { key: ListedRole; label: string }[] = [
  { key: "manager", label: "Manager" }, { key: "cashier", label: "Cashier / Waiter" }, { key: "kitchen", label: "Kitchen" },
];
export type PageAccess = Record<ListedRole, Partial<Record<AdminPageKey, boolean>>>;
export type RolesData = { access: PageAccess; peopleInRole: Record<string, number> };

const NOT_SET_UP = "Roles & permissions isn't set up yet. Run supabase/migrations/023_staff-settings-refunds.sql in the Supabase SQL Editor.";

export async function readRoles(): Promise<RolesData> {
  const supabase = needAdminSupabase();
  const [rows, staff] = await Promise.all([
    supabase.from("role_page_access").select("role, page, can_see"),
    adminRead(supabase.from("staff_members").select("role, is_active")),
  ]);
  if (rows.error) throw new AdminRequestError(/role_page_access/.test(rows.error.message) ? NOT_SET_UP : "We couldn't load the roles. Please try again.");
  const access: PageAccess = { manager: {}, cashier: {}, kitchen: {} };
  for (const row of rows.data as { role: ListedRole; page: AdminPageKey; can_see: boolean }[]) access[row.role][row.page] = row.can_see;
  const peopleInRole: Record<string, number> = {};
  for (const person of staff as { role: string; is_active: boolean }[]) if (person.is_active) peopleInRole[person.role] = (peopleInRole[person.role] ?? 0) + 1;
  return { access, peopleInRole };
}

/* Saves the changed cells only */
export async function saveRoles(changes: { role: ListedRole; page: AdminPageKey; canSee: boolean }[]) {
  const supabase = needAdminSupabase();
  for (const change of changes) {
    await adminSave(
      supabase.from("role_page_access").update({ can_see: change.canSee }).eq("role", change.role).eq("page", change.page).select("role"),
      { mustChangeRows: true },
    );
  }
}
