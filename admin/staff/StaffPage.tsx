/* Staff: who can log in to this admin, with which role. Add people, change their role,
   turn their access off (e.g. when they leave) or remove them. */
import { useState } from "react";
import { ChefHat, Crown, KeyRound, Pencil, Plus, ShieldOff, Trash2, UserRoundCheck, UsersRound } from "lucide-react";
import { StatCard, StatCardRow } from "../components/StatCard";
import { SectionCard } from "../components/SectionCard";
import { FilterPills } from "../components/FilterPills";
import { SampleDataBadge, StatusPill } from "../components/StatusPill";
import { DataTable } from "../components/DataTable";
import { RowActionsMenu } from "../components/RowActionsMenu";
import { AdminButton } from "../components/AdminButton";
import { AdminModal, FormField, ModalSection, formInputClass, formTwoColumnClass } from "../components/AdminModal";
import { useAdminToast } from "../components/useAdminToast";
import { PageHeaderActions } from "../layout/PageHeaderActions";
import { dayAndTime } from "../sample-data/sampleCafeHistory";
import { STAFF_ROLES, roleLabel, sampleStaffStore, type StaffMember, type StaffRole } from "./sampleStaffStore";
import styles from "./StaffPage.module.css";

type FilterKey = "all" | StaffRole | "off";
const ROLE_TONE: Record<StaffRole, "green" | "sage" | "orange"> = { owner: "green", cashier: "sage", kitchen: "orange" };
const formatPhone = (phone: string) => `+91 ${phone.slice(0, 5)} ${phone.slice(5)}`;

export function StaffPage({ searchText }: { searchText: string }) {
  const { staff } = sampleStaffStore.useValue();
  const [activeFilter, setActiveFilter] = useState<FilterKey>("all");
  const [personBeingEdited, setPersonBeingEdited] = useState<StaffMember | "new" | null>(null);
  const [personToRemove, setPersonToRemove] = useState<StaffMember | null>(null);
  const { toast, showToast } = useAdminToast();

  const words = searchText.trim().toLowerCase();
  const matchesFilter = (person: StaffMember) => (activeFilter === "all" ? true : activeFilter === "off" ? !person.hasAccess : person.role === activeFilter && person.hasAccess);
  const visibleStaff = staff
    .filter(matchesFilter)
    .filter((person) => !words || person.name.toLowerCase().includes(words) || person.email.toLowerCase().includes(words) || person.phone.includes(words))
    .sort((a, b) => Number(b.hasAccess) - Number(a.hasAccess) || STAFF_ROLES.findIndex((role) => role.key === a.role) - STAFF_ROLES.findIndex((role) => role.key === b.role));
  const countRole = (role: StaffRole) => staff.filter((person) => person.role === role && person.hasAccess).length;

  function changeStaff(update: (people: StaffMember[]) => StaffMember[]) {
    sampleStaffStore.change((current) => ({ ...current, staff: update(current.staff) }));
  }
  function savePerson(person: StaffMember) {
    const isNew = personBeingEdited === "new";
    changeStaff((people) => (isNew ? [...people, person] : people.map((candidate) => (candidate.id === person.id ? person : candidate))));
    setPersonBeingEdited(null);
    showToast(isNew ? `${person.name} added as ${roleLabel(person.role)}` : `${person.name} saved`);
  }
  function setAccess(person: StaffMember, hasAccess: boolean) {
    changeStaff((people) => people.map((candidate) => (candidate.id === person.id ? { ...candidate, hasAccess } : candidate)));
    showToast(hasAccess ? `${person.name} can log in again` : `${person.name} can't log in any more`);
  }

  return (
    <>
      <PageHeaderActions>
        <AdminButton Icon={Plus} onClick={() => setPersonBeingEdited("new")}>Add staff</AdminButton>
      </PageHeaderActions>

      <StatCardRow>
        <StatCard label="Staff with access" value={staff.filter((person) => person.hasAccess).length} Icon={UsersRound} note={`${staff.filter((person) => !person.hasAccess).length} turned off`} />
        <StatCard label="Owners" value={countRole("owner")} Icon={Crown} note="Full access" />
        <StatCard label="Cashiers & waiters" value={countRole("cashier")} Icon={UserRoundCheck} note="Orders, tables, bills" />
        <StatCard label="Kitchen" value={countRole("kitchen")} Icon={ChefHat} note="Live orders only" />
      </StatCardRow>

      <SectionCard
        title="Everyone who can log in"
        subtitle="Each person logs in with their own email. Roles & permissions decides what each role sees."
        badge={<SampleDataBadge />}
        tools={
          <FilterPills
            groupLabel="Show staff"
            activeKey={activeFilter}
            onChange={setActiveFilter}
            options={[
              { key: "all", label: "All", count: staff.length },
              { key: "owner", label: "Owner", count: countRole("owner") },
              { key: "cashier", label: "Cashier / Waiter", count: countRole("cashier") },
              { key: "kitchen", label: "Kitchen", count: countRole("kitchen") },
              { key: "off", label: "Access off", count: staff.filter((person) => !person.hasAccess).length },
            ]}
          />
        }
      >
        <DataTable
          caption="Staff"
          rows={visibleStaff}
          rowKey={(person) => person.id}
          emptyMessage={words ? `No staff match "${searchText.trim()}".` : "No staff here."}
          columns={[
            {
              key: "name", header: "Name", isMainColumn: true, render: (person) => (
                <span className={styles["person-cell"]}>
                  <span className={styles["person-initial"]} aria-hidden="true">{person.name[0]}</span>
                  <span className={styles["person-text"]}>
                    <b>{person.name}{person.isYou ? " (you)" : ""}</b>
                    <small>{person.email}</small>
                    {person.phone && <small>{formatPhone(person.phone)}</small>}
                  </span>
                </span>
              ),
            },
            { key: "role", header: "Role", align: "center", render: (person) => <StatusPill tone={ROLE_TONE[person.role]}>{roleLabel(person.role)}</StatusPill> },
            { key: "access", header: "Access", align: "center", render: (person) => (person.hasAccess ? <StatusPill tone="sage">Can log in</StatusPill> : <StatusPill tone="grey">Off</StatusPill>) },
            { key: "last", header: "Last login", render: (person) => (person.lastLogin ? dayAndTime(person.lastLogin) : "Never") },
            {
              key: "actions", header: "", render: (person) => (
                <RowActionsMenu
                  menuLabel={`${person.name} actions`}
                  actions={[
                    { label: "Edit", Icon: Pencil, onSelect: () => setPersonBeingEdited(person) },
                    { label: "Turn access off", Icon: ShieldOff, isHidden: !person.hasAccess || person.isYou, onSelect: () => setAccess(person, false) },
                    { label: "Turn access on", Icon: KeyRound, isHidden: person.hasAccess, onSelect: () => setAccess(person, true) },
                    { label: "Remove", Icon: Trash2, isDanger: true, isHidden: person.isYou, onSelect: () => setPersonToRemove(person) },
                  ]}
                />
              ),
            },
          ]}
        />
      </SectionCard>

      {personBeingEdited && (
        <StaffModal
          person={personBeingEdited === "new" ? null : personBeingEdited}
          otherEmails={staff.filter((person) => personBeingEdited === "new" || person.id !== personBeingEdited.id).map((person) => person.email.toLowerCase())}
          onSave={savePerson}
          onClose={() => setPersonBeingEdited(null)}
        />
      )}
      {personToRemove && (
        <AdminModal
          title={`Remove ${personToRemove.name}?`}
          subtitle="They can't log in any more and leave this list."
          onClose={() => setPersonToRemove(null)}
          footer={
            <>
              <AdminButton variant="secondary" onClick={() => setPersonToRemove(null)}>Cancel</AdminButton>
              <AdminButton variant="danger" onClick={() => { changeStaff((people) => people.filter((person) => person.id !== personToRemove.id)); showToast(`${personToRemove.name} removed`); setPersonToRemove(null); }}>Remove</AdminButton>
            </>
          }
        >
          <p>If they might come back, use <b>Turn access off</b> instead.</p>
        </AdminModal>
      )}
      {toast}
    </>
  );
}

function StaffModal({ person, otherEmails, onSave, onClose }: { person: StaffMember | null; otherEmails: string[]; onSave: (person: StaffMember) => void; onClose: () => void }) {
  const [name, setName] = useState(person?.name ?? "");
  const [email, setEmail] = useState(person?.email ?? "");
  const [phone, setPhone] = useState(person?.phone ?? "");
  const [role, setRole] = useState<StaffRole>(person?.role ?? "cashier");
  const [errors, setErrors] = useState<Partial<Record<"name" | "email" | "phone", string>>>({});

  function save() {
    const nextErrors: typeof errors = {};
    if (!name.trim()) nextErrors.name = "Enter their name.";
    if (!email.trim()) nextErrors.email = "Enter their email. They log in with it.";
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) nextErrors.email = "That email doesn't look right. Please check it.";
    else if (otherEmails.includes(email.trim().toLowerCase())) nextErrors.email = "Someone already uses this email.";
    if (phone && !/^[6-9]\d{9}$/.test(phone)) nextErrors.phone = "Enter a 10-digit mobile number, or leave it empty.";
    setErrors(nextErrors);
    const firstError = (["name", "email", "phone"] as const).find((field) => nextErrors[field]);
    if (firstError) { document.getElementById(`staff-${firstError}`)?.focus(); return; }
    onSave({
      id: person?.id ?? `staff-${Date.now()}`, name: name.trim(), email: email.trim(), phone, role: person?.isYou ? "owner" : role,
      hasAccess: person?.hasAccess ?? true, lastLogin: person?.lastLogin ?? null, isYou: person?.isYou,
    });
  }

  return (
    <AdminModal
      title={person ? `Edit ${person.name}` : "Add staff"}
      onClose={onClose}
      onSubmit={save}
      footer={<><AdminButton variant="secondary" onClick={onClose}>Cancel</AdminButton><AdminButton type="submit">{person ? "Save changes" : "Add staff"}</AdminButton></>}
    >
      <ModalSection number={1} title="Their details">
        <FormField label="Name" htmlFor="staff-name" error={errors.name}>
          <input id="staff-name" className={formInputClass} value={name} onChange={(event) => setName(event.target.value)} aria-invalid={Boolean(errors.name)} autoComplete="off" maxLength={60} />
        </FormField>
        <div className={formTwoColumnClass}>
          <FormField label="Email" htmlFor="staff-email" error={errors.email} hint="They log in with this.">
            <input id="staff-email" type="email" className={formInputClass} value={email} onChange={(event) => setEmail(event.target.value)} aria-invalid={Boolean(errors.email)} autoComplete="off" />
          </FormField>
          <FormField label="Mobile (optional)" htmlFor="staff-phone" error={errors.phone}>
            <input id="staff-phone" className={formInputClass} inputMode="numeric" value={phone} onChange={(event) => setPhone(event.target.value.replace(/[^\d]/g, "").slice(-10))} aria-invalid={Boolean(errors.phone)} autoComplete="off" />
          </FormField>
        </div>
      </ModalSection>

      <ModalSection number={2} title="Role" note={person?.isYou ? "You are the owner. Another owner can change your role." : undefined}>
        <div className={styles["role-choice-list"]} role="radiogroup" aria-label="Role">
          {STAFF_ROLES.map((option) => (
            <label key={option.key} className={`${styles["role-choice"]} ${role === option.key ? styles["role-choice-selected"] : ""}`}>
              <input type="radio" name="staff-role" value={option.key} checked={role === option.key} disabled={person?.isYou} onChange={() => setRole(option.key)} />
              <span><b>{option.label}</b><small>{option.description}</small></span>
            </label>
          ))}
        </div>
      </ModalSection>

      {!person && (
        <ModalSection number={3} title="Login" note="When Supabase is connected, they get an email to set their own password. Until then this is a sample." />
      )}
    </AdminModal>
  );
}
