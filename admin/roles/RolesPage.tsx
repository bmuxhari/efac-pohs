/* Roles & permissions: for each admin page, whether Cashier / Waiter and Kitchen can't see it, can see it,
   or can change things on it. The owner always has full access, and some actions stay owner-only. */
import { useState } from "react";
import { Lock, RotateCcw, Save } from "lucide-react";
import { SectionCard } from "../components/SectionCard";
import { SampleDataBadge } from "../components/StatusPill";
import { DataTable } from "../components/DataTable";
import { AdminButton } from "../components/AdminButton";
import { useAdminToast } from "../components/useAdminToast";
import { PageHeaderActions } from "../layout/PageHeaderActions";
import { ADMIN_PAGES, type AdminPageKey } from "../layout/AdminSidebar";
import { OWNER_ONLY_ACTIONS, sampleStaffStore, type AccessLevel, type RolePermissions } from "../staff/sampleStaffStore";
import styles from "./RolesPage.module.css";

const ACCESS_OPTIONS: { value: AccessLevel; label: string }[] = [
  { value: "none", label: "No access" },
  { value: "see", label: "Can see" },
  { value: "change", label: "Can change" },
];
type EditableRole = keyof RolePermissions;

export function RolesPage() {
  const { staff, permissions } = sampleStaffStore.useValue();
  const [draft, setDraft] = useState<RolePermissions>(permissions);
  const { toast, showToast } = useAdminToast();
  const changedCount = (Object.keys(draft) as EditableRole[])
    .flatMap((role) => ADMIN_PAGES.map((page) => draft[role][page.key] !== permissions[role][page.key]))
    .filter(Boolean).length;
  const peopleIn = (role: string) => staff.filter((person) => person.role === role && person.hasAccess).length;

  function setLevel(role: EditableRole, pageKey: AdminPageKey, level: AccessLevel) {
    setDraft({ ...draft, [role]: { ...draft[role], [pageKey]: level } });
  }
  function save() {
    sampleStaffStore.change((current) => ({ ...current, permissions: draft }));
    showToast(`${changedCount} ${changedCount === 1 ? "change" : "changes"} saved`);
  }

  const accessSelect = (role: EditableRole, roleName: string) => (page: (typeof ADMIN_PAGES)[number]) => (
    <label className={styles["access-select-label"]}>
      <span className="admin-visually-hidden">{roleName} on {page.label}</span>
      <select
        className={`${styles["access-select"]} ${styles[`access-select-${draft[role][page.key]}`]} ${draft[role][page.key] !== permissions[role][page.key] ? styles["access-select-changed"] : ""}`}
        value={draft[role][page.key]}
        onChange={(event) => setLevel(role, page.key, event.target.value as AccessLevel)}
      >
        {ACCESS_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </label>
  );

  return (
    <>
      <PageHeaderActions>
        {changedCount > 0 && <AdminButton variant="secondary" Icon={RotateCcw} onClick={() => setDraft(permissions)}>Undo</AdminButton>}
        <AdminButton Icon={Save} disabled={changedCount === 0} onClick={save}>{changedCount ? `Save ${changedCount} ${changedCount === 1 ? "change" : "changes"}` : "Saved"}</AdminButton>
      </PageHeaderActions>

      <div className={styles["roles-layout"]}>
        <SectionCard
          title="What each role can open"
          subtitle={`Owner: ${peopleIn("owner")} · Cashier / Waiter: ${peopleIn("cashier")} · Kitchen: ${peopleIn("kitchen")} people`}
          badge={<SampleDataBadge />}
        >
          <DataTable
            caption="Access for each role on each admin page"
            rows={[...ADMIN_PAGES]}
            rowKey={(page) => page.key}
            emptyMessage="No pages."
            columns={[
              { key: "page", header: "Page", isMainColumn: true, render: (page) => <span className={styles["page-cell"]}><page.Icon aria-hidden="true" strokeWidth={1.8} /><b>{page.label}</b></span> },
              { key: "owner", header: "Owner", align: "center", render: () => <span className={styles["owner-full-access"]}><Lock aria-hidden="true" strokeWidth={1.8} />Full access</span> },
              { key: "cashier", header: "Cashier / Waiter", align: "center", render: accessSelect("cashier", "Cashier / Waiter") },
              { key: "kitchen", header: "Kitchen", align: "center", render: accessSelect("kitchen", "Kitchen") },
            ]}
          />
        </SectionCard>

        <aside className={styles["owner-only-box"]} aria-labelledby="owner-only-title">
          <h2 id="owner-only-title" className={styles["owner-only-title"]}><Lock aria-hidden="true" strokeWidth={1.8} />Only the owner can</h2>
          <p className={styles["owner-only-text"]}>Even with "Can change", other roles can't do these.</p>
          <ul className={styles["owner-only-list"]}>
            {OWNER_ONLY_ACTIONS.map((action) => <li key={action}>{action}</li>)}
          </ul>
        </aside>
      </div>
      {toast}
    </>
  );
}
