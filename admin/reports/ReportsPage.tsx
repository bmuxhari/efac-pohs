/* Reports: sales for today, the last 7 days or the last 30 days — over time, by category, by payment
   method, and the best-selling items — with a CSV download for the accountant. */
import { useState } from "react";
import { Download, IndianRupee, ReceiptText, TicketPercent, Wallet } from "lucide-react";
import { StatCard, StatCardRow } from "../components/StatCard";
import { SectionCard } from "../components/SectionCard";
import { FilterPills } from "../components/FilterPills";
import { SampleDataBadge } from "../components/StatusPill";
import { ColumnChart, RankedBars } from "../components/AdminCharts";
import { DataTable } from "../components/DataTable";
import { AdminButton } from "../components/AdminButton";
import { useAdminToast } from "../components/useAdminToast";
import { PageHeaderActions } from "../layout/PageHeaderActions";
import { categoryLabel } from "../menu/sampleMenuStore";
import { DAY, paidAmount, rupees, sampleHistoryStore, startOfDay, type HistoryOrder } from "../sample-data/sampleCafeHistory";
import styles from "./ReportsPage.module.css";

type PeriodKey = "today" | "7-days" | "30-days";
const PERIODS: Record<PeriodKey, { days: number; label: string }> = {
  today: { days: 1, label: "Today" },
  "7-days": { days: 7, label: "Last 7 days" },
  "30-days": { days: 30, label: "Last 30 days" },
};
const hourLabel = (hour: number) => (hour === 12 ? "12 pm" : hour > 12 ? `${hour - 12} pm` : `${hour} am`);
const orderSales = (order: HistoryOrder) => order.total - order.refundedAmount; // what the cafe keeps

function downloadCsv(orders: HistoryOrder[], periodLabel: string) {
  const quote = (value: string | number) => `"${String(value).replace(/"/g, '""')}"`;
  const header = ["Order", "Date", "Time", "Table", "Customer", "Items", "Subtotal", "Discount", "Total", "Paid by", "Payment", "Refunded"];
  const rows = orders.map((order) => {
    const placed = new Date(order.placedAt);
    return [
      order.number, placed.toLocaleDateString("en-CA"), placed.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }),
      order.table, order.customerName, order.items.map((item) => `${item.qty} x ${item.name}`).join("; "),
      order.subtotal, order.discount, order.total, order.paymentMethod ?? "", order.paymentStatus, order.refundedAmount,
    ];
  });
  const csv = [header, ...rows].map((row) => row.map(quote).join(",")).join("\r\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
  link.download = `social-crust-sales-${periodLabel.toLowerCase().replace(/\s+/g, "-")}-${new Date().toLocaleDateString("en-CA")}.csv`;
  link.click();
  URL.revokeObjectURL(link.href);
}

export function ReportsPage() {
  const { orders } = sampleHistoryStore.useValue();
  const [period, setPeriod] = useState<PeriodKey>("7-days");
  const { toast, showToast } = useAdminToast();

  const todayStart = startOfDay(Date.now());
  const periodStart = todayStart - (PERIODS[period].days - 1) * DAY;
  const periodOrders = orders.filter((order) => order.placedAt >= periodStart);
  const keptOrders = periodOrders.filter((order) => order.paymentStatus !== "waiting");
  const sales = keptOrders.reduce((sum, order) => sum + orderSales(order), 0);
  const discounts = periodOrders.reduce((sum, order) => sum + order.discount, 0);

  // Previous period of the same length, to compare
  const previousOrders = orders.filter((order) => order.placedAt >= periodStart - PERIODS[period].days * DAY && order.placedAt < periodStart - (period === "today" ? DAY - (Date.now() - todayStart) : 0));
  const previousSales = previousOrders.reduce((sum, order) => sum + orderSales(order), 0);
  const change = previousSales ? Math.round(((sales - previousSales) / previousSales) * 100) : null;
  const previousLabel = period === "today" ? "yesterday by now" : `the ${PERIODS[period].days} days before`;

  const salesOverTime = period === "today"
    ? Array.from({ length: 15 }, (_, index) => {
      const hour = 8 + index;
      const hourOrders = keptOrders.filter((order) => new Date(order.placedAt).getHours() === hour);
      return { label: `${hourLabel(hour)} to ${hourLabel(hour + 1)}`, axisLabel: hour > 12 ? String(hour - 12) : String(hour), value: hourOrders.reduce((sum, order) => sum + orderSales(order), 0), detail: `${hourOrders.length} orders` };
    })
    : Array.from({ length: PERIODS[period].days }, (_, index) => {
      const dayStart = periodStart + index * DAY;
      const dayOrders = keptOrders.filter((order) => order.placedAt >= dayStart && order.placedAt < dayStart + DAY);
      const date = new Date(dayStart);
      return {
        label: dayStart === todayStart ? "Today" : date.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" }),
        axisLabel: String(date.getDate()),
        value: dayOrders.reduce((sum, order) => sum + orderSales(order), 0),
        detail: `${dayOrders.length} orders`,
      };
    });

  // Sales per category and per item (item prices before the bill discount)
  const categorySales = new Map<string, number>();
  const itemTotals = new Map<string, { name: string; category: string; sold: number; sales: number }>();
  for (const order of keptOrders) {
    for (const item of order.items) {
      categorySales.set(item.category, (categorySales.get(item.category) ?? 0) + item.price * item.qty);
      const totals = itemTotals.get(item.id) ?? { name: item.name, category: item.category, sold: 0, sales: 0 };
      totals.sold += item.qty;
      totals.sales += item.price * item.qty;
      itemTotals.set(item.id, totals);
    }
  }
  const categoryPoints = [...categorySales.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([category, value]) => ({ label: categoryLabel(category), value }));
  const topItems = [...itemTotals.values()].sort((a, b) => b.sold - a.sold || b.sales - a.sales).slice(0, 10);
  const methodPoints = (["UPI", "Cash", "Card"] as const)
    .map((method) => {
      const methodOrders = keptOrders.filter((order) => order.paymentMethod === method);
      return { label: method, value: methodOrders.reduce((sum, order) => sum + paidAmount(order), 0), detail: `${methodOrders.length} orders` };
    })
    .sort((a, b) => b.value - a.value);

  return (
    <>
      <PageHeaderActions>
        <AdminButton
          Icon={Download}
          onClick={() => { downloadCsv(periodOrders, PERIODS[period].label); showToast(`${periodOrders.length} orders downloaded`); }}
        >
          Download CSV
        </AdminButton>
      </PageHeaderActions>

      <div className={styles["report-period-row"]}>
        <FilterPills
          groupLabel="Report period"
          activeKey={period}
          onChange={setPeriod}
          options={(Object.keys(PERIODS) as PeriodKey[]).map((key) => ({ key, label: PERIODS[key].label }))}
        />
        <SampleDataBadge text="Sample numbers" />
      </div>

      <StatCardRow>
        <StatCard label="Sales" value={rupees(sales)} Icon={IndianRupee} note={change === null ? "Nothing to compare yet" : `${change >= 0 ? "▲" : "▼"} ${Math.abs(change)}% vs ${previousLabel}`} />
        <StatCard label="Orders" value={periodOrders.length} Icon={ReceiptText} note={`${new Set(periodOrders.map((order) => order.customerPhone)).size} different customers`} />
        <StatCard label="Average bill" value={rupees(keptOrders.length ? sales / keptOrders.length : 0)} Icon={Wallet} note="After offers and refunds" />
        <StatCard label="Discounts given" value={rupees(discounts)} Icon={TicketPercent} note={`${sales + discounts ? Math.round((discounts / (sales + discounts)) * 100) : 0}% of the menu price`} />
      </StatCardRow>

      <SectionCard title={period === "today" ? "Sales by hour, today" : `Sales per day, ${PERIODS[period].label.toLowerCase()}`} subtitle="After discounts and refunds">
        <ColumnChart
          chartLabel={period === "today" ? "Sales by hour, today" : `Sales per day, ${PERIODS[period].label.toLowerCase()}`}
          valueHeader="Sales"
          points={salesOverTime}
          formatValue={rupees}
          showEveryNthAxisLabel={period === "30-days" ? 3 : period === "today" ? 2 : 1}
        />
      </SectionCard>

      <div className={styles["report-chart-grid"]}>
        <SectionCard title="Sales by category" subtitle="Menu prices, top 8 categories">
          <RankedBars chartLabel="Sales by category" valueHeader="Sales" points={categoryPoints} formatValue={rupees} />
        </SectionCard>
        <SectionCard title="How customers paid" subtitle="After refunds">
          <RankedBars chartLabel="Sales by payment method" valueHeader="Paid" points={methodPoints} formatValue={rupees} />
        </SectionCard>
      </div>

      <SectionCard title="Best-selling items" subtitle="Top 10 by number sold">
        <DataTable
          caption="Best-selling items"
          rows={topItems}
          rowKey={(item) => item.name}
          emptyMessage="No sales in this period yet."
          columns={[
            { key: "rank", header: "#", align: "center", render: (item) => topItems.indexOf(item) + 1 },
            { key: "item", header: "Item", isMainColumn: true, render: (item) => <b>{item.name}</b> },
            { key: "category", header: "Category", render: (item) => categoryLabel(item.category) },
            { key: "sold", header: "Sold", align: "end", render: (item) => item.sold },
            { key: "sales", header: "Sales", align: "end", render: (item) => rupees(item.sales) },
          ]}
        />
      </SectionCard>
      {toast}
    </>
  );
}
