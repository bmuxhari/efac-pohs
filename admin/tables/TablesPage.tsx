/* Tables, from Supabase: which tables are free or in use right now (from today's orders), clearing a table when
   guests leave, and each table's ordering link (orders.html?table=N), which goes on the QR sticker.
   Fetched again every 10 seconds, so a new order or another device clearing a table shows up by itself. */
import { useEffect, useState } from "react";
import { Armchair, Copy, ExternalLink, Hourglass, Link2, Plus, Printer, QrCode, ReceiptIndianRupee, Trash2, Utensils, type LucideIcon } from "lucide-react";
import { StatCard, StatCardRow } from "../components/StatCard";
import { SectionCard } from "../components/SectionCard";
import { FilterPills } from "../components/FilterPills";
import { StatusPill } from "../components/StatusPill";
import { AdminButton } from "../components/AdminButton";
import { AdminModal, FormField, formInputClass } from "../components/AdminModal";
import { RowActionsMenu } from "../components/RowActionsMenu";
import { DataTable } from "../components/DataTable";
import { useAdminToast } from "../components/useAdminToast";
import { PageHeaderActions } from "../layout/PageHeaderActions";
import { problemMessage } from "../supabase/adminSupabaseRequests";
import { useSupabaseData } from "../supabase/useSupabaseData";
import { rupees } from "../sample-data/sampleCafeHistory";
import { addTables, clearTable, MAX_TABLES, nextTableNumbers, readTables, removeTable, summariseTables, type TableState, type TableSummary, type TablesData } from "./useTablesData";
import { orderLinkFor } from "./tableQrCodes";
import { openTableQr } from "./tableQrSheet";
import styles from "./TablesPage.module.css";

const REFRESH_EVERY_MS = 10_000;

type TableFilterKey = "all" | "in-use" | "free";

const TABLE_STATE_TEXT: Record<TableState, { label: string; tone: "grey" | "orange" | "sage" }> = {
  free: { label: "Free", tone: "grey" },
  ordering: { label: "Waiting for food", tone: "orange" },
  eating: { label: "Eating", tone: "sage" },
};
const STEP_TEXT = { placed: "New", preparing: "Preparing", ready: "Ready", served: "Served" };

/* the buttons in one cell of the ordering-links table (QR, Download, Link or Remove) */
type LinkAction = { label: string; title: string; Icon: LucideIcon; onClick: () => void; isRemove?: boolean };
function linkActions(actions: LinkAction[]) {
  return (
    <div className={styles["link-actions"]}>
      {actions.map(({ label, title, Icon, onClick, isRemove }) => (
        <AdminButton
          key={label} variant="secondary" isSmall Icon={Icon} title={title} aria-label={title} onClick={onClick}
          className={isRemove ? styles["link-action-remove"] : ""}
        >
          <span className={styles["link-action-label"]}>{label}</span>
        </AdminButton>
      ))}
    </div>
  );
}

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
  const [activeFilter, setActiveFilter] = useState<TableFilterKey>("all");
  const [tableToClear, setTableToClear] = useState<TableSummary | null>(null);
  const [isClearing, setIsClearing] = useState(false);
  const [isAddingTables, setIsAddingTables] = useState(false);
  const [tableToRemove, setTableToRemove] = useState<TableSummary | null>(null);
  const [addCountText, setAddCountText] = useState("1");
  const [isSavingTables, setIsSavingTables] = useState(false);
  const [now, setNow] = useState(Date.now());
  const { toast, showToast } = useAdminToast();

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const tables = summariseTables(data);
  const TABLES = tables.length; // tables in use (removed ones left out)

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

  /* Add tables / Remove a table. No table is ever renumbered, so every printed QR sticker keeps pointing at the right
     table: a removed number stays free, and "Add" gives removed numbers back first, then new ones. */
  const roomForMore = MAX_TABLES - data.tableCount + data.removedTables.length;
  const addCount = Number(addCountText);
  const addCountIsValid = Number.isInteger(addCount) && addCount >= 1 && addCount <= roomForMore;
  const numbersToAdd = addCountIsValid ? nextTableNumbers(data, addCount) : [];
  const listTables = (numbers: number[]) => numbers.length === 1 ? `Table ${numbers[0]}`
    : `Tables ${numbers.slice(0, -1).join(", ")} and ${numbers[numbers.length - 1]}`;
  const whyTableStays = (table: TableSummary) => TABLES <= 1 ? "The café needs at least one table."
    : table.state !== "free" ? `Table ${table.number} has guests or orders right now. Clear it first, then remove it.`
    : table.number !== data.tableCount && !data.canRemoveAnyTable ? "To remove a table that isn't the last one, run supabase/migrations/010_removed-tables.sql in the Supabase SQL Editor first."
    : "";

  async function saveAddTables() {
    if (isSavingTables || !addCountIsValid) return;
    setIsSavingTables(true);
    try {
      const added = await addTables(data, addCount);
      await reload();
      setIsAddingTables(false);
      showToast(`${listTables(added)} added. ${added.length === 1 ? "Its" : "Their"} link and QR are ready.`);
    } catch (problem) {
      showToast(problemMessage(problem), "error");
    } finally {
      setIsSavingTables(false);
    }
  }
  async function saveRemoveTable(table: TableSummary) {
    if (isSavingTables || whyTableStays(table)) return;
    setIsSavingTables(true);
    try {
      await removeTable(data, table.number);
      await reload();
      setTableToRemove(null);
      showToast(`Table ${table.number} removed`);
    } catch (problem) {
      showToast(problemMessage(problem), "error");
    } finally {
      setIsSavingTables(false);
    }
  }
  // QR codes open in a new tab: "print" is the A4 sticker sheet (Save as PDF), "view" is one large QR to test with a phone
  function showQr(tableNumbers: number[], mode: "print" | "view") {
    if (!openTableQr(tableNumbers, mode)) showToast("Your browser blocked the new tab. Allow pop-ups for this site and try again.");
  }

  return (
    <>
      <PageHeaderActions>
        <AdminButton Icon={Printer} onClick={() => showQr(tables.map((table) => table.number), "print")}>Print QR stickers (PDF)</AdminButton>
        <AdminButton Icon={Plus} onClick={() => { setAddCountText("1"); setIsAddingTables(true); }}>Add table</AdminButton>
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
                      { label: "Remove table", Icon: Trash2, onSelect: () => setTableToRemove(table) },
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
            // one kind of option per column, each with its heading; on smaller screens the buttons show as icons, named on hover
            {
              key: "qr", header: "QR", align: "center", render: (table) => linkActions([
                { label: "View QR", title: `View the QR for table ${table.number}`, Icon: QrCode, onClick: () => showQr([table.number], "view") },
              ]),
            },
            {
              key: "download", header: "Download", align: "center", render: (table) => linkActions([
                { label: "Sticker PDF", title: `Print or save the QR sticker for table ${table.number} as a PDF`, Icon: Printer, onClick: () => showQr([table.number], "print") },
              ]),
            },
            {
              key: "link", header: "Link", align: "center", render: (table) => linkActions([
                { label: "Copy", title: `Copy the ordering link for table ${table.number}`, Icon: Copy, onClick: () => copyLink(table.number) },
                { label: "Open page", title: `Open the ordering page for table ${table.number}`, Icon: ExternalLink, onClick: () => window.open(orderLinkFor(table.number), "_blank", "noopener") },
              ]),
            },
            {
              key: "remove", header: "Remove", align: "center", render: (table) => linkActions([
                { label: "Remove", title: `Remove table ${table.number}`, Icon: Trash2, onClick: () => setTableToRemove(table), isRemove: true },
              ]),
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
      {isAddingTables && (
        <AdminModal
          title="Add tables"
          subtitle={`You have ${TABLES} ${TABLES === 1 ? "table" : "tables"}. ${data.removedTables.length ? "Removed table numbers come back first, then new ones." : "New ones get the next numbers."}`}
          onClose={() => { if (!isSavingTables) setIsAddingTables(false); }}
          onSubmit={() => void saveAddTables()}
          footer={
            <>
              <AdminButton variant="secondary" onClick={() => setIsAddingTables(false)} disabled={isSavingTables}>Cancel</AdminButton>
              <AdminButton type="submit" disabled={isSavingTables || !addCountIsValid}>
                {isSavingTables ? "Adding…" : addCountIsValid ? `Add ${addCount} ${addCount === 1 ? "table" : "tables"}` : "Add tables"}
              </AdminButton>
            </>
          }
        >
          {roomForMore < 1 ? (
            <p className={styles["clear-table-warning"]}>The café already has the most tables allowed ({MAX_TABLES}).</p>
          ) : (
            <FormField
              label="How many tables to add?" htmlFor="add-table-count"
              error={addCountText && !addCountIsValid ? `Enter a number from 1 to ${roomForMore}.` : undefined}
              hint={addCountIsValid ? `${listTables(numbersToAdd)} will be added. The ordering link and QR are made for you${numbersToAdd.some((n) => n <= data.tableCount) ? ", and an old sticker with that number works again" : ""}.` : undefined}
            >
              <input
                id="add-table-count" className={formInputClass} inputMode="numeric" autoComplete="off"
                value={addCountText} onChange={(event) => setAddCountText(event.target.value.replace(/[^\d]/g, "").slice(0, 3))}
                aria-invalid={Boolean(addCountText) && !addCountIsValid}
              />
            </FormField>
          )}
        </AdminModal>
      )}

      {tableToRemove && (() => {
        const whyStays = whyTableStays(tableToRemove);
        return (
          <AdminModal
            title={`Remove table ${tableToRemove.number}?`}
            subtitle="The other tables keep their numbers and QR stickers."
            onClose={() => { if (!isSavingTables) setTableToRemove(null); }}
            footer={
              <>
                <AdminButton variant="secondary" onClick={() => setTableToRemove(null)} disabled={isSavingTables}>{whyStays ? "Close" : "Cancel"}</AdminButton>
                {!whyStays && (
                  <AdminButton variant="danger" onClick={() => void saveRemoveTable(tableToRemove)} disabled={isSavingTables}>
                    {isSavingTables ? "Removing…" : `Remove table ${tableToRemove.number}`}
                  </AdminButton>
                )}
              </>
            }
          >
            {whyStays
              ? <p className={styles["clear-table-warning"]}>{whyStays}</p>
              : <p>Table {tableToRemove.number} is free. Once it's removed, its QR sticker stops working, so take the sticker off the table. "Add table" brings it back with the same number, and the same sticker works again.</p>}
          </AdminModal>
        );
      })()}
      {toast}
    </>
  );
}
