/* The apps' payments into the café's bank. Each is matched to the orders it is for, and shows whether the app paid what those
   orders add up to. RecordPayoutModal: pick the app and the statement's dates, untick any order that isn't in it, and type
   what reached the bank. PayoutsCard: the payments so far, their orders, and "Undo" for one recorded by mistake. */
import { useEffect, useState } from "react";
import { Download, ReceiptText, Undo2 } from "lucide-react";
import { SectionCard } from "../components/SectionCard";
import { DataTable } from "../components/DataTable";
import { StatusPill } from "../components/StatusPill";
import { RowActionsMenu } from "../components/RowActionsMenu";
import { AdminModal, FormField, ModalSection, formInputClass, formTwoColumnClass } from "../components/AdminModal";
import { AdminButton } from "../components/AdminButton";
import { dateText } from "../components/DateRangePicker";
import { problemMessage } from "../supabase/adminSupabaseRequests";
import { useSupabaseData } from "../supabase/useSupabaseData";
import { readPayoutOrders, readWaitingOrders, type OnlineOrder, type OnlinePayout, type OnlinePayoutDraft } from "./useOnlineOrdersData";
import { cleanAmount, count, dayOf, daysOf, downloadSheet, money, readAmount, sum } from "./onlineMoney";
import styles from "./OnlineOrdersPage.module.css";

const orderLabel = (order: OnlineOrder) => (order.orderNumber ? `#${order.orderNumber.replace(/^#/, "")}` : `Day's total, ${count(order.orderCount)}`);
const matchText = (difference: number) => (difference === 0 ? "Matches" : difference < 0 ? `${money(-difference)} short` : `${money(difference)} extra`);
const MatchPill = ({ difference }: { difference: number }) => <StatusPill tone={difference === 0 ? "green" : difference < 0 ? "red" : "orange"}>{matchText(difference)}</StatusPill>;

export function PayoutsCard({ payouts, dates, canUndo, isSaving, emptyMessage, onUndo }: {
  payouts: OnlinePayout[]; dates: string; canUndo: boolean; isSaving: boolean; emptyMessage: string;
  onUndo: (payout: OnlinePayout, close: () => void) => void;
}) {
  const [opened, setOpened] = useState<OnlinePayout | null>(null);
  const [undoing, setUndoing] = useState<OnlinePayout | null>(null);
  const short = sum(payouts.filter((payout) => payout.difference < 0).map((payout) => -payout.difference));

  return (
    <SectionCard
      title="Payouts received"
      subtitle={`Payments from the apps that reached your bank, ${dates}. ${payouts.length ? `Received: ${money(sum(payouts.map((payout) => payout.received)))}.${short ? ` Paid short: ${money(short)}.` : ""}` : ""}`}
      tools={payouts.length > 0 && (
        <AdminButton variant="secondary" isSmall Icon={Download} onClick={() => downloadSheet(`online-payouts-${dates}`,
          ["Received on", "App", "Orders from", "Orders to", "Orders", "Expected", "Received", "Difference", "Bank reference", "Note", "Recorded by"],
          [...payouts].reverse().map((payout) => [payout.receivedOn, payout.app, payout.fromOn, payout.toOn, payout.orderCount, payout.expected, payout.received, payout.difference, payout.reference ?? "", payout.note ?? "", payout.addedBy ?? ""]))}
        >Download payouts</AdminButton>
      )}
    >
      <DataTable
        caption="Payouts received"
        rows={payouts}
        rowKey={(payout) => payout.id}
        emptyMessage={emptyMessage}
        columns={[
          {
            key: "payout", header: "Payout", isMainColumn: true, canWrap: true, render: (payout) => (
              <span className={styles["online-order-cell"]}>
                <b>{payout.app} · {dayOf(payout.receivedOn)}</b>
                <small>{count(payout.orderCount)}, {daysOf(payout.fromOn, payout.toOn)}</small>
                {payout.note && <small>Note: {payout.note}</small>}
              </span>
            ),
          },
          { key: "expected", header: "Expected", render: (payout) => money(payout.expected) },
          { key: "received", header: "In bank", render: (payout) => <b>{money(payout.received)}</b> },
          { key: "match", header: "Check", render: (payout) => <MatchPill difference={payout.difference} /> },
          { key: "reference", header: "Bank ref. (UTR)", canWrap: true, render: (payout) => payout.reference ?? "—" },
          { key: "by", header: "Recorded by", isHiddenOnSmallTablet: true, render: (payout) => payout.addedBy ?? "—" },
          {
            key: "actions", header: "", render: (payout) => (
              <RowActionsMenu
                menuLabel={`${payout.app} payout of ${dayOf(payout.receivedOn)} actions`}
                actions={[
                  { label: "See its orders", Icon: ReceiptText, onSelect: () => setOpened(payout) },
                  { label: "Undo payout", Icon: Undo2, isDanger: true, isHidden: !canUndo, onSelect: () => setUndoing(payout) },
                ]}
              />
            ),
          },
        ]}
      />
      {opened && <PayoutOrdersModal payout={opened} onClose={() => setOpened(null)} />}
      {undoing && (
        <AdminModal
          title="Undo this payout?" subtitle={`${undoing.app} · ${money(undoing.received)} · ${dayOf(undoing.receivedOn)}`} onClose={() => setUndoing(null)}
          footer={<><AdminButton variant="secondary" onClick={() => setUndoing(null)}>Keep it</AdminButton><AdminButton variant="danger" Icon={Undo2} disabled={isSaving} onClick={() => onUndo(undoing, () => setUndoing(null))}>{isSaving ? "Undoing…" : "Undo payout"}</AdminButton></>}
        >
          <p>The payment is removed and its {count(undoing.orderCount)} go back to "Payout to come". You can then correct them and record it again.</p>
        </AdminModal>
      )}
    </SectionCard>
  );
}

function PayoutOrdersModal({ payout, onClose }: { payout: OnlinePayout; onClose: () => void }) {
  const [orders, setOrders] = useState<OnlineOrder[] | string | null>(null); // a text: the problem
  useEffect(() => {
    let isOpen = true;
    readPayoutOrders(payout.id).then((rows) => isOpen && setOrders(rows), (problem) => isOpen && setOrders(problemMessage(problem)));
    return () => { isOpen = false; };
  }, [payout.id]);
  return (
    <AdminModal title={`${payout.app} payout, ${dayOf(payout.receivedOn)}`} subtitle={`Expected ${money(payout.expected)} · in bank ${money(payout.received)} · ${matchText(payout.difference)}`} onClose={onClose}
      footer={<AdminButton variant="secondary" onClick={onClose}>Close</AdminButton>}>
      {orders === null ? <p role="status">Loading its orders…</p> : typeof orders === "string" ? <p role="alert">{orders}</p> : (
        <ul className={styles["payout-orders"]}>
          {orders.map((order) => <li key={order.id}><span><b>{orderLabel(order)}</b><small>{dayOf(order.soldOn)} · sales {money(order.sales)}, app kept {money(order.deductions ?? 0)}</small></span><b>{money(order.payout ?? 0)}</b></li>)}
        </ul>
      )}
    </AdminModal>
  );
}

export function RecordPayoutModal({ isSaving, onSave, onClose }: { isSaving: boolean; onSave: (draft: OnlinePayoutDraft, said: string) => void; onClose: () => void }) {
  const { state } = useSupabaseData(readWaitingOrders);
  if (state.status === "ready" && state.data.length) return <RecordPayoutForm waiting={state.data} isSaving={isSaving} onSave={onSave} onClose={onClose} />;
  return (
    <AdminModal title="Record a payout" onClose={onClose} footer={<AdminButton variant="secondary" onClick={onClose}>Close</AdminButton>}>
      {state.status === "loading" ? <p role="status">Loading the orders waiting for their payout…</p>
        : state.status === "problem" ? <p role="alert">{state.message}</p>
        : <p>No orders are waiting for a payout. Add the online orders first, then record the payment for them here.</p>}
    </AdminModal>
  );
}

function RecordPayoutForm({ waiting, isSaving, onSave, onClose }: { waiting: OnlineOrder[]; isSaving: boolean; onSave: (draft: OnlinePayoutDraft, said: string) => void; onClose: () => void }) {
  const today = dateText(Date.now());
  const apps = [...new Set(waiting.map((order) => order.app))].sort();
  const [app, setApp] = useState(apps[0]);
  const datesOf = (name: string) => { const dates = waiting.filter((order) => order.app === name).map((order) => order.soldOn); return { from: dates[0], to: dates[dates.length - 1] }; }; // oldest first
  const [dates, setDates] = useState(() => datesOf(apps[0]));
  const [leftOut, setLeftOut] = useState<Set<string>>(new Set()); // unticked
  const [received, setReceived] = useState("");
  const [receivedOn, setReceivedOn] = useState(today);
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Partial<Record<"orders" | "received" | "day", string>>>({});

  const inDates = waiting.filter((order) => order.app === app && order.soldOn >= dates.from && order.soldOn <= dates.to);
  const unknown = inDates.filter((order) => order.payout === null); // can't be matched until what the app kept is added
  const chosen = inDates.filter((order) => order.payout !== null && !leftOut.has(order.id));
  const expected = sum(chosen.map((order) => order.payout!));
  const receivedAmount = readAmount(received), difference = receivedAmount ? sum([receivedAmount, -expected]) : null;
  const lastDay = chosen.reduce((day, order) => (order.soldOn > day ? order.soldOn : day), "");

  function toggle(id: string) {
    const next = new Set(leftOut);
    if (!next.delete(id)) next.add(id);
    setLeftOut(next);
  }
  function save() {
    const next: typeof errors = {};
    if (!chosen.length) next.orders = "Tick at least one order.";
    if (!receivedAmount) next.received = "Enter the amount that reached the bank.";
    if (!receivedOn || receivedOn < lastDay || receivedOn > today) next.day = lastDay ? `Pick a date from ${dayOf(lastDay)} up to today.` : "Pick a date up to today.";
    setErrors(next);
    const first = (["orders", "received", "day"] as const).find((field) => next[field]);
    if (first) { document.getElementById(first === "orders" ? "payout-from" : `payout-${first}`)?.focus(); return; }
    onSave({ orderIds: chosen.map((order) => order.id), expected, received: receivedAmount!, receivedOn, reference: reference.trim(), note: note.trim() }, `${app} payout recorded: ${matchText(difference!).toLowerCase()}`);
  }

  return (
    <AdminModal
      title="Record a payout" subtitle="Match a payment in your bank to the orders it is for." onClose={onClose} onSubmit={save} isWide
      footer={<><AdminButton variant="secondary" onClick={onClose}>Cancel</AdminButton><AdminButton type="submit" disabled={isSaving}>{isSaving ? "Saving…" : "Save payout"}</AdminButton></>}
    >
      <ModalSection number={1} title="Which orders it is for" note="Use the dates on the app's payout statement. Untick any order that isn't on it.">
        <FormField label="App" htmlFor="payout-app">
          <select id="payout-app" className={formInputClass} value={app} onChange={(event) => { setApp(event.target.value); setDates(datesOf(event.target.value)); setLeftOut(new Set()); }}>
            {apps.map((name) => <option key={name}>{name}</option>)}
          </select>
        </FormField>
        <div className={formTwoColumnClass}>
          <FormField label="Orders from" htmlFor="payout-from"><input id="payout-from" type="date" className={formInputClass} value={dates.from} max={today} onChange={(event) => setDates({ ...dates, from: event.target.value })} /></FormField>
          <FormField label="Orders up to" htmlFor="payout-to"><input id="payout-to" type="date" className={formInputClass} value={dates.to} max={today} onChange={(event) => setDates({ ...dates, to: event.target.value })} /></FormField>
        </div>
        {inDates.length ? (
          <ul className={styles["payout-orders"]}>
            {inDates.map((order) => (
              <li key={order.id}>
                <label>
                  <input type="checkbox" checked={order.payout !== null && !leftOut.has(order.id)} disabled={order.payout === null} onChange={() => toggle(order.id)} />
                  <span><b>{orderLabel(order)}</b><small>{dayOf(order.soldOn)}{order.payout === null ? " · add what the app kept first" : ""}</small></span>
                </label>
                <b>{order.payout === null ? "—" : money(order.payout)}</b>
              </li>
            ))}
          </ul>
        ) : <p>No {app} orders are waiting in these dates.</p>}
        {errors.orders && <p className={styles["payout-problem"]} role="alert">{errors.orders}</p>}
        {unknown.length > 0 && <p className={styles["payout-problem"]}>{unknown.length === 1 ? "1 record isn't" : `${unknown.length} records aren't`} counted: close this, press Edit on {unknown.length === 1 ? "it" : "them"} and add what the app kept.</p>}
      </ModalSection>
      <ModalSection number={2} title="What reached your bank">
        <div className={formTwoColumnClass}>
          <FormField label="Amount received (₹)" htmlFor="payout-received" error={errors.received} hint={`These orders add up to ${money(expected)}.`}>
            <input id="payout-received" className={formInputClass} inputMode="decimal" value={received} onChange={(event) => { setReceived(cleanAmount(event.target.value)); setErrors({ ...errors, received: undefined }); }} aria-invalid={Boolean(errors.received)} autoComplete="off" />
          </FormField>
          <FormField label="Received on" htmlFor="payout-day" error={errors.day}>
            <input id="payout-day" type="date" className={formInputClass} value={receivedOn} max={today} onChange={(event) => setReceivedOn(event.target.value)} aria-invalid={Boolean(errors.day)} />
          </FormField>
        </div>
        <p className={styles["online-payout-line"]} role="status">
          Expected <b>{money(expected)}</b> for {count(chosen.reduce((total, order) => total + order.orderCount, 0))}{difference !== null && <> · <MatchPill difference={difference} /></>}
        </p>
        <FormField label="Bank reference / UTR (optional)" htmlFor="payout-reference" hint="From your bank statement or the app's payout page. It stops the same payment being recorded twice.">
          <input id="payout-reference" className={formInputClass} value={reference} maxLength={60} onChange={(event) => setReference(event.target.value)} autoComplete="off" />
        </FormField>
        <FormField label="Note (optional)" htmlFor="payout-note" hint="For example, why it's short.">
          <input id="payout-note" className={formInputClass} value={note} maxLength={200} onChange={(event) => setNote(event.target.value)} autoComplete="off" />
        </FormField>
      </ModalSection>
    </AdminModal>
  );
}
