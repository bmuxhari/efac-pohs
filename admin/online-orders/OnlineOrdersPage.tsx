/* Online orders: what the café sold on Zomato, Swiggy and other delivery apps, added by hand for the accounts. For each
   order (or a whole day's total) the sales and what the app kept. When an app pays, the payment is recorded against the exact
   orders it is for, so anything short shows (OnlinePayouts.tsx). Everyone who can open the page adds orders; only the owner
   and managers change or remove them and record payouts (055_online-orders.sql). */
import { useEffect, useState } from "react";
import { Download, HandCoins, IndianRupee, Landmark, Pencil, Percent, Plus, Printer, Trash2 } from "lucide-react";
import { StatCard, StatCardRow } from "../components/StatCard";
import { SectionCard } from "../components/SectionCard";
import { FilterPills } from "../components/FilterPills";
import { PillSelect } from "../components/PillSelect";
import { DateCalendar, DateSelect, useDateFilter, type DateChoice } from "../components/DateFilter";
import { dateFromText, dateText } from "../components/DateRangePicker";
import { FilterBar } from "../components/FilterBar";
import { StatusPill } from "../components/StatusPill";
import { DataTable } from "../components/DataTable";
import { RowActionsMenu } from "../components/RowActionsMenu";
import { AdminModal, FormField, ModalSection, formInputClass, formTwoColumnClass } from "../components/AdminModal";
import { AdminButton } from "../components/AdminButton";
import { useAdminToast } from "../components/useAdminToast";
import { PageHeaderActions } from "../layout/PageHeaderActions";
import { canChangeMenu, useStaffMember } from "../supabase/useAdminSession";
import { problemMessage } from "../supabase/adminSupabaseRequests";
import { useSupabaseData } from "../supabase/useSupabaseData";
import { PayoutsCard, RecordPayoutModal } from "./OnlinePayouts";
import { printOnlineSummary } from "./printOnlineSummary";
import { cleanAmount, count, dayOf, downloadSheet, money, readAmount, sum } from "./onlineMoney";
import { readOnlineOrders, readOnlinePayouts, recordPayout, removeOnlineOrder, saveOnlineOrder, undoPayout, type OnlineOrder, type OnlineOrderDraft } from "./useOnlineOrdersData";
import styles from "./OnlineOrdersPage.module.css";

const DATE_CHOICES: DateChoice[] = ["last-30-days", "today", "yesterday", "last-7-days", "this-month", "last-month", "this-year", "all", "one-date", "between"];
const APPS = ["Zomato", "Swiggy"];
type StatusFilter = "all" | "waiting" | "paid";

const nameOf = (order: OnlineOrder) => (order.orderNumber ? `${order.app} order ${order.orderNumber}` : `${order.app}'s total for ${dayOf(order.soldOn)}`);
function totalsOf(orders: OnlineOrder[]) {
  const known = orders.filter((order) => order.payout !== null);
  return {
    orders: orders.reduce((total, order) => total + order.orderCount, 0),
    sales: sum(orders.map((order) => order.sales)),
    deductions: sum(known.map((order) => order.deductions!)),
    payout: sum(known.map((order) => order.payout!)),
    waiting: sum(known.filter((order) => !order.payoutId).map((order) => order.payout!)),
    withoutDeductions: orders.length - known.length,
  };
}

function downloadOrders(orders: OnlineOrder[], dates: string) {
  downloadSheet(`online-orders-${dates}`, ["Date", "App", "Order number", "Orders", "Items", "Sales", "App deductions", "Payout", "Payout received on", "Note", "Added by"],
    [...orders].sort((a, b) => a.soldOn.localeCompare(b.soldOn)).map((order) => [
      order.soldOn, order.app, order.orderNumber ?? "Day's total", order.orderCount, order.items ?? "", order.sales,
      order.deductions ?? "", order.payout ?? "", order.paidOutOn ?? "", order.note ?? "", order.addedBy ?? "",
    ]));
}

export function OnlineOrdersPage({ searchText }: { searchText: string }) {
  const canChange = canChangeMenu(useStaffMember()); // the owner and managers, the same as the database
  const dateFilter = useDateFilter("last-30-days"); // not "this month": last month's payouts may still be on the way
  const { range } = dateFilter;
  const { state, reload } = useSupabaseData(async () => {
    const [orders, payouts] = await Promise.all([readOnlineOrders(range), readOnlinePayouts(range)]);
    return { key: range.key, orders, payouts };
  });
  useEffect(() => { void reload(); }, [range.key, reload]);
  const [app, setApp] = useState("all");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [editing, setEditing] = useState<OnlineOrder | "new" | null>(null);
  const [removing, setRemoving] = useState<OnlineOrder | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);
  const { toast, showToast } = useAdminToast();

  /* does a save, says how it went, and closes the window if it worked */
  async function run(job: () => Promise<void>, done: string, close: () => void) {
    setIsSaving(true);
    try { await job(); close(); showToast(done); await reload(); }
    catch (problem) { showToast(problemMessage(problem), "error"); }
    finally { setIsSaving(false); }
  }

  if (state.status === "problem") {
    return (
      <div className={styles["online-status-message"]} role="alert">
        <p>We couldn't load the online orders. {state.message}</p>
        <AdminButton variant="secondary" onClick={() => void reload()}>Try again</AdminButton>
      </div>
    );
  }
  if (state.status === "loading") return <p className={styles["online-status-message"]} role="status">Loading online orders…</p>;

  const isOtherDates = state.data.key !== range.key; // the dates just changed: their orders are on the way
  const orders = isOtherDates ? [] : state.data.orders;
  const appNames = [...new Set([...APPS, ...orders.map((order) => order.app), ...(isOtherDates ? [] : state.data.payouts.map((payout) => payout.app))])];
  const words = searchText.trim().toLowerCase();
  const inApp = orders.filter((order) => (app === "all" || order.app === app)
    && (!words || [order.app, order.orderNumber, order.items, order.note].some((text) => text?.toLowerCase().includes(words))));
  const isWaiting = (order: OnlineOrder) => !order.payoutId;
  const shown = inApp.filter((order) => status === "all" || isWaiting(order) === (status === "waiting"));
  const totals = totalsOf(shown);
  const payouts = isOtherDates ? [] : state.data.payouts.filter((payout) => app === "all" || payout.app === app);
  const byApp = appNames.map((name) => ({ name, ...totalsOf(shown.filter((order) => order.app === name)) })).filter((row) => row.orders > 0);
  const missingNote = totals.withoutDeductions ? `${totals.withoutDeductions} without deductions yet` : "";

  /* the whole of the chosen dates and app: the search box and the paid / to come buttons don't shorten a summary */
  async function print() {
    setIsPrinting(true);
    try { const answer = await printOnlineSummary(range, app === "all" ? null : app); showToast(answer.text, answer.isError ? "error" : undefined); }
    catch (problem) { showToast(problemMessage(problem), "error"); }
    finally { setIsPrinting(false); }
  }

  return (
    <>
      <PageHeaderActions>
        <AdminButton variant="secondary" Icon={Printer} disabled={isPrinting || isOtherDates || !(payouts.length || orders.some((order) => app === "all" || order.app === app))} onClick={() => void print()}>{isPrinting ? "Printing…" : "Print summary"}</AdminButton>
        <AdminButton variant="secondary" Icon={Download} disabled={!shown.length} onClick={() => downloadOrders(shown, range.label)}>Download CSV</AdminButton>
        {canChange && <AdminButton variant="secondary" Icon={Landmark} onClick={() => setIsRecording(true)}>Record a payout</AdminButton>}
        <AdminButton Icon={Plus} onClick={() => setEditing("new")}>Add online order</AdminButton>
      </PageHeaderActions>

      <StatCardRow>
        <StatCard label="Sales on the apps" value={money(totals.sales)} Icon={IndianRupee} note={`${count(totals.orders)} · ${range.label}`} />
        <StatCard label="Kept by the apps" value={money(totals.deductions)} Icon={Percent} note={missingNote || "Commission, fees and taxes"} />
        <StatCard label="Payout expected" value={money(totals.payout)} Icon={HandCoins} note={missingNote || "Sales less what the apps keep"} />
        <StatCard label="Payout still to come" value={money(totals.waiting)} Icon={Landmark} isHighlighted={totals.waiting > 0} note="Not in your bank yet" />
      </StatCardRow>

      <div className={styles["online-cards"]}>
      {byApp.length > 1 && (
        <SectionCard title="By app" subtitle={range.label}>
          <DataTable
            caption="Totals for each app"
            rows={byApp}
            rowKey={(row) => row.name}
            emptyMessage="Nothing in these dates."
            columns={[
              { key: "app", header: "App", isMainColumn: true, render: (row) => <b>{row.name}</b> },
              { key: "orders", header: "Orders", render: (row) => row.orders },
              { key: "sales", header: "Sales", render: (row) => money(row.sales) },
              { key: "deductions", header: "Kept by the app", render: (row) => money(row.deductions) },
              { key: "payout", header: "Payout", render: (row) => money(row.payout) },
              { key: "waiting", header: "Still to come", render: (row) => money(row.waiting) },
            ]}
          />
        </SectionCard>
      )}

      <SectionCard
        title="Online orders"
        subtitle="Added by hand from the Zomato, Swiggy or other partner app. They're kept apart from the café's own bills, so they aren't in Payments or Reports."
        tools={
          <FilterPills
            groupLabel="Show online orders"
            activeKey={status}
            onChange={setStatus}
            options={[
              { key: "all", label: "All", count: inApp.length },
              { key: "waiting", label: "Payout to come", count: inApp.filter(isWaiting).length },
              { key: "paid", label: "Paid out", count: inApp.filter((order) => !isWaiting(order)).length },
            ]}
          />
        }
      >
        <FilterBar
          searchText={searchText}
          isChanged={app !== "all" || status !== "all" || dateFilter.isChanged}
          onClear={() => { setApp("all"); setStatus("all"); dateFilter.reset(); }}
          note={isOtherDates ? "Loading…" : <><b>{range.label}</b> · {count(totals.orders)}{state.isStale ? " · couldn't refresh" : ""}</>}
        >
          <DateSelect filter={dateFilter} choices={DATE_CHOICES} />
          <PillSelect label="App" value={app} onChange={setApp} options={[{ value: "all", label: "All apps" }, ...appNames.map((name) => ({ value: name, label: name }))]} />
        </FilterBar>
        <DateCalendar filter={dateFilter} label="Online orders" />
        <DataTable
          caption="Online orders"
          rows={shown}
          rowKey={(order) => order.id}
          emptyMessage={isOtherDates ? "Loading…" : orders.length ? "No online orders match. Try other filters." : "No online orders in these dates. Press \"Add online order\" to write one down."}
          columns={[
            {
              key: "order", header: "Order", isMainColumn: true, canWrap: true, render: (order) => (
                <span className={styles["online-order-cell"]}>
                  <b>{order.app} {order.orderNumber ? `#${order.orderNumber.replace(/^#/, "")}` : "· day's total"}</b>
                  {!order.orderNumber && <small>{count(order.orderCount)}</small>}
                  {order.items && <small>{order.items}</small>}
                  {order.note && <small>Note: {order.note}</small>}
                </span>
              ),
            },
            { key: "date", header: "Date", render: (order) => dayOf(order.soldOn) },
            { key: "sales", header: "Sales", render: (order) => money(order.sales) },
            { key: "deductions", header: "Kept by the app", render: (order) => (order.deductions === null ? "Not added" : money(order.deductions)) },
            { key: "payout", header: "Payout", render: (order) => (order.payout === null ? "—" : <b>{money(order.payout)}</b>) },
            { key: "status", header: "Status", render: (order) => (order.paidOutOn ? <StatusPill tone="green">Paid out {dayOf(order.paidOutOn)}</StatusPill> : <StatusPill tone="orange">Payout to come</StatusPill>) },
            { key: "by", header: "Added by", isHiddenOnSmallTablet: true, render: (order) => order.addedBy ?? "—" },
            ...(canChange ? [{
              key: "actions", header: "", render: (order: OnlineOrder) => order.payoutId ? null : ( // in a payout: undo that first
                <RowActionsMenu
                  menuLabel={`${nameOf(order)} actions`}
                  actions={[
                    { label: "Edit", Icon: Pencil, onSelect: () => setEditing(order) },
                    { label: "Remove", Icon: Trash2, isDanger: true, onSelect: () => setRemoving(order) },
                  ]}
                />
              ),
            }] : []),
          ]}
        />
      </SectionCard>

      <PayoutsCard payouts={payouts} dates={range.label} canUndo={canChange} isSaving={isSaving} emptyMessage={isOtherDates ? "Loading…" : "No payouts received in these dates."}
        onUndo={(payout, close) => void run(() => undoPayout(payout.id), "Payout undone. Its orders are waiting again.", close)} />
      </div>

      {editing && (
        <OnlineOrderModal
          order={editing === "new" ? null : editing} isSaving={isSaving} onClose={() => setEditing(null)}
          onSave={(draft) => void run(() => saveOnlineOrder(draft, editing === "new" ? null : editing.id), editing === "new" ? `${draft.app} ${draft.orderNumber ? "order" : "total"} added` : "Saved", () => setEditing(null))}
        />
      )}
      {isRecording && (
        <RecordPayoutModal isSaving={isSaving} onClose={() => setIsRecording(false)}
          onSave={(draft, said) => void run(() => recordPayout(draft), said, () => setIsRecording(false))} />
      )}
      {removing && (
        <AdminModal
          title="Remove this record?" subtitle={`${nameOf(removing)} · ${money(removing.sales)}`} onClose={() => setRemoving(null)}
          footer={<><AdminButton variant="secondary" onClick={() => setRemoving(null)}>Keep it</AdminButton><AdminButton variant="danger" Icon={Trash2} disabled={isSaving} onClick={() => void run(() => removeOnlineOrder(removing.id), "Removed", () => setRemoving(null))}>{isSaving ? "Removing…" : "Remove"}</AdminButton></>}
        >
          <p>It will be gone from your online sales and payouts. This can't be undone.</p>
        </AdminModal>
      )}
      {toast}
    </>
  );
}

function OnlineOrderModal({ order, isSaving, onSave, onClose }: {
  order: OnlineOrder | null; isSaving: boolean; onSave: (draft: OnlineOrderDraft) => void; onClose: () => void;
}) {
  const today = dateText(Date.now());
  const isListed = !order || APPS.includes(order.app);
  const [app, setApp] = useState(order ? (isListed ? order.app : "other") : APPS[0]);
  const [otherApp, setOtherApp] = useState(isListed ? "" : order!.app);
  const [isDayTotal, setIsDayTotal] = useState(order ? order.orderNumber === null : false);
  const [soldOn, setSoldOn] = useState(order?.soldOn ?? today);
  const [orderNumber, setOrderNumber] = useState(order?.orderNumber ?? "");
  const [orderCount, setOrderCount] = useState(order && order.orderNumber === null ? String(order.orderCount) : "");
  const [items, setItems] = useState(order?.items ?? "");
  const [sales, setSales] = useState(order ? String(order.sales) : "");
  const [deductions, setDeductions] = useState(order?.deductions != null ? String(order.deductions) : "");
  const [note, setNote] = useState(order?.note ?? "");
  const [errors, setErrors] = useState<Partial<Record<"app" | "date" | "number" | "count" | "sales" | "deductions", string>>>({});
  const salesAmount = readAmount(sales), deductionsAmount = readAmount(deductions);

  function save() {
    // "zomato" typed under Other is still Zomato
    const typed = otherApp.trim(), appName = app === "other" ? APPS.find((name) => name.toLowerCase() === typed.toLowerCase()) ?? typed : app;
    const next: typeof errors = {};
    if (appName.length < 2) next.app = "Write the app's name.";
    if (!soldOn || soldOn < "2020-01-01" || soldOn > today) next.date = "Pick today or an earlier date.";
    if (!isDayTotal && !orderNumber.trim()) next.number = "Enter the order number from the app.";
    if (isDayTotal && !(Number(orderCount) >= 1 && Number(orderCount) <= 2000)) next.count = "Enter how many orders, 1 or more.";
    if (!salesAmount || salesAmount > 9_999_999) next.sales = "Enter the order amount.";
    if (deductionsAmount !== null && salesAmount && deductionsAmount > salesAmount) next.deductions = "This can't be more than the sales.";
    setErrors(next);
    const first = (["app", "date", "number", "count", "sales", "deductions"] as const).find((field) => next[field]);
    if (first) { document.getElementById(`online-${first}`)?.focus(); return; }
    onSave({
      app: appName, orderNumber: isDayTotal ? null : orderNumber.trim(), soldOn, orderCount: isDayTotal ? Number(orderCount) : 1,
      items: items.trim() || null, sales: salesAmount!, deductions: deductionsAmount, note: note.trim() || null,
    });
  }

  return (
    <AdminModal
      title={order ? "Edit online order" : "Add online order"} subtitle="Copy the details from the partner app." onClose={onClose} onSubmit={save}
      footer={<><AdminButton variant="secondary" onClick={onClose}>Cancel</AdminButton><AdminButton type="submit" disabled={isSaving}>{isSaving ? "Saving…" : "Save"}</AdminButton></>}
    >
      <ModalSection number={1} title="Which order">
        <div className={formTwoColumnClass}>
          <FormField label="App" htmlFor="online-app-choice">
            <select id="online-app-choice" className={formInputClass} value={app} onChange={(event) => setApp(event.target.value)}>
              {APPS.map((name) => <option key={name}>{name}</option>)}
              <option value="other">Other app…</option>
            </select>
          </FormField>
          <FormField label="What are you adding?" htmlFor="online-kind">
            <select id="online-kind" className={formInputClass} value={isDayTotal ? "day" : "one"} onChange={(event) => setIsDayTotal(event.target.value === "day")}>
              <option value="one">One order</option>
              <option value="day">A whole day's total</option>
            </select>
          </FormField>
        </div>
        {app === "other" && (
          <FormField label="App name" htmlFor="online-app" error={errors.app}>
            <input id="online-app" className={formInputClass} value={otherApp} maxLength={30} onChange={(event) => setOtherApp(event.target.value)} aria-invalid={Boolean(errors.app)} autoComplete="off" />
          </FormField>
        )}
        <div className={formTwoColumnClass}>
          {isDayTotal ? (
            <FormField label="Number of orders" htmlFor="online-count" error={errors.count}>
              <input id="online-count" className={formInputClass} inputMode="numeric" value={orderCount} maxLength={4} onChange={(event) => setOrderCount(event.target.value.replace(/\D/g, ""))} aria-invalid={Boolean(errors.count)} autoComplete="off" />
            </FormField>
          ) : (
            <FormField label="Order number" htmlFor="online-number" error={errors.number}>
              <input id="online-number" className={formInputClass} value={orderNumber} maxLength={40} onChange={(event) => setOrderNumber(event.target.value)} aria-invalid={Boolean(errors.number)} autoComplete="off" />
            </FormField>
          )}
          <FormField label="Date" htmlFor="online-date" error={errors.date}>
            <input id="online-date" type="date" className={formInputClass} value={soldOn} max={today} onChange={(event) => setSoldOn(event.target.value)} aria-invalid={Boolean(errors.date)} />
          </FormField>
        </div>
        <FormField label="Items (optional)" htmlFor="online-items" hint="For example: 2 Cappuccino, 1 Brownie">
          <input id="online-items" className={formInputClass} value={items} maxLength={300} onChange={(event) => setItems(event.target.value)} autoComplete="off" />
        </FormField>
      </ModalSection>
      <ModalSection number={2} title="Money">
        <div className={formTwoColumnClass}>
          <FormField label="Sales (₹)" htmlFor="online-sales" error={errors.sales} hint="The order amount shown in the partner app.">
            <input id="online-sales" className={formInputClass} inputMode="decimal" value={sales} onChange={(event) => setSales(cleanAmount(event.target.value))} aria-invalid={Boolean(errors.sales)} autoComplete="off" />
          </FormField>
          <FormField label="Kept by the app (₹)" htmlFor="online-deductions" error={errors.deductions} hint="Commission, fees and taxes. Leave empty if you don't know yet.">
            <input id="online-deductions" className={formInputClass} inputMode="decimal" value={deductions} onChange={(event) => setDeductions(cleanAmount(event.target.value))} aria-invalid={Boolean(errors.deductions)} autoComplete="off" />
          </FormField>
        </div>
        <p className={styles["online-payout-line"]} role="status">
          Your payout: <b>{salesAmount && deductionsAmount !== null && deductionsAmount <= salesAmount ? money(sum([salesAmount, -deductionsAmount])) : "—"}</b>
        </p>
        <FormField label="Note (optional)" htmlFor="online-note">
          <input id="online-note" className={formInputClass} value={note} maxLength={200} onChange={(event) => setNote(event.target.value)} autoComplete="off" />
        </FormField>
      </ModalSection>
    </AdminModal>
  );
}
