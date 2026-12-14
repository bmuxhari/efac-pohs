/* Reports, from Supabase: sales for today, this week, this month, this year or any dates picked on the calendar —
   over time, by category, by payment method, the best-selling items, the top customers and every order with its
   customer — with a CSV download for the accountant. Owners and managers also see each customer's phone number.
   Cancelled orders are listed with their reason but never counted as sales. Fetched again every minute. */
import { useEffect, useState } from "react";
import { Download, IndianRupee, ReceiptText, TicketPercent, Wallet } from "lucide-react";
import { DateRangePicker, dateFromText, dateText, shortDay, type DateRange } from "../components/DateRangePicker";
import { StatCard, StatCardRow } from "../components/StatCard";
import { SectionCard } from "../components/SectionCard";
import { FilterPills } from "../components/FilterPills";
import { ColumnChart, RankedBars } from "../components/AdminCharts";
import { DataTable } from "../components/DataTable";
import { AdminButton } from "../components/AdminButton";
import { useAdminToast } from "../components/useAdminToast";
import { PageHeaderActions } from "../layout/PageHeaderActions";
import { categoryLabel } from "../menu/sampleMenuStore";
import { OrderBillModal } from "../payments/OrderBillModal";
import { DAY, dayAndTime, rupees, startOfDay } from "../sample-data/sampleCafeHistory";
import { canSeeCustomers, useStaffMember } from "../supabase/useAdminSession";
import { useSupabaseData } from "../supabase/useSupabaseData";
import { readReports, type ReportOrder, type ReportRange, type ReportsData } from "./useReportsData";
import styles from "./ReportsPage.module.css";

export type PeriodKey = "today" | "week" | "month" | "year" | "custom";
const PERIOD_LABELS: Record<PeriodKey, string> = { today: "Today", week: "This week", month: "This month", year: "This year", custom: "Custom dates" };
export type CustomDates = DateRange; // "YYYY-MM-DD", both days included
const REFRESH_EVERY_MS = 60_000;
const PAGE_SIZE = 30;

const hourLabel = (hour: number) => (hour === 12 ? "12 pm" : hour > 12 ? `${hour - 12} pm` : `${hour} am`);
const formatPhone = (phone: string) => (phone ? `+91 ${phone.slice(0, 5)} ${phone.slice(5)}` : "");
const itemsText = (order: ReportOrder) => order.items.map((item) => `${item.qty} ${item.name}`).join(", ");
const reportCategoryLabel = (categoryId: string) => (categoryId === "other" ? "No longer on the menu" : categoryLabel(categoryId));

/* What a period choice means: the dates shown (start up to end), and the same stretch just before, to compare.
   "This week" starts on Monday. The current week, month and year are compared with the last one up to the same point. */
export type Period = { key: string; label: string; start: number; end: number; previousStart: number; previousEnd: number; compareLabel: string; fileLabel: string };
export function periodFor(choice: PeriodKey, custom: CustomDates, now = Date.now()): Period {
  const today = new Date(startOfDay(now));
  const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1).getTime();
  const sofar = (start: number, previousStart: number) => Math.min(previousStart + (now - start), start); // the last one, up to the same point
  const make = (start: number, previousStart: number, compareLabel: string, label: string, fileLabel: string): Period =>
    ({ key: `${choice}:${start}`, label, start, end: tomorrow, previousStart, previousEnd: sofar(start, previousStart), compareLabel, fileLabel });
  if (choice === "week") {
    const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - ((today.getDay() + 6) % 7)).getTime();
    return make(monday, new Date(monday).setDate(new Date(monday).getDate() - 7), "last week by now", `This week (from ${shortDay(monday)})`, `week-from-${dateText(monday)}`);
  }
  if (choice === "month") {
    const first = new Date(today.getFullYear(), today.getMonth(), 1).getTime();
    return make(first, new Date(today.getFullYear(), today.getMonth() - 1, 1).getTime(), "last month by now",
      new Date(first).toLocaleDateString("en-IN", { month: "long", year: "numeric" }), `month-${dateText(first).slice(0, 7)}`);
  }
  if (choice === "year") {
    const first = new Date(today.getFullYear(), 0, 1).getTime();
    return make(first, new Date(today.getFullYear() - 1, 0, 1).getTime(), "last year by now", `${today.getFullYear()}`, `year-${today.getFullYear()}`);
  }
  if (choice === "custom") {
    const start = dateFromText(custom.from), end = dateFromText(custom.to, 1);
    const days = Math.round((end - start) / DAY);
    return {
      key: `custom:${custom.from}:${custom.to}`, label: `${shortDay(start)} to ${shortDay(end - DAY)}`, start, end,
      previousStart: start - (end - start), previousEnd: start, compareLabel: `the ${days} ${days === 1 ? "day" : "days"} before`,
      fileLabel: `${custom.from}-to-${custom.to}`,
    };
  }
  return make(today.getTime(), new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1).getTime(), "yesterday by now", "Today", `day-${dateText(today.getTime())}`);
}

/* Sales over time: by hour for one day, by day up to about two months, by month for anything longer */
export function salesOverTime(orders: ReportOrder[], period: Period, now = Date.now()) {
  const last = Math.min(period.end, startOfDay(now) + DAY); // nothing after today
  const days = Math.round((period.end - period.start) / DAY);
  const sumOf = (list: ReportOrder[]) => list.reduce((sum, order) => sum + order.total, 0);
  if (days <= 1) {
    return {
      by: "hour" as const,
      points: Array.from({ length: 15 }, (_, index) => {
        const hour = 8 + index;
        const inHour = orders.filter((order) => new Date(order.placedAt).getHours() === hour);
        return { label: `${hourLabel(hour)} to ${hourLabel(hour + 1)}`, axisLabel: hour > 12 ? String(hour - 12) : String(hour), value: sumOf(inHour), detail: `${inHour.length} orders` };
      }),
    };
  }
  if (days <= 62) {
    const points = [];
    for (let day = new Date(period.start); day.getTime() < last; day.setDate(day.getDate() + 1)) {
      const dayStart = day.getTime(), dayEnd = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1).getTime();
      const inDay = orders.filter((order) => order.placedAt >= dayStart && order.placedAt < dayEnd);
      points.push({
        label: dayStart === startOfDay(now) ? "Today" : day.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" }),
        axisLabel: String(day.getDate()), value: sumOf(inDay), detail: `${inDay.length} orders`,
      });
    }
    return { by: "day" as const, points };
  }
  const points = [];
  const first = new Date(period.start);
  for (let month = new Date(first.getFullYear(), first.getMonth(), 1); month.getTime() < last; month.setMonth(month.getMonth() + 1)) {
    const monthStart = Math.max(month.getTime(), period.start), monthEnd = new Date(month.getFullYear(), month.getMonth() + 1, 1).getTime();
    const inMonth = orders.filter((order) => order.placedAt >= monthStart && order.placedAt < monthEnd);
    points.push({
      label: month.toLocaleDateString("en-IN", { month: "long", year: "numeric" }),
      axisLabel: month.toLocaleDateString("en-IN", { month: "short" }), value: sumOf(inMonth), detail: `${inMonth.length} orders`,
    });
  }
  return { by: "month" as const, points };
}

function downloadCsv(orders: ReportOrder[], fileLabel: string, showsPhones: boolean) {
  const quote = (value: string | number) => `"${String(value).replace(/"/g, '""')}"`;
  const header = ["Order", "Date", "Time", "Table", "Customer", ...(showsPhones ? ["Phone"] : []), "Items", "Subtotal", "Free drink", "Free dessert", "Discount", "Total", "Paid by", "Status", "Cancel reason", "Cancelled by"];
  const rows = [...orders].sort((a, b) => a.placedAt - b.placedAt).map((order) => {
    const placed = new Date(order.placedAt);
    return [
      order.number, placed.toLocaleDateString("en-CA"), placed.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }),
      order.table, order.customerName, ...(showsPhones ? [order.customerPhone ? `+91 ${order.customerPhone}` : ""] : []),
      order.items.map((item) => `${item.qty} x ${item.name}`).join("; "),
      order.subtotal, order.drinkOff ?? 0, order.dessertOff ?? 0, order.discount, order.total, order.paymentMethod ?? "",
      order.isCancelled ? "Cancelled" : order.paymentStatus === "waiting" ? "Not paid yet" : "Paid",
      order.cancelReason ?? "", order.cancelledBy ?? "",
    ];
  });
  const csv = [header, ...rows].map((row) => row.map(quote).join(",")).join("\r\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
  link.download = `social-crust-sales-${fileLabel}.csv`;
  link.click();
  URL.revokeObjectURL(link.href);
}

export function ReportsPage({ searchText }: { searchText: string }) {
  const withPhones = canSeeCustomers(useStaffMember());
  const [choice, setChoice] = useState<PeriodKey>("week");
  const [custom, setCustom] = useState<CustomDates>(() => ({ from: dateText(startOfDay(Date.now()) - 6 * DAY), to: dateText(Date.now()) }));
  const period = periodFor(choice, custom);
  // the orders read: the period and the stretch before it (to compare)
  const range: ReportRange = { key: period.key, from: period.previousStart, to: period.end };
  const { state, reload } = useSupabaseData(() => readReports(withPhones, range), REFRESH_EVERY_MS);
  const readFor = state.status === "ready" ? state.data.range.key : "";
  // a new choice reads again; an answer that comes back for an older choice is read again too
  useEffect(() => { if (state.status === "ready" && readFor !== period.key) void reload(); }, [period.key, readFor, state.status, reload]);

  if (state.status === "loading") return <p className={styles["reports-status-message"]} role="status">Loading sales…</p>;
  if (state.status === "problem") {
    return (
      <div className={styles["reports-status-message"]} role="alert">
        <p>We couldn't load the sales. {state.message}</p>
        <AdminButton variant="secondary" onClick={() => void reload()}>Try again</AdminButton>
      </div>
    );
  }
  return (
    <ReportsBoard
      data={state.data} isStale={state.isStale} searchText={searchText}
      choice={choice} onChoose={setChoice} custom={custom} onCustom={setCustom} period={period}
      isLoadingNewDates={readFor !== period.key}
    />
  );
}

export function ReportsBoard({ data, isStale, searchText, choice, onChoose, custom, onCustom, period, isLoadingNewDates = false }: {
  data: ReportsData; isStale: boolean; searchText: string;
  choice: PeriodKey; onChoose: (choice: PeriodKey) => void; custom: CustomDates; onCustom: (dates: CustomDates) => void;
  period: Period; isLoadingNewDates?: boolean;
}) {
  const { orders, showsPhones } = data;
  const [shownCount, setShownCount] = useState(PAGE_SIZE);
  const [listFilter, setListFilter] = useState<"all" | "cancelled">("all");
  const [billToShow, setBillToShow] = useState<ReportOrder | null>(null);
  const { toast, showToast } = useAdminToast();

  const inPeriod = orders.filter((order) => order.placedAt >= period.start && order.placedAt < period.end);
  const periodOrders = inPeriod.filter((order) => !order.isCancelled); // the sales
  const cancelledOrders = inPeriod.filter((order) => order.isCancelled);
  // sales: every order's bill, the same as the Dashboard; "waiting" is what hasn't been marked paid on Payments yet
  const sales = periodOrders.reduce((sum, order) => sum + order.total, 0);
  const waitingToPay = periodOrders.filter((order) => order.paymentStatus === "waiting").reduce((sum, order) => sum + order.total, 0);
  const discounts = periodOrders.reduce((sum, order) => sum + order.discount + (order.drinkOff ?? 0) + (order.dessertOff ?? 0), 0);
  const customerCount = new Set(periodOrders.map((order) => order.customerId).filter(Boolean)).size;
  const deletedOrderCount = periodOrders.filter((order) => order.isDeletedCustomer).length;

  const previousSales = orders
    .filter((order) => !order.isCancelled && order.placedAt >= period.previousStart && order.placedAt < period.previousEnd)
    .reduce((sum, order) => sum + order.total, 0);
  const change = previousSales ? Math.round(((sales - previousSales) / previousSales) * 100) : null;

  const overTime = salesOverTime(periodOrders, period);
  const chartTitle = overTime.by === "hour" ? `Sales by hour, ${period.label.toLowerCase()}` : overTime.by === "day" ? `Sales per day, ${period.label}` : `Sales per month, ${period.label}`;

  // Sales per category and per item (item prices before the bill discount)
  const categorySales = new Map<string, number>();
  const itemTotals = new Map<string, { name: string; category: string; sold: number; sales: number }>();
  for (const order of periodOrders) {
    for (const item of order.items) {
      categorySales.set(item.category, (categorySales.get(item.category) ?? 0) + item.price * item.qty);
      const totals = itemTotals.get(item.id) ?? { name: item.name, category: item.category, sold: 0, sales: 0 };
      totals.sold += item.qty;
      totals.sales += item.price * item.qty;
      itemTotals.set(item.id, totals);
    }
  }
  const categoryPoints = [...categorySales.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([category, value]) => ({ label: reportCategoryLabel(category), value }));
  const topItems = [...itemTotals.values()].sort((a, b) => b.sold - a.sold || b.sales - a.sales).slice(0, 10);
  const methodPoints = [
    ...(["UPI", "Cash", "Card"] as const).map((method) => {
      const methodOrders = periodOrders.filter((order) => order.paymentStatus === "paid" && order.paymentMethod === method);
      return { label: method, value: methodOrders.reduce((sum, order) => sum + order.total, 0), detail: `${methodOrders.length} orders` };
    }),
    { label: "Not paid yet", value: waitingToPay, detail: `${periodOrders.filter((order) => order.paymentStatus === "waiting").length} orders` },
  ].filter((point) => point.value > 0).sort((a, b) => b.value - a.value);

  // Top customers: who spent the most in the period (deleted accounts belong to nobody)
  const byCustomer = new Map<string, { id: string; name: string; phone: string; orders: number; spent: number; lastVisit: number }>();
  for (const order of periodOrders) {
    if (!order.customerId) continue;
    const totals = byCustomer.get(order.customerId) ?? { id: order.customerId, name: order.customerName, phone: order.customerPhone, orders: 0, spent: 0, lastVisit: 0 };
    totals.orders += 1;
    totals.spent += order.total;
    if (order.placedAt >= totals.lastVisit) { totals.lastVisit = order.placedAt; totals.name = order.customerName; }
    byCustomer.set(order.customerId, totals);
  }
  const topCustomers = [...byCustomer.values()].sort((a, b) => b.spent - a.spent || b.orders - a.orders).slice(0, 10);

  // Sales by order: newest first, narrowed by the search box (customer, phone, order no., table or item); cancelled ones marked
  const words = searchText.trim().toLowerCase().replace(/^#/, "");
  const digits = words.replace(/\D/g, "");
  const listedOrders = (listFilter === "cancelled" ? cancelledOrders : inPeriod)
    .filter((order) => !words
      || String(order.number) === words
      || order.customerName.toLowerCase().includes(words)
      || (digits.length >= 3 && order.customerPhone.includes(digits.replace(/^91(?=\d{10}$)/, "")))
      || `table ${order.table}` === words
      || order.items.some((item) => item.name.toLowerCase().includes(words)))
    .sort((a, b) => b.placedAt - a.placedAt);

  function choose(next: PeriodKey) { onChoose(next); setShownCount(PAGE_SIZE); }

  return (
    <>
      <PageHeaderActions>
        <AdminButton
          Icon={Download}
          disabled={isLoadingNewDates}
          onClick={() => { downloadCsv(inPeriod, period.fileLabel, showsPhones); showToast(`${inPeriod.length} orders downloaded`); }}
        >
          Download CSV
        </AdminButton>
      </PageHeaderActions>

      {isStale && <p className={styles["reports-stale-note"]} role="status">We lost the connection for a moment. These may be a little old; they update by themselves.</p>}

      <div className={styles["report-period-row"]}>
        <FilterPills
          groupLabel="Report period"
          activeKey={choice}
          onChange={choose}
          options={(Object.keys(PERIOD_LABELS) as PeriodKey[]).map((key) => ({ key, label: PERIOD_LABELS[key] }))}
        />
        <p className={styles["report-period-label"]} role="status">
          {isLoadingNewDates ? "Loading…" : <><b>{period.label}</b>{choice !== "today" && choice !== "custom" ? ` · up to today` : ""}</>}
        </p>
      </div>
      {choice === "custom" && <DateRangePicker key={`${custom.from}:${custom.to}`} label="Custom dates" value={custom} onApply={(dates) => { onCustom(dates); setShownCount(PAGE_SIZE); }} />}

      <div className={isLoadingNewDates ? styles["reports-loading"] : undefined} aria-busy={isLoadingNewDates}>
        <StatCardRow>
          <StatCard label="Sales" value={rupees(sales)} Icon={IndianRupee} note={change === null ? "Nothing to compare yet" : `${change >= 0 ? "▲" : "▼"} ${Math.abs(change)}% vs ${period.compareLabel}`} />
          <StatCard
            label="Orders" value={periodOrders.length} Icon={ReceiptText}
            note={`${customerCount} different ${customerCount === 1 ? "customer" : "customers"}${deletedOrderCount ? `, ${deletedOrderCount} from deleted accounts` : ""}${cancelledOrders.length ? ` · ${cancelledOrders.length} cancelled (not counted)` : ""}`}
          />
          <StatCard label="Average bill" value={rupees(periodOrders.length ? sales / periodOrders.length : 0)} Icon={Wallet} note={waitingToPay ? `${rupees(waitingToPay)} not marked paid yet` : "After offers and rewards"} />
          <StatCard label="Discounts given" value={rupees(discounts)} Icon={TicketPercent} note={`${sales + discounts ? Math.round((discounts / (sales + discounts)) * 100) : 0}% of the menu price, free drinks included`} />
        </StatCardRow>

        <SectionCard title={chartTitle} subtitle="After offers and rewards; cancelled orders left out">
          <ColumnChart
            chartLabel={chartTitle}
            valueHeader="Sales"
            points={overTime.points}
            formatValue={rupees}
            showEveryNthAxisLabel={overTime.by === "hour" ? 2 : overTime.by === "day" && overTime.points.length > 14 ? 3 : 1}
          />
        </SectionCard>

        <div className={styles["report-chart-grid"]}>
          <SectionCard title="Sales by category" subtitle="Menu prices, top 8 categories">
            <RankedBars chartLabel="Sales by category" valueHeader="Sales" points={categoryPoints} formatValue={rupees} />
          </SectionCard>
          <SectionCard title="How customers paid" subtitle="As marked on Payments">
            <RankedBars chartLabel="Sales by payment method" valueHeader="Amount" points={methodPoints} formatValue={rupees} />
          </SectionCard>
        </div>

        <div className={styles["report-chart-grid"]}>
          <SectionCard title="Best-selling items" subtitle="Top 10 by number sold">
            <DataTable
              caption="Best-selling items"
              rows={topItems}
              rowKey={(item) => item.name}
              emptyMessage="No sales in these dates."
              columns={[
                { key: "rank", header: "#", render: (item) => topItems.indexOf(item) + 1 },
                { key: "item", header: "Item", isMainColumn: true, render: (item) => <b>{item.name}</b> },
                { key: "category", header: "Category", isHiddenOnSmallTablet: true, render: (item) => reportCategoryLabel(item.category) },
                { key: "sold", header: "Sold", render: (item) => item.sold },
                { key: "sales", header: "Sales", render: (item) => rupees(item.sales) },
              ]}
            />
          </SectionCard>
          <SectionCard title="Top customers" subtitle="Who spent the most in these dates">
            <DataTable
              caption="Top customers"
              rows={topCustomers}
              rowKey={(customer) => customer.id}
              emptyMessage="No customers in these dates."
              columns={[
                {
                  key: "customer", header: "Customer", isMainColumn: true, render: (customer) => (
                    <span className={styles["customer-cell"]}><b>{customer.name}</b>{showsPhones && customer.phone && <small>{formatPhone(customer.phone)}</small>}</span>
                  ),
                },
                { key: "orders", header: "Orders", render: (customer) => customer.orders },
                { key: "spent", header: "Spent", render: (customer) => rupees(customer.spent) },
              ]}
            />
          </SectionCard>
        </div>

        <SectionCard
          title="Sales by order"
          subtitle={showsPhones
            ? "Every order in these dates with its customer, newest first. Use the search box for a name, phone, order no. or item."
            : "Every order in these dates, newest first. Phone numbers are only shown to the owner and managers."}
          tools={cancelledOrders.length ? (
            <FilterPills
              groupLabel="Show orders"
              activeKey={listFilter}
              onChange={(key) => { setListFilter(key); setShownCount(PAGE_SIZE); }}
              options={[{ key: "all", label: "All", count: inPeriod.length }, { key: "cancelled", label: "Cancelled", count: cancelledOrders.length }]}
            />
          ) : undefined}
        >
          <DataTable
            caption="Sales by order"
            rows={listedOrders.slice(0, shownCount)}
            rowKey={(order) => order.id}
            emptyMessage={words ? `No orders match "${searchText.trim()}".` : "No orders in these dates."}
            columns={[
              { key: "order", header: "Order", isMainColumn: true, render: (order) => <span className={styles["customer-cell"]}><b>#{order.number}</b><small>{dayAndTime(order.placedAt)}</small></span> },
              { key: "table", header: "Table", render: (order) => `Table ${order.table}` },
              {
                key: "customer", header: "Customer", render: (order) => (
                  <span className={order.isDeletedCustomer ? styles["deleted-customer"] : undefined}>{order.customerName}</span>
                ),
              },
              ...(showsPhones ? [{ key: "phone", header: "Phone", render: (order: ReportOrder) => (order.customerPhone ? <span className={styles["phone-text"]}>{formatPhone(order.customerPhone)}</span> : "—") }] : []),
              { key: "items", header: "Items", isHiddenOnSmallTablet: true, render: (order) => <span className={styles["items-text"]}>{itemsText(order)}</span> },
              { key: "total", header: "Total", render: (order) => (order.isCancelled ? <s className={styles["cancelled-total"]}>{rupees(order.total)}</s> : <b>{rupees(order.total)}</b>) },
              {
                key: "paid", header: "Paid by", render: (order) => (
                  order.isCancelled
                    ? <span className={styles["cancelled-cell"]} title={order.cancelReason ?? undefined}><b>Cancelled</b>{order.cancelReason && <small>{order.cancelReason}</small>}</span>
                    : order.paymentStatus === "waiting" ? <span className={styles["not-paid-text"]}>Not paid yet</span> : order.paymentMethod
                ),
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
            ]}
          />
          {listedOrders.length > shownCount && (
            <div className={styles["show-more-row"]}>
              <AdminButton variant="secondary" onClick={() => setShownCount(shownCount + PAGE_SIZE)}>
                Show more ({listedOrders.length - shownCount} left)
              </AdminButton>
            </div>
          )}
        </SectionCard>
      </div>

      {billToShow && <OrderBillModal order={billToShow} onClose={() => setBillToShow(null)} />}
      {toast}
    </>
  );
}
