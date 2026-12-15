/* Live orders, from Supabase: today's orders and any still being looked after, grouped by table,
   moving New → Preparing → Ready → Served with one tap. The same steps as her kitchen screen (kitchen.js),
   so staff see the same thing in both places. Fetched again every 5 seconds, like the kitchen screen. */
import { useEffect, useMemo, useState } from "react";
import { BellRing, ChefHat, CircleCheck, ConciergeBell, Cookie, CupSoda, Gift, XCircle } from "lucide-react";
import { StatCard, StatCardRow } from "../components/StatCard";
import { SectionCard } from "../components/SectionCard";
import { FilterPills } from "../components/FilterPills";
import { AdminButton } from "../components/AdminButton";
import { useAdminToast } from "../components/useAdminToast";
import { problemMessage } from "../supabase/adminSupabaseRequests";
import { useSupabaseData } from "../supabase/useSupabaseData";
import { startOfDay } from "../sample-data/sampleCafeHistory";
import { canCancelOrders, useStaffMember } from "../supabase/useAdminSession";
import { cancelOrder, moveOrderOn, readLiveOrders, type LiveOrder, type LiveOrderStatus } from "./useLiveOrders";
import { CancelOrderModal } from "./CancelOrderModal";
import styles from "./LiveOrdersPage.module.css";

const REFRESH_EVERY_MS = 5_000;

type OrderFilterKey = "active" | "placed" | "preparing" | "ready" | "served";

const ACTIVE_STATUSES: LiveOrderStatus[] = ["placed", "preparing", "ready"];
// Like her kitchen screen: a served order stays on screen until its wheel treat is served too
const isStillActive = (order: LiveOrder) => ACTIVE_STATUSES.includes(order.status) || Boolean(order.prize && !order.prizeGiven);
const STATUS_LABEL: Record<LiveOrderStatus, string> = {
  placed: "New", preparing: "Preparing", ready: "Ready", served: "Served",
};
const NEXT_STEP: Partial<Record<LiveOrderStatus, { buttonLabel: string; nextStatus: LiveOrderStatus }>> = {
  placed: { buttonLabel: "Start preparing", nextStatus: "preparing" },
  preparing: { buttonLabel: "Mark ready", nextStatus: "ready" },
  ready: { buttonLabel: "Mark served", nextStatus: "served" },
};
// Most urgent first when sorting tables
const URGENCY: Record<LiveOrderStatus, number> = { placed: 0, ready: 1, preparing: 2, served: 3 };

const rupees = (amount: number) => "₹" + amount.toLocaleString("en-IN");
const clockTime = (time: number) => new Date(time).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
function minutesAgo(time: number, now: number) {
  const minutes = Math.floor((now - time) / 60_000);
  if (minutes < 1) return "just now";
  return minutes === 1 ? "1 min ago" : `${minutes} min ago`;
}

function orderMatchesSearch(order: LiveOrder, searchText: string) {
  const words = searchText.trim().toLowerCase().replace(/^table\s+/, "").replace(/^#/, "");
  if (!words) return true;
  return String(order.table) === words
    || String(order.number).includes(words)
    || order.customerName.toLowerCase().includes(words)
    || order.items.some((item) => item.name.toLowerCase().includes(words));
}

export function LiveOrdersPage({ searchText }: { searchText: string }) {
  const { state, reload } = useSupabaseData(readLiveOrders, REFRESH_EVERY_MS);
  if (state.status === "loading") return <p className={styles["live-orders-status-message"]} role="status">Loading orders…</p>;
  if (state.status === "problem") {
    return (
      <div className={styles["live-orders-status-message"]} role="alert">
        <p>We couldn't load the orders. {state.message}</p>
        <AdminButton variant="secondary" onClick={() => void reload()}>Try again</AdminButton>
      </div>
    );
  }
  return <LiveOrdersBoard orders={state.data} isStale={state.isStale} reload={reload} searchText={searchText} />;
}

function LiveOrdersBoard({ orders, isStale, reload, searchText }: { orders: LiveOrder[]; isStale: boolean; reload: () => Promise<void>; searchText: string }) {
  const [activeFilter, setActiveFilter] = useState<OrderFilterKey>("active");
  const [now, setNow] = useState(Date.now());
  const [movingOrderId, setMovingOrderId] = useState(""); // the order being moved on, so its button can't be pressed twice
  const [orderToCancel, setOrderToCancel] = useState<LiveOrder | null>(null);
  const [isCancelling, setIsCancelling] = useState(false);
  const canCancel = canCancelOrders(useStaffMember());
  const { toast, showToast } = useAdminToast();

  async function saveCancel(order: LiveOrder, reason: string) {
    setIsCancelling(true);
    try {
      const { tableFreed } = await cancelOrder(order, reason);
      showToast(`Order #${order.number} cancelled${tableFreed ? `. Table ${order.table} is free again` : ""}`);
      setOrderToCancel(null);
      await reload();
    } catch (problem) {
      showToast(problemMessage(problem), "error");
      await reload();
    } finally {
      setIsCancelling(false);
    }
  }

  // Keep "3 min ago" up to date
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const countOf = (status: LiveOrderStatus) => orders.filter((order) => order.status === status).length;
  const newOrders = orders.filter((order) => order.status === "placed");
  const oldestNewOrder = newOrders.reduce<LiveOrder | null>((oldest, order) => (!oldest || order.placedAt < oldest.placedAt ? order : oldest), null);
  const todayStart = startOfDay(now);
  const todaysOrders = orders.filter((order) => order.placedAt >= todayStart);
  const todaysSales = todaysOrders.reduce((sum, order) => sum + order.total, 0);
  const servedToday = todaysOrders.filter((order) => order.status === "served").length;

  const tableGroups = useMemo(() => {
    const visibleOrders = orders
      .filter((order) => (activeFilter === "active" ? isStillActive(order) : order.status === activeFilter && (activeFilter !== "served" || order.placedAt >= todayStart)))
      .filter((order) => orderMatchesSearch(order, searchText))
      .sort((a, b) => a.placedAt - b.placedAt);
    const ordersByTable = new Map<number, LiveOrder[]>();
    for (const order of visibleOrders) ordersByTable.set(order.table, [...(ordersByTable.get(order.table) ?? []), order]);
    return [...ordersByTable.entries()]
      .map(([table, tableOrders]) => ({
        table,
        orders: tableOrders,
        urgency: Math.min(...tableOrders.map((order) => URGENCY[order.status])),
        firstPlacedAt: tableOrders[0].placedAt,
      }))
      .sort((a, b) => a.urgency - b.urgency || a.firstPlacedAt - b.firstPlacedAt);
  }, [orders, activeFilter, searchText, todayStart]);

  async function moveOn(order: LiveOrder) {
    if (movingOrderId) return;
    setMovingOrderId(order.id);
    try {
      const moved = await moveOrderOn(order);
      if (!moved) showToast(`Order #${order.number} had already moved on. Showing it as it is now.`);
      await reload();
    } catch (problem) {
      showToast(problemMessage(problem), "error");
    } finally {
      setMovingOrderId("");
    }
  }

  const filterOptions: { key: OrderFilterKey; label: string; count: number }[] = [
    { key: "active", label: "Active", count: orders.filter(isStillActive).length },
    { key: "placed", label: "New", count: countOf("placed") },
    { key: "preparing", label: "Preparing", count: countOf("preparing") },
    { key: "ready", label: "Ready", count: countOf("ready") },
    { key: "served", label: "Served today", count: servedToday },
  ];

  return (
    <>
      <StatCardRow>
        <StatCard
          label="New orders" value={newOrders.length} Icon={BellRing} isHighlighted={newOrders.length > 0}
          note={oldestNewOrder ? `Oldest waiting ${minutesAgo(oldestNewOrder.placedAt, now)}` : "Nothing waiting"}
        />
        <StatCard label="Preparing" value={countOf("preparing")} Icon={ChefHat} note="In the kitchen now" />
        <StatCard label="Ready to serve" value={countOf("ready")} Icon={ConciergeBell} note="Take these to the table" />
        <StatCard label="Served today" value={servedToday} Icon={CircleCheck} note={`${rupees(todaysSales)} in ${todaysOrders.length} ${todaysOrders.length === 1 ? "order" : "orders"} today`} />
      </StatCardRow>

      {isStale && <p className={styles["live-orders-stale-note"]} role="status">We can't reach the server right now, so this list may be out of date. It will catch up by itself.</p>}

      <SectionCard
        title="Orders by table"
        subtitle="Oldest first inside each table. Tap the button to move an order on. Updates by itself every few seconds."
        tools={<FilterPills options={filterOptions} activeKey={activeFilter} onChange={setActiveFilter} groupLabel="Show orders" />}
      >
        {tableGroups.length === 0 ? (
          <p className={styles["empty-orders-message"]}>
            {searchText.trim() ? `No orders match "${searchText.trim()}".` : "No orders here right now. New orders appear here as soon as a table orders."}
          </p>
        ) : (
          <div className={styles["table-group-grid"]}>
            {tableGroups.map((group) => {
              const guestNames = [...new Set(group.orders.map((order) => order.customerName))].join(", ");
              const tableTotal = group.orders.reduce((sum, order) => sum + order.total, 0);
              return (
                <article key={group.table} className={styles["table-group-card"]} aria-label={`Table ${group.table}`}>
                  <header className={styles["table-group-header"]}>
                    <div>
                      <h3 className={styles["table-group-name"]}>Table {group.table}</h3>
                      <p className={styles["table-group-guests"]}>{guestNames}</p>
                    </div>
                    <p className={styles["table-group-summary"]}>
                      {group.orders.length} {group.orders.length === 1 ? "order" : "orders"}
                      <b>{rupees(tableTotal)}</b>
                    </p>
                  </header>

                  {group.orders.map((order) => {
                    const step = NEXT_STEP[order.status];
                    const treatToServe = order.status === "served" && order.prize && !order.prizeGiven;
                    return (
                      <section key={order.id} className={`${styles["order-block"]} ${styles[`order-block-${order.status}`] ?? ""}`}>
                        <div className={styles["order-block-top"]}>
                          <p className={styles["order-number-and-time"]}>
                            <b>#{order.number}</b> · {clockTime(order.placedAt)} · {minutesAgo(order.placedAt, now)}
                          </p>
                          <span className={`${styles["order-status-pill"]} ${styles[`order-status-pill-${order.status}`] ?? ""}`}>
                            {treatToServe ? "Treat to serve" : STATUS_LABEL[order.status]}
                          </span>
                        </div>

                        <ul className={styles["order-item-list"]}>
                          {order.items.map((item) => (
                            <li key={item.id} className={styles["order-item-row"]}>
                              <span><b className={styles["order-item-qty"]}>{item.qty} ×</b> {item.name}</span>
                              <span className={styles["order-item-price"]}>{rupees(item.price * item.qty)}</span>
                            </li>
                          ))}
                        </ul>

                        {order.freeDessertName && (
                          <p className={styles["order-note-treat"]}>
                            <Cookie aria-hidden="true" strokeWidth={1.8} />
                            Free treat (stars): <b>{order.freeDessertName}</b> (−{rupees(order.dessertOff)})
                          </p>
                        )}

                        {order.freeDrinkName && (
                          <p className={styles["order-note-treat"]}>
                            <CupSoda aria-hidden="true" strokeWidth={1.8} />
                            Free treat (stars): <b>{order.freeDrinkName}</b> (−{rupees(order.drinkOff)})
                          </p>
                        )}

                        {(order.prize || order.spin) && (
                          <p className={styles["order-note-treat"]}>
                            <Gift aria-hidden="true" strokeWidth={1.8} />
                            {order.prize ? <>Free treat from the wheel: <b>{order.prize}</b>{order.prizeGiven ? " (served)" : ""}</> : "Wheel treat: the customer hasn't spun yet"}
                          </p>
                        )}

                        <div className={styles["order-block-bottom"]}>
                          <p className={styles["order-total"]}>
                            Total <b>{rupees(order.total)}</b>
                            {order.discount > 0 && <span> · {order.usedReward && !order.dessertOff && !order.drinkOff ? `star reward ${order.percent}% off` : `${order.percent}% off`}</span>}
                          </p>
                          <div className={styles["order-actions"]}>
                            {canCancel && (
                              <button type="button" className={styles["order-cancel-button"]} disabled={Boolean(movingOrderId) || isCancelling} onClick={() => setOrderToCancel(order)}>
                                <XCircle aria-hidden="true" strokeWidth={1.8} />Cancel order
                              </button>
                            )}
                            {(step || treatToServe) && (
                              <button type="button" className={styles["order-next-step-button"]} disabled={Boolean(movingOrderId)} aria-busy={movingOrderId === order.id} onClick={() => void moveOn(order)}>
                                {movingOrderId === order.id ? "Saving…" : treatToServe ? "Treat served" : step?.buttonLabel}
                              </button>
                            )}
                          </div>
                        </div>
                      </section>
                    );
                  })}
                </article>
              );
            })}
          </div>
        )}
      </SectionCard>
      {orderToCancel && (
        <CancelOrderModal
          order={orderToCancel}
          isSaving={isCancelling}
          onCancelOrder={(reason) => void saveCancel(orderToCancel, reason)}
          onClose={() => setOrderToCancel(null)}
        />
      )}
      {toast}
    </>
  );
}
