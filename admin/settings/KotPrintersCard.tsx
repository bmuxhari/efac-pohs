/* Kitchen printers (KOT): the printers kitchen tickets come out of, as many as the café needs. Each one prints
   the beverages (BOT), the food (KOT) or the whole order. The owner adds them by IP address; the print helper in the café (npm run kot-helper) picks up a
   change within a few seconds, and tells this page how each printer is doing. */
import { useState } from "react";
import { Pencil, Plus, Printer, Trash2, TriangleAlert } from "lucide-react";
import { SectionCard } from "../components/SectionCard";
import { AdminButton } from "../components/AdminButton";
import { AdminModal, FormField, ModalSection, formInputClass, formTwoColumnClass } from "../components/AdminModal";
import { DataTable } from "../components/DataTable";
import { RowActionsMenu } from "../components/RowActionsMenu";
import { StatusPill } from "../components/StatusPill";
import { ToggleSwitch } from "../components/ToggleSwitch";
import type { useAdminToast } from "../components/useAdminToast";
import { dayAndTime } from "../sample-data/sampleCafeHistory";
import { problemMessage } from "../supabase/adminSupabaseRequests";
import { isOwner, useStaffMember } from "../supabase/useAdminSession";
import { useSupabaseData } from "../supabase/useSupabaseData";
import { PRINTS_LABELS, addPrinter, isPrinterIp, readKotPrinters, removePrinter, switchKotPrinting, switchPrinter, testPrinter, updatePrinter, type KotPrinter, type PaperWidth, type PrinterDetails, type PrinterPrints } from "./useKotPrintersData";
import styles from "./KotPrintersCard.module.css";

const TITLE = "Kitchen printers (KOT and BOT)";

function PrinterStatus({ printer, isWorking, isPrintingOn }: { printer: KotPrinter; isWorking: boolean; isPrintingOn: boolean }) {
  if (!isPrintingOn || !printer.isOn) return <StatusPill tone="grey">Off</StatusPill>;
  if (printer.isTesting && isWorking) return <StatusPill tone="orange">Printing a test…</StatusPill>;
  if (printer.problem) return <StatusPill tone="red">Not printing</StatusPill>;
  if (printer.lastPrintedAt) return <StatusPill tone="sage">Working</StatusPill>;
  return <StatusPill tone="grey">Not used yet</StatusPill>;
}

export function KotPrintersCard({ showToast }: { showToast: ReturnType<typeof useAdminToast>["showToast"] }) {
  const { state, reload } = useSupabaseData(readKotPrinters, 5_000);
  const canEdit = isOwner(useStaffMember());
  const [printerBeingEdited, setPrinterBeingEdited] = useState<KotPrinter | "new" | null>(null);
  const [printerToRemove, setPrinterToRemove] = useState<KotPrinter | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  if (state.status !== "ready") {
    return <SectionCard title={TITLE} subtitle={state.status === "loading" ? "Loading…" : `We couldn't load this. ${state.message}`}>{null}</SectionCard>;
  }
  const { printers, isPrintingOn, isHelperRunning } = state.data;

  // every change: save, say how it went, then read the list again
  async function run(work: () => Promise<unknown>, done: string) {
    setIsSaving(true);
    try {
      await work();
      showToast(done);
      setPrinterBeingEdited(null);
      setPrinterToRemove(null);
    } catch (problem) {
      showToast(problemMessage(problem), "error");
    } finally {
      setIsSaving(false);
      await reload();
    }
  }
  const save = (details: PrinterDetails) => (printerBeingEdited === "new"
    ? run(() => addPrinter(details), `${details.name} added. Print a test to check it.`)
    : run(() => updatePrinter((printerBeingEdited as KotPrinter).id, details), `${details.name} saved`));

  return (
    <SectionCard
      title={TITLE}
      subtitle={`${isPrintingOn ? "On: each printer prints its part of every order. If one is switched off, its part prints on the other." : "Off: every printer is off and nothing prints (KOT, BOT or bills). Orders placed while this is off won't print later. Switch it on to choose printers again."}${canEdit ? "" : " Only the owner can change this."}`}
      tools={<ToggleSwitch isOn={isPrintingOn} label="KOT printing" onText="On" offText="Off" isDisabled={!canEdit || isSaving} onChange={(next) => void run(() => switchKotPrinting(next), next ? "Kitchen printers are on" : "Kitchen printers are off: nothing will print")} />}
    >
      {!isHelperRunning && (
        <p className={styles["helper-warning"]} role="status">
          <TriangleAlert aria-hidden="true" strokeWidth={1.8} />
          <span><b>The print helper isn't running, so nothing can print.</b> On a computer in the café, on the same network as the printers, run <code>npm run kot-helper</code> and keep that window open.</span>
        </p>
      )}
      <DataTable
        caption="Kitchen printers"
        rows={printers}
        rowKey={(printer) => printer.id}
        emptyMessage="No printers yet. Add one to print kitchen tickets."
        columns={[
          {
            key: "name", header: "Printer", isMainColumn: true, render: (printer) => (
              <span className={styles["printer-name"]}>
                <b>{printer.name}</b>
                <small>{printer.ip}:{printer.port}</small>
                {isPrintingOn && printer.isOn && printer.problem && <small className={styles["printer-problem"]}>Check it's switched on, has paper and is on the café's network, and that the IP address is right.</small>}
              </span>
            ),
          },
          { key: "prints", header: "Prints", render: (printer) => PRINTS_LABELS[printer.prints] },
          { key: "paper", header: "Paper", render: (printer) => `${printer.paperWidth} mm` },
          { key: "status", header: "Status", render: (printer) => <PrinterStatus printer={printer} isWorking={isHelperRunning} isPrintingOn={isPrintingOn} /> },
          { key: "last", header: "Last printed", render: (printer) => (printer.lastPrintedAt ? dayAndTime(printer.lastPrintedAt) : "Never") },
          {
            // main switch off: every printer shows off and can't be switched; each keeps its own setting for when it's back on
            key: "on", header: "On / off", render: (printer) => (
              <span title={isPrintingOn ? undefined : "Switch on Kitchen printers (top right) first"}>
                <ToggleSwitch isOn={isPrintingOn && printer.isOn} label={`${printer.name} on`} isDisabled={!canEdit || isSaving || !isPrintingOn} onChange={(next) => void run(() => switchPrinter(printer.id, next), `${printer.name} is ${next ? "on" : "off"}`)} />
              </span>
            ),
          },
          {
            key: "actions", header: "", render: (printer) => canEdit && (
              <RowActionsMenu
                menuLabel={`${printer.name} actions`}
                actions={[
                  { label: "Print a test", Icon: Printer, isHidden: !isPrintingOn || !printer.isOn || !isHelperRunning, onSelect: () => void run(() => testPrinter(printer.id), `A test ticket should print on ${printer.name} in a few seconds`) },
                  { label: "Edit", Icon: Pencil, onSelect: () => setPrinterBeingEdited(printer) },
                  { label: "Remove", Icon: Trash2, isDanger: true, onSelect: () => setPrinterToRemove(printer) },
                ]}
              />
            ),
          },
        ]}
      />
      {canEdit && <div className={styles["add-row"]}><AdminButton variant="secondary" Icon={Plus} onClick={() => setPrinterBeingEdited("new")}>Add printer</AdminButton></div>}

      {printerBeingEdited && (
        <PrinterModal
          printer={printerBeingEdited === "new" ? null : printerBeingEdited}
          others={printers.filter((printer) => printerBeingEdited === "new" || printer.id !== printerBeingEdited.id)}
          isSaving={isSaving}
          onSave={(details) => void save(details)}
          onClose={() => setPrinterBeingEdited(null)}
        />
      )}
      {printerToRemove && (
        <AdminModal
          title={`Remove ${printerToRemove.name}?`}
          subtitle="Kitchen tickets won't print on it any more."
          onClose={() => setPrinterToRemove(null)}
          footer={
            <>
              <AdminButton variant="secondary" onClick={() => setPrinterToRemove(null)}>Cancel</AdminButton>
              <AdminButton variant="danger" disabled={isSaving} onClick={() => void run(() => removePrinter(printerToRemove.id), `${printerToRemove.name} removed`)}>Remove</AdminButton>
            </>
          }
        >
          <p>If it's only away for a while, switch it off instead.</p>
        </AdminModal>
      )}
    </SectionCard>
  );
}

function PrinterModal({ printer, others, isSaving, onSave, onClose }: {
  printer: KotPrinter | null; others: KotPrinter[]; isSaving: boolean; onSave: (details: PrinterDetails) => void; onClose: () => void;
}) {
  const [name, setName] = useState(printer?.name ?? "");
  const [ip, setIp] = useState(printer?.ip ?? "");
  const [port, setPort] = useState(String(printer?.port ?? 9100));
  const [paperWidth, setPaperWidth] = useState<PaperWidth>(printer?.paperWidth ?? 80);
  const [prints, setPrints] = useState<PrinterPrints>(printer?.prints ?? "all");
  const [errors, setErrors] = useState<Partial<Record<"name" | "ip" | "port", string>>>({});

  function save() {
    const nextErrors: typeof errors = {}, portNumber = Number(port);
    if (!name.trim()) nextErrors.name = "Give it a name, e.g. Kitchen or Bar.";
    if (!isPrinterIp(ip)) nextErrors.ip = "Enter the printer's address on the cafe's network, e.g. 192.168.88.6.";
    if (!Number.isInteger(portNumber) || portNumber < 1 || portNumber > 65535) nextErrors.port = "Enter a number from 1 to 65535. Most printers use 9100.";
    const same = others.find((other) => other.ip === ip && other.port === portNumber);
    if (!nextErrors.ip && same) nextErrors.ip = `${same.name} already uses this address.`;
    setErrors(nextErrors);
    const firstError = (["name", "ip", "port"] as const).find((field) => nextErrors[field]);
    if (firstError) { document.getElementById(`printer-${firstError}`)?.focus(); return; }
    onSave({ name: name.trim(), ip, port: portNumber, paperWidth, prints });
  }

  return (
    <AdminModal
      title={printer ? `Edit ${printer.name}` : "Add printer"}
      onClose={onClose}
      onSubmit={save}
      footer={<><AdminButton variant="secondary" onClick={onClose}>Cancel</AdminButton><AdminButton type="submit" disabled={isSaving}>{isSaving ? "Saving…" : printer ? "Save changes" : "Add printer"}</AdminButton></>}
    >
      <ModalSection number={1} title="The printer" note="Any ESC/POS thermal printer with a network (LAN) connection.">
        <FormField label="Name" htmlFor="printer-name" error={errors.name}>
          <input id="printer-name" className={formInputClass} value={name} placeholder="Kitchen" onChange={(event) => setName(event.target.value)} aria-invalid={Boolean(errors.name)} maxLength={40} />
        </FormField>
        <FormField label="Prints" htmlFor="printer-prints">
          <select id="printer-prints" className={formInputClass} value={prints} onChange={(event) => setPrints(event.target.value as PrinterPrints)}>
            {(Object.keys(PRINTS_LABELS) as PrinterPrints[]).map((value) => <option key={value} value={value}>{PRINTS_LABELS[value]}</option>)}
          </select>
        </FormField>
        <FormField label="Paper width" htmlFor="printer-paper">
          <select id="printer-paper" className={formInputClass} value={paperWidth} onChange={(event) => setPaperWidth(Number(event.target.value) as PaperWidth)}>
            <option value={80}>80 mm (wide)</option>
            <option value={58}>58 mm (narrow)</option>
          </select>
        </FormField>
      </ModalSection>
      <ModalSection number={2} title="Its address" note="The printer's own test page shows its IP address. On most, hold the Feed button while switching it on.">
        <div className={formTwoColumnClass}>
          <FormField label="IP address" htmlFor="printer-ip" error={errors.ip}>
            <input id="printer-ip" className={formInputClass} inputMode="decimal" autoComplete="off" value={ip} placeholder="192.168.88.6" onChange={(event) => setIp(event.target.value.replace(/[^\d.]/g, ""))} aria-invalid={Boolean(errors.ip)} maxLength={15} />
          </FormField>
          <FormField label="Port" htmlFor="printer-port" error={errors.port} hint="Most printers use 9100.">
            <input id="printer-port" className={formInputClass} inputMode="numeric" autoComplete="off" value={port} onChange={(event) => setPort(event.target.value.replace(/\D/g, ""))} aria-invalid={Boolean(errors.port)} maxLength={5} />
          </FormField>
        </div>
      </ModalSection>
    </AdminModal>
  );
}
