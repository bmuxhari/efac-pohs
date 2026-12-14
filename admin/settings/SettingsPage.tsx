/* Settings: the cafe's details shown on the customer site, how many tables have QR links,
   and the PIN for her kitchen screen (kitchen.html). The real PIN stays in the server settings and is never shown. */
import { useState } from "react";
import { Save } from "lucide-react";
import { TABLES } from "../../menu-data.js";
import { SectionCard } from "../components/SectionCard";
import { SampleDataBadge } from "../components/StatusPill";
import { AdminButton } from "../components/AdminButton";
import { FormField, ModalSection, formInputClass, formTwoColumnClass } from "../components/AdminModal";
import { useAdminToast } from "../components/useAdminToast";
import { ToggleSwitch } from "../components/ToggleSwitch";
import { useStaffMember } from "../supabase/useAdminSession";
import { adminRead, adminSave, needAdminSupabase, problemMessage } from "../supabase/adminSupabaseRequests";
import { useSupabaseData } from "../supabase/useSupabaseData";
import { PageHeaderActions } from "../layout/PageHeaderActions";
import { createSampleStore } from "../sample-data/sampleStore";
import styles from "./SettingsPage.module.css";

type CafeSettings = { cafeName: string; phone: string; address: string; mapsLink: string; tableCount: number };

// Starts from what her site shows today (index.html footer and menu-data.js)
const sampleSettingsStore = createSampleStore((): CafeSettings => ({
  cafeName: "Social Crust",
  phone: "8792854522",
  address: "82, 2nd Cross, 1st Block, Narayana Nagar, Bengaluru 560062",
  mapsLink: "https://maps.app.goo.gl/WkQ632rBfVDWKiFC6",
  tableCount: TABLES,
}));

/* Website ordering, from Supabase (cafe_settings.web_ordering, 022_qr-ordering.sql).
   On: anyone can order on the website. Off: the website shows the menu and order history only, and orders come from the
   QR stickers on the tables (each carries its table's code). Only the owner can switch it; the site follows within 30 seconds. */
async function readWebOrdering() {
  const row = await adminRead(needAdminSupabase().from("cafe_settings").select("web_ordering").maybeSingle());
  return (row as { web_ordering?: boolean } | null)?.web_ordering !== false;
}
async function saveWebOrdering(isOn: boolean) {
  await adminSave(needAdminSupabase().from("cafe_settings").update({ web_ordering: isOn }).eq("id", true).select("id"), { mustChangeRows: true });
}

function WebOrderingCard({ showToast }: { showToast: ReturnType<typeof useAdminToast>["showToast"] }) {
  const { state, reload } = useSupabaseData(readWebOrdering);
  const isOwner = useStaffMember()?.role === "owner";
  const [isSaving, setIsSaving] = useState(false);
  async function change(isOn: boolean) {
    setIsSaving(true);
    try {
      await saveWebOrdering(isOn);
      await reload();
      showToast(isOn ? "Website ordering is on" : "Website ordering is off. Orders come from the table QR codes.");
    } catch (problem) {
      showToast(problemMessage(problem), "error");
    } finally {
      setIsSaving(false);
    }
  }
  const isOn = state.status === "ready" && state.data;
  const subtitle = state.status === "loading" ? "Loading…"
    : state.status === "problem" ? `We couldn't load this. ${state.message}`
    : isOn ? "On: anyone can order on the website and choose a table. Print the new QR stickers (Tables page) before you turn it off."
    : "Off: the website shows the menu and order history. Customers order by scanning the QR on their table.";
  return (
    <SectionCard
      title="Website ordering"
      subtitle={`${subtitle}${isOwner ? "" : " Only the owner can switch this."}`}
      tools={state.status === "ready" && (
        <ToggleSwitch isOn={state.data} label="Website ordering" onText="On" offText="Off" isDisabled={!isOwner || isSaving} onChange={(next) => void change(next)} />
      )}
    >
      {null}
    </SectionCard>
  );
}

type FieldKey = "cafeName" | "phone" | "address" | "mapsLink" | "tableCount" | "newPin" | "confirmPin";

export function SettingsPage() {
  const saved = sampleSettingsStore.useValue();
  const [cafeName, setCafeName] = useState(saved.cafeName);
  const [phone, setPhone] = useState(saved.phone);
  const [address, setAddress] = useState(saved.address);
  const [mapsLink, setMapsLink] = useState(saved.mapsLink);
  const [tableCountText, setTableCountText] = useState(String(saved.tableCount));
  const [newPin, setNewPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [errors, setErrors] = useState<Partial<Record<FieldKey, string>>>({});
  const { toast, showToast } = useAdminToast();

  const hasChanges = cafeName !== saved.cafeName || phone !== saved.phone || address !== saved.address || mapsLink !== saved.mapsLink
    || tableCountText !== String(saved.tableCount) || newPin !== "" || confirmPin !== "";

  function save() {
    const tableCount = Number(tableCountText);
    const nextErrors: typeof errors = {};
    if (!cafeName.trim()) nextErrors.cafeName = "Enter the cafe's name.";
    if (!/^[6-9]\d{9}$/.test(phone)) nextErrors.phone = "Enter a 10-digit mobile number.";
    if (!address.trim()) nextErrors.address = "Enter the address.";
    if (mapsLink && !/^https:\/\/\S+$/.test(mapsLink.trim())) nextErrors.mapsLink = "Paste the full link, starting with https://";
    if (!Number.isInteger(tableCount) || tableCount < 1 || tableCount > 60) nextErrors.tableCount = "Enter a number from 1 to 60.";
    if (newPin || confirmPin) {
      if (!/^\d{4,6}$/.test(newPin)) nextErrors.newPin = "Use 4 to 6 numbers.";
      else if (newPin !== confirmPin) nextErrors.confirmPin = "The two PINs don't match.";
    }
    setErrors(nextErrors);
    const firstError = (["cafeName", "phone", "address", "mapsLink", "tableCount", "newPin", "confirmPin"] as const).find((field) => nextErrors[field]);
    if (firstError) { document.getElementById(`settings-${firstError}`)?.focus(); return; }
    sampleSettingsStore.change(() => ({ cafeName: cafeName.trim(), phone, address: address.trim(), mapsLink: mapsLink.trim(), tableCount }));
    const pinChanged = Boolean(newPin);
    setNewPin("");
    setConfirmPin("");
    showToast(pinChanged ? "Settings saved. Tell the kitchen the new PIN." : "Settings saved");
  }

  const saveButton = <AdminButton type="submit" form="settings-form" Icon={Save} disabled={!hasChanges}>{hasChanges ? "Save settings" : "Saved"}</AdminButton>;

  return (
    <>
      <PageHeaderActions>{saveButton}</PageHeaderActions>

      <WebOrderingCard showToast={showToast} />

      <SectionCard title="Cafe settings" subtitle="Only the owner can change these." badge={<SampleDataBadge />}>
        <form id="settings-form" className={styles["settings-form"]} noValidate onSubmit={(event) => { event.preventDefault(); save(); }}>
          <ModalSection number={1} title="Cafe details" note="Shown on the customer site: footer, contact and map.">
            <div className={formTwoColumnClass}>
              <FormField label="Cafe name" htmlFor="settings-cafeName" error={errors.cafeName}>
                <input id="settings-cafeName" className={formInputClass} value={cafeName} onChange={(event) => setCafeName(event.target.value)} aria-invalid={Boolean(errors.cafeName)} maxLength={60} />
              </FormField>
              <FormField label="Phone for customers" htmlFor="settings-phone" error={errors.phone}>
                <input id="settings-phone" className={formInputClass} inputMode="numeric" value={phone} onChange={(event) => setPhone(event.target.value.replace(/[^\d]/g, "").slice(-10))} aria-invalid={Boolean(errors.phone)} />
              </FormField>
            </div>
            <FormField label="Address" htmlFor="settings-address" error={errors.address}>
              <textarea id="settings-address" className={formInputClass} value={address} onChange={(event) => setAddress(event.target.value)} aria-invalid={Boolean(errors.address)} maxLength={200} />
            </FormField>
            <FormField label="Google Maps link" htmlFor="settings-mapsLink" error={errors.mapsLink} hint="From Google Maps: Share → Copy link.">
              <input id="settings-mapsLink" type="url" className={formInputClass} value={mapsLink} onChange={(event) => setMapsLink(event.target.value)} aria-invalid={Boolean(errors.mapsLink)} />
            </FormField>
          </ModalSection>

          <div className={styles["settings-side-column"]}>
            <ModalSection number={2} title="Tables" note="Each table gets its own ordering link and QR sticker.">
              <FormField label="Number of tables" htmlFor="settings-tableCount" error={errors.tableCount} hint="Links for new tables show on the Tables page.">
                <input id="settings-tableCount" className={formInputClass} inputMode="numeric" value={tableCountText} onChange={(event) => setTableCountText(event.target.value.replace(/[^\d]/g, ""))} aria-invalid={Boolean(errors.tableCount)} />
              </FormField>
            </ModalSection>

            <ModalSection number={3} title="Kitchen screen PIN" note="The kitchen types this to open kitchen.html. The current PIN is hidden; leave these empty to keep it.">
              <div className={formTwoColumnClass}>
                <FormField label="New PIN" htmlFor="settings-newPin" error={errors.newPin}>
                  <input id="settings-newPin" type="password" className={formInputClass} inputMode="numeric" autoComplete="new-password" value={newPin} onChange={(event) => setNewPin(event.target.value.replace(/[^\d]/g, "").slice(0, 6))} aria-invalid={Boolean(errors.newPin)} />
                </FormField>
                <FormField label="Type it again" htmlFor="settings-confirmPin" error={errors.confirmPin}>
                  <input id="settings-confirmPin" type="password" className={formInputClass} inputMode="numeric" autoComplete="new-password" value={confirmPin} onChange={(event) => setConfirmPin(event.target.value.replace(/[^\d]/g, "").slice(0, 6))} aria-invalid={Boolean(errors.confirmPin)} />
                </FormField>
              </div>
            </ModalSection>
          </div>

          <div className={styles["settings-bottom-row"]}>{saveButton}</div>
        </form>
      </SectionCard>
      {toast}
    </>
  );
}
