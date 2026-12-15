/* Live orders, from Supabase, grouped by table. Orders don't move through steps: once a customer places one, it is
   "New" here (and counted on the sidebar and the bell) until someone on the staff taps it to see it in full, or clears it
   on the bell; then it is "Seen" for everybody. Shows today's orders by default, or any dates (yesterday, this or last month, or From / To on the
   calendar), for all tables or one. Today is fetched again every 5 seconds, other dates every 30. */
import { useEffect, useMemo, useRef, useState } from "react";
import { Armchair, BellRing, ChevronDown, Clock, Cookie, CupSoda, Gift, IndianRupee, ReceiptText, XCircle } from "lucide-react";
import { StatCard, StatCardRow } from "../components/StatCard";
import { SectionCard } from "../components/SectionCard";
import { PillSelect } from "../components/PillSelect";
import { AdminButton } from "../components/AdminButton";
import { CustomerName } from "../components/CustomerName";
import { DateRangePicker, dateFromText, dateText, shortDay, type DateRange } from "../components/DateRangePicker";
import { useAdminToast } from "../components/useAdminToast";
import { problemMessage } from "../supabase/adminSupabaseRequests";
import { useSupabaseData } from "../supabase/useSupabaseData";
import { DAY, startOfDay } from "../sample-data/sampleCafeHistory";
import { canCancelOrders, useStaffMember } from "../supabase/useAdminSession";
import { CLEARED_FROM_BELL, OPEN_ORDER_EVENT, ORDERS_SEEN_EVENT, cancelOrder, markOrderSeen, readOrdersBetween, takeOrderToOpen, type LiveOrder, type OrderRange, type RangeOrders } from "./useLiveOrders";
import { readLiveToday, type LiveToday } from "./useLiveToday";
import { CancelOrderModal } from "./CancelOrderModal";
import { LiveOrderDetailsModal } from "./LiveOrderDetailsModal";
import styles from "./LiveOrdersPage.module.css";

const REFRESH_EVERY_MS = 5_000; // asks if anything changed; the orders are loaded again only then (adminLiveChanges.ts)
const RANGE_REFRESH_EVERY_MS = 30_000;
const TABLES_PER_PAGE = 30;
const SHOWN_ITEMS = 2; // items on a row; "+ N more" for the rest, all of them in the details

/* The dates shown: one day, a calendar month, or From / To on the calendar (both days included) */
export type DateChoice = "today" | "yesterday" | "this-month" | "last-month" | "custom";
const DATE_CHOICES: { value: DateChoice; label: string }[] = [
  { value: "today", label: "Today" }, { value: "yesterday", label: "Yesterday" },
  { value: "this-month", label: "This month" }, { value: "last-month", label: "Last month" }, { value: "custom", label: "Choose dates…" },
];
export function rangeFor(choice: DateChoice, custom: DateRange, now = Date.now()): OrderRange & { label: string } {
  const today = startOfDay(now), date = new Date(today);
  const named = (from: number, to: number, label: string) => ({ key: `${choice}:${from}:${to}`, from, to, label });
  const monthName = (time: number) => new Date(time).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
  if (choice === "yesterday") return named(today - DAY, today, `Yesterday, ${shortDay(today - DAY)}`);
  if (choice === "this-month") { const first = new Date(date.getFullYear(), date.getMonth(), 1).getTime(); return named(first, today + DAY, `${monthName(first)}, up to today`); }
  if (choice === "last-month") {
    const first = new Date(date.getFullYear(), date.getMonth() - 1, 1).getTime(), end = new Date(date.getFullYear(), date.getMonth(), 1).getTime();
    return named(first, end, monthName(first));
  }
  if (choice === "custom") {
    const from = dateFromText(custom.from), to = dateFromText(custom.to, 1);
    return named(from, to, custom.from === custom.to ? shortDay(from) : `${shortDay(from)} to ${shortDay(to - DAY)}`);
  }
  return named(today, today + DAY, `Today, ${shortDay(today)}`);
}

const rupees = (amount: number) => "₹" + amount.toLocaleString("en-IN");
const clockTime = (time: number) => new Date(time).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
/* On a row: the date and time it was placed, e.g. "14 Dec, 2:34 pm" */
const whenText = (time: number) => `${new Date(time).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}, ${clockTime(time)}`;

function orderMatchesSearch(order: LiveOrder, searchText: string) {
  const words = searchText.trim().toLowerCase().replace(/^table\s+/, "").replace(/^#/, "");
  if (!words) return true;
  return String(order.table) === words
    || String(order.number).includes(words)
    || order.customerName.toLowerCase().includes(words)
    || order.items.some((item) => item.name.toLowerCase().includes(words));
}

export function LiveOrdersPage({ searchText }: { searchText: string }) {
  const [dateChoice, setDateChoice] = useState<DateChoice>("today");
  const [custom, setCustom] = useState<DateRange>(() => ({ from: dateText(Date.now()), to: dateText(Date.now()) }));
  const range = rangeFor(dateChoice, custom);
  const isToday = dateChoice === "today";
  const today = useSupabaseData(readLiveToday, REFRESH_EVERY_MS, { onlyWhenChanged: true });
  // other dates: read only when picked (today's orders come with the 5-second read above)
  const ranged = useSupabaseData(() => (isToday ? Promise.resolve(null) : readOrdersBetween(range)), RANGE_REFRESH_EVERY_MS, { onlyWhenChanged: true });
  // new dates read again; an answer that comes back for older dates is read again too
  const rangedFor = ranged.state.status === "ready" ? ranged.state.data?.range.key ?? "today" : "";
  const wantedFor = isToday ? "today" : range.key;
  const reloadRanged = ranged.reload;
  useEffect(() => { if (ranged.state.status === "ready" && rangedFor !== wantedFor) void reloadRanged(); }, [wantedFor, rangedFor, ranged.state.status, reloadRanged]);

  // a notification cleared on the bell (AdminNotifications.tsx): its "New" tag goes straight away
  const reloadToday = today.reload;
  useEffect(() => {
    const follow = (event: Event) => { if ((event as CustomEvent).detail === CLEARED_FROM_BELL) { void reloadToday(); void reloadRanged(); } };
    window.addEventListener(ORDERS_SEEN_EVENT, follow);
    return () => window.removeEventListener(ORDERS_SEEN_EVENT, follow);
  }, [reloadToday, reloadRanged]);

  if (today.state.status === "loading") return <p className={styles["live-orders-status-message"]} role="status">Loading orders…</p>;
  if (today.state.status === "problem") {
    return (
      <div className={styles["live-orders-status-message"]} role="alert">
        <p>We couldn't load the orders. {today.state.message}</p>
        <AdminButton variant="secondary" onClick={() => void today.reload()}>Try again</AdminButton>
      </div>
    );
  }
  return (
    <LiveOrdersBoard
      today={today.state.data} isStale={today.state.isStale || (ranged.state.status === "ready" && ranged.state.isStale)}
      reload={async () => { await Promise.all([today.reload(), isToday ? Promise.resolve() : ranged.reload()]); }} searchText={searchText}
      ranged={!isToday && ranged.state.status === "ready" && rangedFor === range.key ? ranged.state.data : null}
      rangeProblem={!isToday && ranged.state.status === "problem" ? ranged.state.message : null}
      dateChoice={dateChoice} onDateChoice={setDateChoice} custom={custom} onCustom={setCustom} rangeLabel={range.label}
    />
  );
}

export function LiveOrdersBoard({ today, isStale, reload, searchText, ranged, rangeProblem = null, dateChoice, onDateChoice, custom, onCustom, rangeLabel, startTable = "all" }: {
  today: LiveToday; isStale: boolean; reload: () => Promise<void>; searchText: string;
  ranged: RangeOrders | null;        // other dates' orders; null for today, or while they load
  rangeProblem?: string | null;
  dateChoice: DateChoice; onDateChoice: (choice: DateChoice) => void; custom: DateRange; onCustom: (dates: DateRange) => void; rangeLabel: string;
  startTable?: string; // where the page opens (tests use this)
}) {
  const [tableChoice, setTableChoice] = useState(startTable); // "all" or a table number
  const [shownTables, setShownTables] = useState(TABLES_PER_PAGE);
  const [orderToCancel, setOrderToCancel] = useState<LiveOrder | null>(null);
  const [isCancelling, setIsCancelling] = useState(false);
  // orders opened on this screen: shown as seen straight away, before Supabase answers
  const [seenHere, setSeenHere] = useState<Set<string>>(() => new Set());
  const canCancel = canCancelOrders(useStaffMember());
  const { toast, showToast } = useAdminToast();
  const isNew = (order: LiveOrder) => order.isNew && !seenHere.has(order.id);

  const isToday = dateChoice === "today";
  const shownOrders = isToday ? today.orders : ranged?.orders ?? [];
  const isLoadingDates = !isToday && !ranged;
  const pickedTable = tableChoice === "all" ? null : Number(tableChoice);
  // the table choice: the café's tables, plus any other table number that has orders here
  const tableOptions = [...new Set([...today.tables, ...today.orders.map((order) => order.table), ...shownOrders.map((order) => order.table)])].sort((a, b) => a - b);

  // the top cards are always about today
  const todaySales = today.orders.reduce((sum, order) => sum + order.total, 0);
  const newCount = Math.max(0, today.newCount - today.orders.filter((order) => order.isNew && seenHere.has(order.id)).length);
  const newestNew = today.orders.filter(isNew).reduce<LiveOrder | null>((newest, order) => (!newest || order.placedAt > newest.placedAt ? order : newest), null);

  const visibleOrders = useMemo(() => shownOrders
    .filter((order) => pickedTable === null || order.table === pickedTable)
    .filter((order) => orderMatchesSearch(order, searchText))
    .sort((a, b) => a.placedAt - b.placedAt), [shownOrders, pickedTable, searchText]);
  const visibleTotal = visibleOrders.reduce((sum, order) => sum + order.total, 0);

  const tableGroups = useMemo(() => {
    const ordersByTable = new Map<number, LiveOrder[]>();
    for (const order of visibleOrders) ordersByTable.set(order.table, [...(ordersByTable.get(order.table) ?? []), order]);
    return [...ordersByTable.entries()]
      .map(([table, tableOrders]) => ({ table, orders: tableOrders, newCount: tableOrders.filter(isNew).length, lastPlacedAt: tableOrders[tableOrders.length - 1].placedAt }))
      // tables with new orders first, then the one that ordered last
      .sort((a, b) => Number(b.newCount > 0) - Number(a.newCount > 0) || b.lastPlacedAt - a.lastPlacedAt);
  }, [visibleOrders, seenHere]); // eslint-disable-line react-hooks/exhaustive-deps

  // a new table or dates starts from the first page of tables again
  useEffect(() => setShownTables(TABLES_PER_PAGE), [tableChoice, dateChoice, custom.from, custom.to]);

  // Open or closed tables: by default a table is open if it has a new order, or it's the one table picked.
  // A table staff open or close stays that way while the list refreshes.
  const [openTables, setOpenTables] = useState<Map<number, boolean>>(() => new Map());
  const isTableOpen = (group: { table: number; newCount: number }) => openTables.get(group.table) ?? (group.newCount > 0 || pickedTable !== null);
  const toggleTable = (group: { table: number; newCount: number }) => setOpenTables((current) => new Map(current).set(group.table, !isTableOpen(group)));

  // The order open in the details pop-up, read from the live list so it follows every change
  const [detailsOrderId, setDetailsOrderId] = useState<string | null>(null);
  const listedOrder = detailsOrderId ? shownOrders.find((order) => order.id === detailsOrderId) ?? today.orders.find((order) => order.id === detailsOrderId) ?? null : null;
  // opened from the bell: shown as the bell had it until this page's list has it (an order from another day may never be on it)
  const [fromBell, setFromBell] = useState<LiveOrder | null>(null);
  const detailsOrder = listedOrder ?? (fromBell && fromBell.id === detailsOrderId ? fromBell : null);
  useEffect(() => { if (listedOrder && fromBell) setFromBell(null); }, [listedOrder, fromBell]);

  /* Tapping an order opens it in full; the first time anyone opens it, it stops being new for everybody */
  async function openOrder(order: LiveOrder) {
    setDetailsOrderId(order.id);
    if (!isNew(order)) return;
    setSeenHere((current) => new Set(current).add(order.id));
    try {
      await markOrderSeen(order);
      window.dispatchEvent(new Event(ORDERS_SEEN_EVENT));
      await reload();
    } catch (problem) {
      setSeenHere((current) => { const next = new Set(current); next.delete(order.id); return next; });
      showToast(problemMessage(problem), "error");
    }
  }

  // A notification tapped on the bell opens its order here
  const openRef = useRef(openOrder);
  openRef.current = openOrder;
  useEffect(() => {
    const openAsked = () => {
      const order = takeOrderToOpen();
      if (!order) return;
      setFromBell(order);
      void openRef.current(order);
    };
    openAsked();
    window.addEventListener(OPEN_ORDER_EVENT, openAsked);
    return () => window.removeEventListener(OPEN_ORDER_EVENT, openAsked);
  }, []);

  async function saveCancel(order: LiveOrder, reason: string) {
    setIsCancelling(true);
    try {
      const { tableFreed } = await cancelOrder(order, reason);
      showToast(`Order #${order.number} cancelled${tableFreed ? `. Table ${order.table} is free again` : ""}`);
      setOrderToCancel(null);
      setDetailsOrderId(null);
      window.dispatchEvent(new Event(ORDERS_SEEN_EVENT));
      await reload();
    } catch (problem) {
      showToast(problemMessage(problem), "error");
      await reload();
    } finally {
      setIsCancelling(false);
    }
  }

  return (
    <>
      <StatCardRow>
        <StatCard
          label="New orders" value={newCount} Icon={BellRing} isHighlighted={newCount > 0}
          note={newCount ? (newestNew ? `Latest at ${clockTime(newestNew.placedAt)}. Tap an order to open it` : "Tap an order to open it") : "Nothing new"}
        />
        <StatCard label="Orders today" value={today.orders.length} Icon={ReceiptText} note={today.orders.length ? `First at ${clockTime(today.orders[0].placedAt)}` : "No orders yet today"} />
        <StatCard label="Sales today" value={rupees(todaySales)} Icon={IndianRupee} note="After offers and rewards" />
        <StatCard label="Tables in use" value={`${today.tablesInUse} of ${today.tables.length}`} Icon={Armchair} note="Until everyone there has paid" />
      </StatCardRow>

      {isStale && <p className={styles["live-orders-stale-note"]} role="status">We can't reach the server right now, so this list may be out of date. It will catch up by itself.</p>}

      <SectionCard
        title="Orders by table"
        subtitle="A new order shows here the moment it's placed. Tap a table to open or close it, and an order to see it in full: that marks it seen. Updates by itself."
      >
        <div className={styles["live-orders-choices"]}>
          <PillSelect label="Dates" value={dateChoice} onChange={onDateChoice} options={DATE_CHOICES} />
          <PillSelect
            label="Table"
            value={tableChoice}
            onChange={setTableChoice}
            options={[{ value: "all", label: "All tables" }, ...tableOptions.map((number) => ({ value: String(number), label: `Table ${number}` }))]}
          />
          <p className={styles["live-orders-summary"]} role="status">
            {isLoadingDates ? "Loading…"
              : <><b>{rangeLabel}</b> · {pickedTable === null ? "All tables" : `Table ${pickedTable}`} · {visibleOrders.length} {visibleOrders.length === 1 ? "order" : "orders"} · <b>{rupees(visibleTotal)}</b></>}
          </p>
        </div>
        {dateChoice === "custom" && (
          <DateRangePicker key={`${custom.from}:${custom.to}`} label="Orders between dates" value={custom} onApply={onCustom} />
        )}

        {rangeProblem && !ranged ? (
          <p className={styles["empty-orders-message"]} role="alert">We couldn't load the orders for these dates. {rangeProblem}</p>
        ) : isLoadingDates ? (
          <p className={styles["empty-orders-message"]} role="status">Loading orders…</p>
        ) : tableGroups.length === 0 ? (
          <p className={styles["empty-orders-message"]}>
            {searchText.trim() ? `No orders match "${searchText.trim()}".`
              : pickedTable !== null ? `No orders on table ${pickedTable} ${isToday ? "today" : "in these dates"}.`
              : isToday ? "No orders yet today. New orders appear here as soon as a table orders."
              : "No orders in these dates."}
          </p>
        ) : (
          <div className={styles["table-bar-list"]}>
            {tableGroups.slice(0, shownTables).map((group) => {
              const tableTotal = group.orders.reduce((sum, order) => sum + order.total, 0);
              const isOpen = isTableOpen(group);
              const rowsId = `table-${group.table}-orders`;
              return (
                <article key={group.table} className={`${styles["table-bar"]} ${isOpen ? styles["table-bar-open"] : ""}`} aria-label={`Table ${group.table}`}>
                  <header className={styles["table-bar-header"]}>
                    <span className={styles["table-bar-icon"]} aria-hidden="true"><Armchair strokeWidth={1.8} /></span>
                    <h3 className={styles["table-bar-name"]}>Table {group.table}</h3>
                    <button type="button" className={styles["table-bar-count"]} aria-expanded={isOpen} aria-controls={rowsId} onClick={() => toggleTable(group)}>
                      {group.orders.length} {group.orders.length === 1 ? "Order" : "Orders"}
                      <ChevronDown aria-hidden="true" strokeWidth={2} />
                    </button>
                    {group.newCount > 0 && <span className={styles["table-bar-new"]}>{group.newCount} new</span>}
                    <span className={styles["table-bar-total"]}>{rupees(tableTotal)}</span>
                    <button type="button" className={styles["table-bar-chevron"]} aria-expanded={isOpen} aria-controls={rowsId} aria-label={isOpen ? `Close table ${group.table}` : `Open table ${group.table}`} onClick={() => toggleTable(group)}>
                      <ChevronDown aria-hidden="true" strokeWidth={2} />
                    </button>
                  </header>

                  {isOpen && (
                    <ul id={rowsId} className={styles["order-rows"]}>
                      {group.orders.map((order) => {
                        const orderIsNew = isNew(order);
                        // the first two items; the rest are in the details (tap the row)
                        const itemsText = order.items.slice(0, SHOWN_ITEMS).map((item) => `${item.qty} × ${item.name}`).join(", ");
                        const moreItems = order.items.length - SHOWN_ITEMS;
                        return (
                          <li
                            key={order.id}
                            className={`${styles["order-row"]} ${orderIsNew ? styles["order-row-new"] : ""}`}
                            tabIndex={0}
                            aria-label={`Order #${order.number}, ${order.customerName}${orderIsNew ? ", new" : ""}. Open the order details.`}
                            onClick={() => void openOrder(order)}
                            onKeyDown={(event) => { if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); void openOrder(order); } }}
                          >
                            <span className={styles["order-number-and-name"]}>
                              <span className={styles["order-number-pill"]}>#{order.number}</span>
                              <span className={styles["order-customer"]}><CustomerName name={order.customerName} isInactive={!order.customerId} /></span>
                              <span className={styles["order-time"]}>
                                <Clock aria-hidden="true" strokeWidth={1.8} />{whenText(order.placedAt)}
                              </span>
                            </span>
                            <span className={`${styles["order-tag"]} ${styles[orderIsNew ? "order-tag-new" : "order-tag-seen"]}`}>{orderIsNew ? "New" : "Seen"}</span>
                            <span className={styles["order-items"]}>
                              {itemsText}
                              {moreItems > 0 && <span className={styles["more-items"]}> + {moreItems} more</span>}
                            </span>
                            <span className={styles["order-extras"]}>
                              {order.prize && <span className={styles["extra-pill"]} title="Free treat from the wheel"><Gift aria-hidden="true" strokeWidth={1.8} />{order.prize}</span>}
                              {!order.prize && order.spin && <span className={`${styles["extra-pill"]} ${styles["extra-pill-waiting"]}`} title="The customer hasn't spun the wheel yet"><Gift aria-hidden="true" strokeWidth={1.8} />Not spun yet</span>}
                              {order.freeDessertName && <span className={styles["extra-pill"]} title={`Loyalty reward: free dessert (−${rupees(order.dessertOff)})`}><Cookie aria-hidden="true" strokeWidth={1.8} />{order.freeDessertName}</span>}
                              {order.freeDrinkName && <span className={styles["extra-pill"]} title={`Loyalty reward: free beverage (−${rupees(order.drinkOff)})`}><CupSoda aria-hidden="true" strokeWidth={1.8} />{order.freeDrinkName}</span>}
                            </span>
                            <span className={styles["order-amount"]}>
                              {rupees(order.total)}
                              {order.discount > 0 && <small className={styles["discount-pill"]}>{order.usedReward && !order.dessertOff ? `star reward ${order.percent}% off` : `${order.percent}% off`}</small>}
                            </span>
                            {/* the button does its own job; a tap anywhere else on the row opens the details */}
                            <span className={styles["order-actions"]} onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
                              {canCancel && (
                                <button type="button" className={styles["order-cancel-button"]} disabled={isCancelling} onClick={() => setOrderToCancel(order)}>
                                  <XCircle aria-hidden="true" strokeWidth={1.8} />Cancel Order
                                </button>
                              )}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </article>
              );
            })}
            {tableGroups.length > shownTables && (
              <AdminButton variant="secondary" onClick={() => setShownTables((count) => count + TABLES_PER_PAGE)}>
                Show more tables ({tableGroups.length - shownTables} more)
              </AdminButton>
            )}
          </div>
        )}
      </SectionCard>
      {detailsOrder && !orderToCancel && (
        <LiveOrderDetailsModal
          order={detailsOrder}
          isNew={isNew(detailsOrder)}
          isLocked={isCancelling}
          canCancel={canCancel}
          onCancel={() => setOrderToCancel(detailsOrder)}
          onClose={() => setDetailsOrderId(null)}
        />
      )}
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
