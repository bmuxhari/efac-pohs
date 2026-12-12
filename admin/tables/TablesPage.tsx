/* Tables, from Supabase: which tables are free or in use right now (from today's orders), clearing a table when
   guests leave, and each table's ordering link (orders.html?table=N), which goes on the QR sticker.
   Fetched again every 10 seconds, so a new order or another device clearing a table shows up by itself. */
import { useEffect, useState } from "react";
import { Armchair, Copy, ExternalLink, Hourglass, Link2, ReceiptIndianRupee, Utensils } from "lucide-react";
import { StatCard, StatCardRow } from "../components/StatCard";
import { SectionCard } from "../components/SectionCard";
import { FilterPills } from "../components/FilterPills";
import { StatusPill } from "../components/StatusPill";
import { AdminButton } from "../components/AdminButton";
import { AdminModal } from "../components/AdminModal";
import { RowActionsMenu } from "../components/RowActionsMenu";
import { DataTable } from "../components/DataTable";
import { useAdminToast } from "../components/useAdminToast";
import { PageHeaderActions } from "../layout/PageHeaderActions";
import { problemMessage } from "../supabase/adminSupabaseRequests";
import { useSupabaseData } from "../supabase/useSupabaseData";
import { rupees } from "../sample-data/sampleCafeHistory";
import { clearTable, readTables, summariseTables, type TableState, type TableSummary, type TablesData } from "./useTablesData";
import styles from "./TablesPage.module.css";

const REFRESH_EVERY_MS = 10_000;

type TableFilterKey = "all" | "in-use" | "free";

const TABLE_STATE_TEXT: Record<TableState, { label: string; tone: "grey" | "orange" | "sage" }> = {
  free: { label: "Free", tone: "grey" },
  ordering: { label: "Waiting for food", tone: "orange" },
  eating: { label: "Eating", tone: "sage" },
};
const STEP_TEXT = { placed: "New", preparing: "Preparing", ready: "Ready", served: "Served" };

const orderLinkFor = (table: number) => `${window.location.origin}/orders.html?table=${table}`;
function minutesSince(time: number, now: number) {
  const minutes = Math.max(0, Math.floor((now - time) / 60_000));
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}
async function copyText(text: string) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

export function TablesPage({ searchText }: { searchText: string }) {
  const { state, reload } = useSupabaseData(readTables, REFRESH_EVERY_MS);
  if (state.status === "loading") return <p className={styles["tables-status-message"]} role="status">Loading tables…</p>;
  if (state.status === "problem") {
    return (
      <div className={styles["tables-status-message"]} role="alert">
        <p>We couldn't load the tables. {state.message}</p>
        <AdminButton variant="secondary" onClick={() => void reload()}>Try again</AdminButton>
      </div>
    );
  }
  return <TablesBoard data={state.data} isStale={state.isStale} reload={reload} searchText={searchText} />;
}

function TablesBoard({ data, isStale, reload, searchText }: { data: TablesData; isStale: boolean; reload: () => Promise<void>; searchText: string }) {
  const TABLES = data.tableCount;
  const [activeFilter, setActiveFilter] = useState<TableFilterKey>("all");
  const [tableToClear, setTableToClear] = useState<TableSummary | null>(null);
  const [isClearing, setIsClearing] = useState(false);
  const [now, setNow] = useState(Date.now());
  const { toast, showToast } = useAdminToast();

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const tables = summariseTables(data);

  const words = searchText.trim().toLowerCase().replace(/^table\s+/, "");
  const visibleTables = tables
    .filter((table) => activeFilter === "all" || (activeFilter === "free" ? table.state === "free" : table.state !== "free"))
    .filter((table) => !words || String(table.number) === words || table.guests.toLowerCase().includes(words));
  const tablesInUse = tables.filter((table) => table.state !== "free");

  async function clearChosenTable(table: TableSummary) {
    if (isClearing) return;
    setIsClearing(true);
    try {
      await clearTable(table.number);
      await reload();
      setTableToClear(null);
      showToast(`Table ${table.number} is free now`);
    } catch (problem) {
      showToast(problemMessage(problem), "error");
    } finally {
      setIsClearing(false);
    }
  }
  async function copyLink(table: number) {
    showToast((await copyText(orderLinkFor(table))) ? `Table ${table} link copied` : "Couldn't copy. Select the link and copy it.");
  }
  async function copyAllLinks() {
    const allLinks = tables.map((table) => `Table ${table.number}: ${orderLinkFor(table.number)}`).join("\n");
    showToast((await copyText(allLinks)) ? `All ${TABLES} table links copied` : "Couldn't copy. Select the links and copy them.");
  }

  return (
    <>
      <PageHeaderActions>
        <AdminButton Icon={Copy} onClick={copyAllLinks}>Copy all table links</AdminButton>
      </PageHeaderActions>

      <StatCardRow>
        <StatCard label="Tables in use" value={`${tablesInUse.length} of ${TABLES}`} Icon={Armchair} note={`${TABLES - tablesInUse.length} free right now`} />
        <StatCard
          label="Waiting for food" value={tables.filter((table) => table.state === "ordering").length} Icon={Hourglass}
          isHighlighted={tables.some((table) => table.state === "ordering")} note="Orders not served yet"
        />
        <StatCard label="Eating" value={tables.filter((table) => table.state === "eating").length} Icon={Utensils} note="All their orders are served" />
        <StatCard label="Ordered at tables now" value={rupees(tablesInUse.reduce((sum, table) => sum + table.total, 0))} Icon={ReceiptIndianRupee} note="Since each table was last cleared" />
      </StatCardRow>

      {isStale && <p className={styles["tables-stale-note"]} role="status">We can't reach the server right now, so the tables may be out of date. They will catch up by themselves.</p>}

      <SectionCard
        title="Tables right now"
        subtitle="A table is in use from its first order of the day until you clear it."
        tools={
          <FilterPills
            groupLabel="Show tables"
            activeKey={activeFilter}
            onChange={setActiveFilter}
            options={[
              { key: "all", label: "All", count: TABLES },
              { key: "in-use", label: "In use", count: tablesInUse.length },
              { key: "free", label: "Free", count: TABLES - tablesInUse.length },
            ]}
          />
        }
      >
        {visibleTables.length === 0 ? (
          <p className={styles["empty-tables-message"]}>{words ? `No table matches "${searchText.trim()}".` : "No tables here right now."}</p>
        ) : (
          <div className={styles["table-card-grid"]}>
            {visibleTables.map((table) => (
              <article key={table.number} className={`${styles["table-card"]} ${styles[`table-card-${table.state}`]}`} aria-label={`Table ${table.number}`}>
                <header className={styles["table-card-header"]}>
                  <h3 className={styles["table-card-number"]}>Table {table.number}</h3>
                  <RowActionsMenu
                    menuLabel={`Table ${table.number} actions`}
                    actions={[
                      { label: "Copy ordering link", Icon: Link2, onSelect: () => copyLink(table.number) },
                      { label: "Open ordering page", Icon: ExternalLink, onSelect: () => window.open(orderLinkFor(table.number), "_blank", "noopener") },
                    ]}
                  />
                </header>
                <StatusPill tone={TABLE_STATE_TEXT[table.state].tone}>{TABLE_STATE_TEXT[table.state].label}</StatusPill>

                {table.state === "free" ? (
                  <p className={styles["table-card-free-text"]}>Ready for the next guests.</p>
                ) : (
                  <>
                    <p className={styles["table-card-guests"]}>{table.guests}</p>
                    <ul className={styles["table-card-order-list"]}>
                      {table.orders.map((order) => (
                        <li key={order.id}>
                          <span>#{order.number}</span>
                          <span className={styles["table-card-order-step"]}>{STEP_TEXT[order.status]}</span>
                          <span className={styles["table-card-order-total"]}>{rupees(order.total)}</span>
                        </li>
                      ))}
                    </ul>
                    <p className={styles["table-card-summary"]}>
                      <span>Seated {minutesSince(table.seatedAt!, now)}</span>
                      <b>{rupees(table.total)}</b>
                    </p>
                    <AdminButton variant="secondary" isSmall onClick={() => setTableToClear(table)}>Clear table</AdminButton>
                  </>
                )}
              </article>
            ))}
          </div>
        )}
      </SectionCard>

      <div className={styles["section-gap"]} />

      <SectionCard title="Ordering links for QR stickers" subtitle="Each table has its own link. Customers scan it and the order comes in with the table number.">
        <DataTable
          caption="Ordering link for each table"
          rows={tables}
          rowKey={(table) => String(table.number)}
          emptyMessage="No tables."
          columns={[
            { key: "table", header: "Table", isMainColumn: true, render: (table) => <b>Table {table.number}</b> },
            { key: "link", header: "Link", render: (table) => <code className={styles["table-link-text"]}>{orderLinkFor(table.number).replace(/^https?:\/\//, "")}</code> },
            {
              key: "actions", header: "", render: (table) => (
                <RowActionsMenu
                  menuLabel={`Table ${table.number} link actions`}
                  actions={[
                    { label: "Copy link", Icon: Copy, onSelect: () => copyLink(table.number) },
                    { label: "Open ordering page", Icon: ExternalLink, onSelect: () => window.open(orderLinkFor(table.number), "_blank", "noopener") },
                  ]}
                />
              ),
            },
          ]}
        />
      </SectionCard>

      {tableToClear && (
        <AdminModal
          title={`Clear table ${tableToClear.number}?`}
          subtitle="Do this when the guests have left. The table shows as free again."
          onClose={() => { if (!isClearing) setTableToClear(null); }}
          footer={
            <>
              <AdminButton variant="secondary" onClick={() => setTableToClear(null)} disabled={isClearing}>Cancel</AdminButton>
              <AdminButton onClick={() => void clearChosenTable(tableToClear)} disabled={isClearing}>{isClearing ? "Clearing…" : "Clear table"}</AdminButton>
            </>
          }
        >
          {tableToClear.state === "ordering" ? (
            <p className={styles["clear-table-warning"]}>
              {tableToClear.orders.filter((order) => order.status !== "served").length} of this table's orders are not served yet.
              They stay on Live orders, but the table will show as free.
            </p>
          ) : (
            <p>All {tableToClear.orders.length} orders at this table are served.</p>
          )}
        </AdminModal>
      )}
      {toast}
    </>
  );
}
