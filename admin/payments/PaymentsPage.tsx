/* Payments: every real order's bill from the last 30 days, waiting to pay or paid, with how it was paid.
   Staff mark counter payments as paid here. Once every order on a table is paid, the table is free again. */
import { useState } from "react";
import { Banknote, CreditCard, Hourglass, IndianRupee, ReceiptText, Smartphone, Wallet } from "lucide-react";
import { StatCard, StatCardRow } from "../components/StatCard";
import { SectionCard } from "../components/SectionCard";
import { FilterPills } from "../components/FilterPills";
import { PillSelect } from "../components/PillSelect";
import { StatusPill } from "../components/StatusPill";
import { DataTable } from "../components/DataTable";
import { RowActionsMenu } from "../components/RowActionsMenu";
import { AdminButton } from "../components/AdminButton";
import { useAdminToast } from "../components/useAdminToast";
import { DAY, dayAndTime, rupees, startOfDay, type HistoryOrder, type PaymentMethod } from "../sample-data/sampleCafeHistory";
import { problemMessage } from "../supabase/adminSupabaseRequests";
import { useSupabaseData } from "../supabase/useSupabaseData";
import { markBillPaid, readPayments } from "./usePaymentsData";
import { OrderBillModal } from "./OrderBillModal";
import styles from "./PaymentsPage.module.css";

type PeriodKey = "today" | "7-days" | "30-days";
type BillStatus = "waiting" | "paid";
type StatusFilterKey = "all" | BillStatus;
const PERIOD_DAYS: Record<PeriodKey, number> = { today: 1, "7-days": 7, "30-days": 30 };
const STATUS_PILL: Record<BillStatus, { label: string; tone: "sage" | "orange" }> = {
  paid: { label: "Paid", tone: "sage" },
  waiting: { label: "Waiting to pay", tone: "orange" },
};
const PAGE_SIZE = 30;
const REFRESH_EVERY_MS = 15_000; // new orders show up by themselves
const statusOf = (order: HistoryOrder): BillStatus => (order.paymentStatus === "waiting" ? "waiting" : "paid");

export function PaymentsPage({ searchText }: { searchText: string }) {
  const { state, reload } = useSupabaseData(readPayments, REFRESH_EVERY_MS);
  if (state.status === "loading") return <p className={styles["payments-status-message"]} role="status">Loading bills…</p>;
  if (state.status === "problem") {
    return (
      <div className={styles["payments-status-message"]} role="alert">
        <p>We couldn't load the bills. {state.message}</p>
        <AdminButton variant="secondary" onClick={() => void reload()}>Try again</AdminButton>
      </div>
    );
  }
  return <PaymentsBoard orders={state.data} isStale={state.isStale} reload={reload} searchText={searchText} />;
}

function PaymentsBoard({ orders, isStale, reload, searchText }: { orders: HistoryOrder[]; isStale: boolean; reload: () => Promise<void>; searchText: string }) {
  const [period, setPeriod] = useState<PeriodKey>("7-days");
  const [statusFilter, setStatusFilter] = useState<StatusFilterKey>("all");
  const [shownCount, setShownCount] = useState(PAGE_SIZE);
  const [billToShow, setBillToShow] = useState<HistoryOrder | null>(null);
  const [payingId, setPayingId] = useState<string | null>(null);
  const { toast, showToast } = useAdminToast();

  const periodStart = startOfDay(Date.now()) - (PERIOD_DAYS[period] - 1) * DAY;
  const ordersInPeriod = orders.filter((order) => order.placedAt >= periodStart);
  const words = searchText.trim().toLowerCase().replace(/^#/, "");
  const visibleOrders = ordersInPeriod
    .filter((order) => statusFilter === "all" || statusOf(order) === statusFilter)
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
        <StatCard label="Paid by UPI" value={`${upiShare}%`} Icon={Smartphone} note={`Cash ${rupees(paidBy("Cash"))} · Card ${rupees(paidBy("Card"))}`} />
        <StatCard label="Average bill" value={rupees(paidOrders.length ? Math.round(collected / paidOrders.length) : 0)} Icon={Wallet} note={<a href="#/refunds" className={styles["stat-card-link"]}>See refunds & complaints</a>} />
      </StatCardRow>

      {isStale && <p className={styles["payments-stale-note"]} role="status">We can't reach the server right now, so the bills may be out of date. They will catch up by themselves.</p>}

      <SectionCard
        title="Bills"
        subtitle="Waiting to pay comes first. When every order on a table is paid, the table is free for the next guests."
        tools={
          <div className={styles["payments-filter-row"]}>
            <PillSelect
              label="Period"
              value={period}
              onChange={(value) => changeFilter(() => setPeriod(value))}
              options={[{ value: "today", label: "Today" }, { value: "7-days", label: "Last 7 days" }, { value: "30-days", label: "Last 30 days" }]}
            />
            <FilterPills
              groupLabel="Show bills"
              activeKey={statusFilter}
              onChange={(key) => changeFilter(() => setStatusFilter(key))}
              options={[
                { key: "all", label: "All", count: ordersInPeriod.length },
                { key: "waiting", label: "Waiting", count: countOf("waiting") },
                { key: "paid", label: "Paid", count: countOf("paid") },
              ]}
            />
          </div>
        }
      >
        <DataTable
          caption="Bills"
          rows={visibleOrders.slice(0, shownCount)}
          rowKey={(order) => order.id}
          isRowHighlighted={(order) => statusOf(order) === "waiting"}
          emptyMessage={words ? `No bills match "${searchText.trim()}".` : "No bills here."}
          columns={[
            { key: "order", header: "Order", isMainColumn: true, render: (order) => <span className={styles["order-cell"]}><b>#{order.number}</b><small>{dayAndTime(order.placedAt)}</small></span> },
            { key: "table", header: "Table", render: (order) => `Table ${order.table}` },
            { key: "customer", header: "Customer", render: (order) => order.customerName },
            { key: "method", header: "Paid by", align: "center", isHiddenOnSmallTablet: true, render: (order) => order.paymentMethod ?? "—" },
            {
              key: "amount", header: "Amount", align: "end", render: (order) => (
                <span className={styles["amount-cell"]}>
                  <b>{rupees(order.total)}</b>
                  {order.discount > 0 && <small>{order.usedReward ? "star reward" : `${order.percent}% off`}</small>}
                </span>
              ),
            },
            { key: "status", header: "Status", align: "center", render: (order) => <StatusPill tone={STATUS_PILL[statusOf(order)].tone}>{STATUS_PILL[statusOf(order)].label}</StatusPill> },
            {
              key: "actions", header: "", render: (order) => (
                <RowActionsMenu
                  menuLabel={`Order #${order.number} actions`}
                  actions={[
                    { label: "Paid by UPI", Icon: Smartphone, isHidden: statusOf(order) !== "waiting" || payingId !== null, onSelect: () => void markPaid(order, "UPI") },
                    { label: "Paid by cash", Icon: Banknote, isHidden: statusOf(order) !== "waiting" || payingId !== null, onSelect: () => void markPaid(order, "Cash") },
                    { label: "Paid by card", Icon: CreditCard, isHidden: statusOf(order) !== "waiting" || payingId !== null, onSelect: () => void markPaid(order, "Card") },
                    { label: "View bill", Icon: ReceiptText, onSelect: () => setBillToShow(order) },
                  ]}
                />
              ),
            },
          ]}
        />
        {visibleOrders.length > shownCount && (
          <div className={styles["show-more-row"]}>
            <AdminButton variant="secondary" onClick={() => setShownCount(shownCount + PAGE_SIZE)}>
              Show more ({visibleOrders.length - shownCount} left)
            </AdminButton>
          </div>
        )}
      </SectionCard>

      {billToShow && <OrderBillModal order={billToShow} onClose={() => setBillToShow(null)} />}
      {toast}
    </>
  );
}
