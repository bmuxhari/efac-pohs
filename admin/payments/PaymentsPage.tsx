/* Payments: every real order's bill from the last 30 days, waiting to pay, paid or cancelled, with how it was paid.
   Staff mark counter payments as paid here. Once every order on a table is paid, the table is free again.
   The owner or a manager can cancel a bill that isn't paid (an emergency), with the reason. */
import { useEffect, useState } from "react";
import { BadgeIndianRupee, CreditCard, Hourglass, IndianRupee, QrCode, ReceiptText, Wallet, XCircle } from "lucide-react";
import { StatCard, StatCardRow } from "../components/StatCard";
import { SectionCard } from "../components/SectionCard";
import { FilterPills } from "../components/FilterPills";
import { PillSelect } from "../components/PillSelect";
import { StatusPill } from "../components/StatusPill";
import { DataTable } from "../components/DataTable";
import { AdminButton } from "../components/AdminButton";
import { CustomerName } from "../components/CustomerName";
import { useAdminToast } from "../components/useAdminToast";
import { DAY, dayAndTime, rupees, startOfDay, type HistoryOrder, type PaymentMethod } from "../sample-data/sampleCafeHistory";
import { problemMessage } from "../supabase/adminSupabaseRequests";
import { useSupabaseData } from "../supabase/useSupabaseData";
import { canCancelOrders, canChangeServiceCharge, useStaffMember } from "../supabase/useAdminSession";
import { cancelOrder } from "../live-orders/useLiveOrders";
import { CancelOrderModal } from "../live-orders/CancelOrderModal";
import { DateRangePicker, dateFromText, dateText, shortDay, type DateRange } from "../components/DateRangePicker";
import { lastDaysRange, markBillPaid, readPaymentsPage, setServiceCharge, type PaymentRange, type PaymentsData } from "./usePaymentsData";
import { OrderBillModal } from "./OrderBillModal";
import styles from "./PaymentsPage.module.css";

type PeriodKey = "today" | "yesterday" | "7-days" | "30-days" | "custom";
type BillStatus = "waiting" | "paid" | "cancelled";
type StatusFilterKey = "all" | BillStatus; // "all" is paid and yet to pay; cancelled bills have their own filter
const PERIOD_OPTIONS: { value: PeriodKey; label: string }[] = [
  { value: "today", label: "Today" }, { value: "yesterday", label: "Yesterday" },
  { value: "7-days", label: "Last 7 days" }, { value: "30-days", label: "Last 30 days" }, { value: "custom", label: "Choose dates…" },
];

/* The dates a choice means: one day, the last few days, or From / To on the calendar (both days included) */
export function paymentRangeFor(choice: PeriodKey, custom: DateRange, now = Date.now()): PaymentRange & { label: string } {
  const today = startOfDay(now);
  const named = (from: number, to: number, label: string) => ({ key: `${choice}:${from}:${to}`, from, to, label });
  if (choice === "yesterday") return named(today - DAY, today, `Yesterday, ${shortDay(today - DAY)}`);
  if (choice === "7-days") { const r = lastDaysRange(7, now); return named(r.from, r.to, `${shortDay(r.from)} to today`); }
  if (choice === "30-days") { const r = lastDaysRange(30, now); return named(r.from, r.to, `${shortDay(r.from)} to today`); }
  if (choice === "custom") {
    const from = dateFromText(custom.from), to = dateFromText(custom.to, 1);
    return named(from, to, custom.from === custom.to ? shortDay(from) : `${shortDay(from)} to ${shortDay(to - DAY)}`);
  }
  return named(today, today + DAY, `Today, ${shortDay(today)}`);
}
const STATUS_PILL: Record<BillStatus, { label: string; tone: "sage" | "orange" | "grey" }> = {
  paid: { label: "Paid", tone: "sage" },
  waiting: { label: "Yet to pay", tone: "orange" },
  cancelled: { label: "Cancelled", tone: "grey" },
};
const PAGE_SIZE = 30;
const REFRESH_EVERY_MS = 15_000; // new orders show up by themselves
// the "Mark paid" buttons in each waiting bill's row: an icon and a colour for each way to pay, no text
// (UPI: scan the QR code, purple; Cash: a rupee coin, green; Card: blue). The "Paid by" column uses the same.
const PAY_BUTTONS: { method: PaymentMethod; label: string; Icon: typeof QrCode; colourClass: string }[] = [
  { method: "UPI", label: "Paid by UPI", Icon: QrCode, colourClass: "pay-upi" },
  { method: "Cash", label: "Paid by cash", Icon: BadgeIndianRupee, colourClass: "pay-cash" },
  { method: "Card", label: "Paid by card", Icon: CreditCard, colourClass: "pay-card" },
];
const PAY_LOOK = Object.fromEntries(PAY_BUTTONS.map((button) => [button.method, button])) as Partial<Record<PaymentMethod, (typeof PAY_BUTTONS)[number]>>;
const statusOf = (order: HistoryOrder): BillStatus =>
  order.paymentStatus === "cancelled" ? "cancelled" : order.paymentStatus === "waiting" ? "waiting" : "paid";

export function PaymentsPage({ searchText }: { searchText: string }) {
  const [choice, setChoice] = useState<PeriodKey>("7-days");
  const [custom, setCustom] = useState<DateRange>(() => ({ from: dateText(Date.now()), to: dateText(Date.now()) }));
  const range = paymentRangeFor(choice, custom);
  const { state, reload } = useSupabaseData(() => readPaymentsPage(range), REFRESH_EVERY_MS, { onlyWhenChanged: true });
  const readFor = state.status === "ready" ? state.data.range.key : "";
  // new dates read again; an answer that comes back for older dates is read again too
  useEffect(() => { if (state.status === "ready" && readFor !== range.key) void reload(); }, [range.key, readFor, state.status, reload]);
  if (state.status === "loading") return <p className={styles["payments-status-message"]} role="status">Loading bills…</p>;
  if (state.status === "problem") {
    return (
      <div className={styles["payments-status-message"]} role="alert">
        <p>We couldn't load the bills. {state.message}</p>
        <AdminButton variant="secondary" onClick={() => void reload()}>Try again</AdminButton>
      </div>
    );
  }
  return (
    <PaymentsBoard
      data={state.data} isStale={state.isStale} reload={reload} searchText={searchText}
      choice={choice} onChoose={setChoice} custom={custom} onCustom={setCustom} rangeLabel={range.label}
      isLoadingNewDates={readFor !== range.key}
    />
  );
}

export function PaymentsBoard({ data, isStale, reload, searchText, choice, onChoose, custom, onCustom, rangeLabel, isLoadingNewDates = false }: {
  data: PaymentsData; isStale: boolean; reload: () => Promise<void>; searchText: string;
  choice: PeriodKey; onChoose: (choice: PeriodKey) => void; custom: DateRange; onCustom: (dates: DateRange) => void;
  rangeLabel: string; isLoadingNewDates?: boolean;
}) {
  const { bills: ordersInPeriod, olderUnpaid } = data;
  const [statusFilter, setStatusFilter] = useState<StatusFilterKey>("all");
  const [showsOlderUnpaid, setShowsOlderUnpaid] = useState(false);
  const [shownCount, setShownCount] = useState(PAGE_SIZE);
  const [billToShow, setBillToShow] = useState<HistoryOrder | null>(null);
  const [payingId, setPayingId] = useState<string | null>(null);
  const [billToCancel, setBillToCancel] = useState<HistoryOrder | null>(null);
  const [isCancelling, setIsCancelling] = useState(false);
  const [isSavingCharge, setIsSavingCharge] = useState(false);
  const staffMember = useStaffMember();
  const canCancel = canCancelOrders(staffMember);
  const { toast, showToast } = useAdminToast();

  // the open bill as it is now, so it follows a change made here or by someone else
  const openBill = billToShow && ([...ordersInPeriod, ...olderUnpaid].find((order) => order.id === billToShow.id) ?? billToShow);

  async function changeServiceCharge(order: HistoryOrder, isOn: boolean) {
    setIsSavingCharge(true);
    try {
      const { total } = await setServiceCharge(order, isOn);
      showToast(`Service charge ${isOn ? "added to" : "removed from"} order #${order.number}. The total is now ${rupees(total)}`);
    } catch (problem) {
      showToast(problemMessage(problem), "error");
    }
    await reload(); // after a problem too: someone may have marked it paid
    setIsSavingCharge(false);
  }

  async function saveCancel(order: HistoryOrder, reason: string) {
    setIsCancelling(true);
    try {
      const { tableFreed } = await cancelOrder(order, reason);
      showToast(`Order #${order.number} cancelled${tableFreed ? `. Table ${order.table} is free again` : ""}`);
      setBillToCancel(null);
      await reload();
    } catch (problem) {
      showToast(problemMessage(problem), "error");
      await reload();
    } finally {
      setIsCancelling(false);
    }
  }

  const words = searchText.trim().toLowerCase().replace(/^#/, "");
  // All: paid and yet to pay. Unpaid bills from before these dates join in when asked for ("Show them").
  const withOlder = showsOlderUnpaid && (statusFilter === "all" || statusFilter === "waiting") ? [...ordersInPeriod, ...olderUnpaid] : ordersInPeriod;
  const visibleOrders = withOlder
    .filter((order) => (statusFilter === "all" ? statusOf(order) !== "cancelled" : statusOf(order) === statusFilter))
    .filter((order) => !words || String(order.number).includes(words) || order.customerName.toLowerCase().includes(words) || `table ${order.table}` === words || String(order.table) === words)
    .sort((a, b) => (a.paymentStatus === "waiting" ? 0 : 1) - (b.paymentStatus === "waiting" ? 0 : 1) || b.placedAt - a.placedAt);

  const paidOrders = ordersInPeriod.filter((order) => statusOf(order) === "paid");
  const collected = paidOrders.reduce((sum, order) => sum + order.total, 0);
  const waiting = ordersInPeriod.filter((order) => statusOf(order) === "waiting");
  const paidBy = (method: PaymentMethod) => paidOrders.filter((order) => order.paymentMethod === method).reduce((sum, order) => sum + order.total, 0);
  const upiShare = collected ? Math.round((paidBy("UPI") / collected) * 100) : 0;
  const countOf = (status: BillStatus) => ordersInPeriod.filter((order) => statusOf(order) === status).length;

  async function markPaid(order: HistoryOrder, method: PaymentMethod) {
    setPayingId(order.id);
    try {
      const { tableFreed } = await markBillPaid(order, method);
      showToast(`Order #${order.number} paid by ${method}${tableFreed ? `. Table ${order.table} is free for the next guests` : ""}`);
      await reload();
    } catch (problem) {
      showToast(problemMessage(problem), "error");
      await reload(); // someone may have marked it already
    } finally {
      setPayingId(null);
    }
  }
  function changeFilter(update: () => void) { update(); setShownCount(PAGE_SIZE); }

  return (
    <>
      <StatCardRow>
        <StatCard label="Collected" value={rupees(collected)} Icon={IndianRupee} note={`${paidOrders.length} paid ${paidOrders.length === 1 ? "order" : "orders"}`} />
        <StatCard label="Waiting to pay" value={waiting.length} Icon={Hourglass} isHighlighted={waiting.length > 0} note={waiting.length ? `${rupees(waiting.reduce((sum, order) => sum + order.total, 0))} to collect` : "Nothing to collect"} />
        <StatCard label="Paid by UPI" value={`${upiShare}%`} Icon={QrCode} note={`Cash ${rupees(paidBy("Cash"))} · Card ${rupees(paidBy("Card"))}`} />
        <StatCard label="Average bill" value={rupees(paidOrders.length ? Math.round(collected / paidOrders.length) : 0)} Icon={Wallet} note={<a href="#/refunds" className={styles["stat-card-link"]}>See refunds & complaints</a>} />
      </StatCardRow>

      {isStale && <p className={styles["payments-stale-note"]} role="status">We can't reach the server right now, so the bills may be out of date. They will catch up by themselves.</p>}

      <SectionCard
        title="Bills"
        subtitle="Waiting to pay comes first. When every order on a table is paid, the table is free for the next guests."
        tools={
          <div className={styles["payments-filter-row"]}>
            <PillSelect
              label="Dates"
              value={choice}
              onChange={(value) => changeFilter(() => onChoose(value))}
              options={PERIOD_OPTIONS}
            />
            <FilterPills
              groupLabel="Show bills"
              activeKey={statusFilter}
              onChange={(key) => changeFilter(() => setStatusFilter(key))}
              options={[
                { key: "all", label: "All", count: countOf("waiting") + countOf("paid") },
                { key: "waiting", label: "Yet to pay", count: countOf("waiting") },
                { key: "paid", label: "Paid", count: countOf("paid") },
                ...(countOf("cancelled") ? [{ key: "cancelled" as const, label: "Cancelled", count: countOf("cancelled") }] : []),
              ]}
            />
          </div>
        }
      >
        {choice === "custom" && (
          <DateRangePicker key={`${custom.from}:${custom.to}`} label="Bills between dates" value={custom} onApply={(dates) => changeFilter(() => onCustom(dates))} />
        )}
        <p className={styles["payments-range-label"]} role="status">
          {isLoadingNewDates ? "Loading…" : <>Showing <b>{rangeLabel}</b></>}
        </p>
        {olderUnpaid.length > 0 && statusFilter !== "paid" && statusFilter !== "cancelled" && (
          <p className={styles["older-unpaid-note"]} role="status">
            <Hourglass size={16} aria-hidden="true" />
            {showsOlderUnpaid
              ? <>Also showing {olderUnpaid.length} unpaid {olderUnpaid.length === 1 ? "bill" : "bills"} from before these dates.</>
              : <><b>{olderUnpaid.length} unpaid {olderUnpaid.length === 1 ? "bill" : "bills"}</b> from before these dates ({rupees(olderUnpaid.reduce((sum, order) => sum + order.total, 0))} to collect).</>}
            <button type="button" className={styles["older-unpaid-toggle"]} onClick={() => changeFilter(() => setShowsOlderUnpaid(!showsOlderUnpaid))}>
              {showsOlderUnpaid ? "Hide them" : "Show them"}
            </button>
          </p>
        )}
        <div className={isLoadingNewDates ? styles["payments-loading"] : undefined}>
        <DataTable
          caption="Bills"
          rows={visibleOrders.slice(0, shownCount)}
          rowKey={(order) => order.id}
          isRowHighlighted={(order) => statusOf(order) === "waiting"}
          emptyMessage={words ? `No bills match "${searchText.trim()}".` : "No bills here."}
          columns={[
            { key: "order", header: "Order", isMainColumn: true, render: (order) => <span className={styles["order-cell"]}><b>#{order.number}</b><small>{dayAndTime(order.placedAt)}</small></span> },
            { key: "table", header: "Table", render: (order) => `Table ${order.table}` },
            { key: "customer", header: "Customer", render: (order) => <CustomerName name={order.customerName} isInactive={order.isInactiveCustomer} /> },
            { key: "method", header: "Paid by", isHiddenOnSmallTablet: true, render: (order) => {
              const look = order.paymentMethod ? PAY_LOOK[order.paymentMethod] : undefined;
              if (!look) return order.paymentMethod ?? "—";
              return <span className={`${styles["paid-by-cell"]} ${styles[look.colourClass]}`}><look.Icon size={16} aria-hidden="true" />{order.paymentMethod}</span>;
            } },
            {
              key: "amount", header: "Amount", render: (order) => (
                <span className={styles["amount-cell"]}>
                  <b>{rupees(order.total)}</b>
                  {(order.dessertOff ?? 0) > 0 && <small>free dessert</small>}
                  {order.discount > 0 && <small>{order.usedReward && !order.dessertOff ? "star reward" : `${order.percent}% off`}</small>}
                </span>
              ),
            },
            {
              key: "status", header: "Status", render: (order) => (
                <span className={styles["status-cell"]} title={order.cancelReason ? `Cancelled: ${order.cancelReason}` : undefined}>
                  <StatusPill tone={STATUS_PILL[statusOf(order)].tone}>{STATUS_PILL[statusOf(order)].label}</StatusPill>
                  {order.cancelReason && <small>{order.cancelReason}</small>}
                </span>
              ),
            },
            {
              // one tap marks the bill paid: an icon button for each way to pay, named on hover; only while it waits to be paid
              key: "mark-paid", header: "Mark paid", render: (order) => statusOf(order) === "waiting" ? (
                <span className={styles["row-icon-buttons"]}>
                  {PAY_BUTTONS.map(({ method, label, Icon, colourClass }) => (
                    <AdminButton
                      key={method} variant="secondary" isSmall Icon={Icon} className={`${styles["row-icon-button"]} ${styles["pay-button"]} ${styles[colourClass]}`}
                      title={`${label} (order #${order.number})`} aria-label={`${label}, order #${order.number}`}
                      disabled={payingId !== null} onClick={() => void markPaid(order, method)}
                    />
                  ))}
                </span>
              ) : <span className={styles["row-icon-none"]}>—</span>,
            },
            {
              key: "bill", header: "Bill", render: (order) => (
                <AdminButton
                  variant="secondary" isSmall Icon={ReceiptText} className={styles["row-icon-button"]}
                  title={`View bill (order #${order.number})`} aria-label={`View bill, order #${order.number}`}
                  onClick={() => setBillToShow(order)}
                />
              ),
            },
            // owner and managers: cancel a bill that isn't paid yet (an emergency), with the reason
            ...(canCancel ? [{
              key: "cancel", header: "Cancel", render: (order: HistoryOrder) => statusOf(order) === "waiting" ? (
                <AdminButton
                  variant="secondary" isSmall Icon={XCircle} className={`${styles["row-icon-button"]} ${styles["row-cancel-button"]}`}
                  title={`Cancel order #${order.number}`} aria-label={`Cancel order #${order.number}`}
                  disabled={payingId !== null || isCancelling} onClick={() => setBillToCancel(order)}
                />
              ) : <span className={styles["row-icon-none"]}>—</span>,
            }] : []),
          ]}
        />
        {visibleOrders.length > shownCount && (
          <div className={styles["show-more-row"]}>
            <AdminButton variant="secondary" onClick={() => setShownCount(shownCount + PAGE_SIZE)}>
              Show more ({visibleOrders.length - shownCount} left)
            </AdminButton>
          </div>
        )}
        </div>
      </SectionCard>

      {openBill && (
        <OrderBillModal
          order={openBill}
          isSaving={isSavingCharge}
          onServiceCharge={canChangeServiceCharge(staffMember) ? (isOn) => void changeServiceCharge(openBill, isOn) : undefined}
          onClose={() => setBillToShow(null)}
        />
      )}
      {billToCancel && (
        <CancelOrderModal
          order={billToCancel}
          isSaving={isCancelling}
          onCancelOrder={(reason) => void saveCancel(billToCancel, reason)}
          onClose={() => setBillToCancel(null)}
        />
      )}
      {toast}
    </>
  );
}
