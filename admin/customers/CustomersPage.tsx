/* Customers, from Supabase: everyone who has ordered (they log in with WhatsApp on the customer site), their stars this
   month, rewards waiting, how often they come and what they spend. Stars and rewards are the ones the site keeps
   (place_customer_order); the rules shown are the ones set on the Offers page. Owners and managers only. */
import { useState } from "react";
import { Cookie, Copy, CupSoda, Gift, Phone, ReceiptText, Repeat, UserPlus, UsersRound } from "lucide-react";
import { StatCard, StatCardRow } from "../components/StatCard";
import { SectionCard } from "../components/SectionCard";
import { FilterPills } from "../components/FilterPills";
import { StatusPill } from "../components/StatusPill";
import { DataTable } from "../components/DataTable";
import { RowActionsMenu } from "../components/RowActionsMenu";
import { AdminModal } from "../components/AdminModal";
import { AdminButton } from "../components/AdminButton";
import { useAdminToast } from "../components/useAdminToast";
import { canSeeCustomers, useStaffMember } from "../supabase/useAdminSession";
import { problemMessage } from "../supabase/adminSupabaseRequests";
import { useSupabaseData } from "../supabase/useSupabaseData";
import { dayAndTime, rupees, shortDate } from "../sample-data/sampleCafeHistory";
import type { LiveOrder } from "../live-orders/useLiveOrders";
import { readCustomerOrders, readCustomers, type CustomerSummary, type CustomersData } from "./useCustomersData";
import styles from "./CustomersPage.module.css";

type FilterKey = "all" | "reward" | "regulars" | "new";
type CustomerOrdersState = { status: "loading" } | { status: "problem"; message: string } | { status: "ready"; orders: LiveOrder[] };

const formatPhone = (phone: string) => `+91 ${phone.slice(0, 5)} ${phone.slice(5)}`;

export function CustomersPage({ searchText }: { searchText: string }) {
  if (!canSeeCustomers(useStaffMember())) {
    return <p className={styles["customers-status-message"]}>Customers' names and phone numbers are only shown to the owner and managers.</p>;
  }
  return <CustomersLoader searchText={searchText} />;
}

function CustomersLoader({ searchText }: { searchText: string }) {
  const { state, reload } = useSupabaseData(readCustomers);
  if (state.status === "loading") return <p className={styles["customers-status-message"]} role="status">Loading customers…</p>;
  if (state.status === "problem") {
    return (
      <div className={styles["customers-status-message"]} role="alert">
        <p>We couldn't load the customers. {state.message}</p>
        <AdminButton variant="secondary" onClick={() => void reload()}>Try again</AdminButton>
      </div>
    );
  }
  return <CustomersList data={state.data} searchText={searchText} />;
}

function CustomersList({ data, searchText }: { data: CustomersData; searchText: string }) {
  const { rules, monthStart } = data;
  const [activeFilter, setActiveFilter] = useState<FilterKey>("all");
  const [customerToShow, setCustomerToShow] = useState<CustomerSummary | null>(null);
  const [customerOrders, setCustomerOrders] = useState<CustomerOrdersState>({ status: "loading" });
  const { toast, showToast } = useAdminToast();

  const summaries = data.customers.filter((customer) => customer.orderCount > 0);
  const isRegular = (customer: CustomerSummary) => customer.ordersThisMonth >= 4;
  const isNew = (customer: CustomerSummary) => customer.since >= monthStart;
  const hasRewardWaiting = (customer: CustomerSummary) => customer.rewards > 0 || customer.drinks > 0;
  const matchesFilter: Record<FilterKey, (customer: CustomerSummary) => boolean> = {
    all: () => true, reward: hasRewardWaiting, regulars: isRegular, new: isNew,
  };
  const words = searchText.trim().toLowerCase().replace(/\s+/g, "");
  const visibleCustomers = summaries
    .filter(matchesFilter[activeFilter])
    .filter((customer) => !words || customer.name.toLowerCase().replace(/\s+/g, "").includes(words) || customer.phone.includes(words.replace(/^\+?91/, "")))
    .sort((a, b) => (b.lastVisit ?? 0) - (a.lastVisit ?? 0));

  async function copyPhone(customer: CustomerSummary) {
    try { await navigator.clipboard.writeText(`+91${customer.phone}`); showToast(`${customer.name}'s number copied`); }
    catch { showToast("Couldn't copy. Select the number and copy it.", "error"); }
  }

  async function showOrders(customer: CustomerSummary) {
    setCustomerToShow(customer);
    setCustomerOrders({ status: "loading" });
    try { setCustomerOrders({ status: "ready", orders: await readCustomerOrders(customer.id) }); }
    catch (problem) { setCustomerOrders({ status: "problem", message: problemMessage(problem) }); }
  }

  return (
    <>
      <StatCardRow>
        <StatCard label="Customers" value={summaries.length} Icon={UsersRound} note="Everyone who has ordered" />
        <StatCard label="New this month" value={summaries.filter(isNew).length} Icon={UserPlus} note="First logged in this month" />
        <StatCard label="Regulars" value={summaries.filter(isRegular).length} Icon={Repeat} note="4 or more orders this month" />
        <StatCard
          label="Rewards waiting" value={summaries.filter(hasRewardWaiting).length} Icon={Gift}
          note={`${summaries.filter((customer) => customer.rewards > 0).length} free dessert, ${summaries.filter((customer) => customer.drinks > 0).length} free beverage`}
        />
      </StatCardRow>

      <SectionCard
        title="All customers"
        subtitle={
          `Each order earns one star: a beverage star from ${rupees(rules.drinkMinOrder)}, a dessert star from ${rupees(rules.goldMinOrder)} (before discounts). ` +
          `${rules.starsNeeded} of a kind in a month: the next order that size gets a dessert, or a beverage, free. Stars restart on the 1st.`
        }
        tools={
          <FilterPills
            groupLabel="Show customers"
            activeKey={activeFilter}
            onChange={setActiveFilter}
            options={[
              { key: "all", label: "All", count: summaries.length },
              { key: "reward", label: "Reward waiting", count: summaries.filter(matchesFilter.reward).length },
              { key: "regulars", label: "Regulars", count: summaries.filter(isRegular).length },
              { key: "new", label: "New", count: summaries.filter(isNew).length },
            ]}
          />
        }
      >
        <DataTable
          caption="Customers"
          rows={visibleCustomers}
          rowKey={(customer) => customer.id}
          emptyMessage={words ? `No customers match "${searchText.trim()}".` : summaries.length ? "No customers here." : "No customers yet. Everyone who orders on the site will appear here."}
          columns={[
            { key: "customer", header: "Customer", isMainColumn: true, render: (customer) => <span className={styles["customer-cell"]}><b>{customer.name}</b><small>{formatPhone(customer.phone)}</small></span> },
            {
              key: "stars", header: "Stars", render: (customer) => (
                <span className={styles["stars-cell"]}>
                  <StarRow kind="dessert" stars={customer.stars} starsNeeded={rules.starsNeeded} />
                  <StarRow kind="beverage" stars={customer.drinkStars} starsNeeded={rules.starsNeeded} />
                  {customer.rewards > 0 && <StatusPill tone="green">{customer.rewards > 1 ? `${customer.rewards} free desserts waiting` : "Free dessert waiting"}</StatusPill>}
                  {customer.drinks > 0 && <StatusPill tone="green">{customer.drinks > 1 ? `${customer.drinks} free beverages waiting` : "Free beverage waiting"}</StatusPill>}
                </span>
              ),
            },
            { key: "orders", header: "Orders", isHiddenOnSmallTablet: true, render: (customer) => customer.orderCount },
            { key: "spent", header: "Spent", render: (customer) => rupees(customer.spent) },
            { key: "last", header: "Last order", render: (customer) => (customer.lastVisit ? dayAndTime(customer.lastVisit) : "—") },
            {
              key: "actions", header: "", render: (customer) => (
                <RowActionsMenu
                  menuLabel={`${customer.name} actions`}
                  actions={[
                    { label: "See orders", Icon: ReceiptText, onSelect: () => void showOrders(customer) },
                    { label: "Copy phone number", Icon: Copy, onSelect: () => copyPhone(customer) },
                    { label: "Call", Icon: Phone, onSelect: () => { window.location.href = `tel:+91${customer.phone}`; } },
                  ]}
                />
              ),
            },
          ]}
        />
      </SectionCard>

      {customerToShow && (
        <AdminModal
          title={customerToShow.name}
          subtitle={`${formatPhone(customerToShow.phone)} · customer since ${shortDate(customerToShow.since)}`}
          onClose={() => setCustomerToShow(null)}
          isWide
          footer={<AdminButton variant="secondary" onClick={() => setCustomerToShow(null)}>Close</AdminButton>}
        >
          <dl className={styles["customer-facts"]}>
            <div><dt>Orders</dt><dd>{customerToShow.orderCount}</dd></div>
            <div><dt>Spent</dt><dd>{rupees(customerToShow.spent)}</dd></div>
            <div><dt>Average bill</dt><dd>{rupees(customerToShow.orderCount ? customerToShow.spent / customerToShow.orderCount : 0)}</dd></div>
            <div><dt>Dessert stars this month</dt><dd>{customerToShow.stars} of {rules.starsNeeded}</dd></div>
            <div><dt>Beverage stars this month</dt><dd>{customerToShow.drinkStars} of {rules.starsNeeded}</dd></div>
          </dl>
          <h3 className={styles["customer-orders-title"]}>Last {Math.min(10, customerToShow.orderCount)} orders</h3>
          {customerOrders.status === "loading" && <p className={styles["customer-orders-note"]} role="status">Loading orders…</p>}
          {customerOrders.status === "problem" && <p className={styles["customer-orders-note"]} role="alert">We couldn't load the orders. {customerOrders.message}</p>}
          {customerOrders.status === "ready" && (
            <ul className={styles["customer-order-list"]}>
              {customerOrders.orders.map((order) => (
                <li key={order.id}>
                  <span className={styles["customer-order-main"]}>
                    <b>#{order.number}</b> · {dayAndTime(order.placedAt)} · Table {order.table}
                    <small>{order.items.map((item) => `${item.qty} × ${item.name}`).join(", ")}</small>
                  </span>
                  {(order.status as string) === "cancelled" ? (
                    // cancelled by the café: not a sale, and its stars and rewards were put right
                    <span className={styles["customer-order-total"]}>
                      <s>{rupees(order.total)}</s>
                      <small>cancelled</small>
                    </span>
                  ) : (
                    <span className={styles["customer-order-total"]}>
                      {rupees(order.total)}
                      {order.freeDrinkName && <small>free {order.freeDrinkName}</small>}
                      {order.freeDessertName && <small>free {order.freeDessertName}</small>}
                      {order.usedReward && !order.freeDessertName && !order.freeDrinkName && <small>star reward</small>}
                      {order.starEarned && <small>+1 dessert star</small>}
                      {order.drinkStarEarned && <small>+1 beverage star</small>}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </AdminModal>
      )}
      {toast}
    </>
  );
}

/* One row of stars: cookies for dessert stars, cups for drink stars (like the two cards on the order page) */
function StarRow({ kind, stars, starsNeeded }: { kind: "beverage" | "dessert"; stars: number; starsNeeded: number }) {
  const Icon = kind === "beverage" ? CupSoda : Cookie;
  return (
    <span className={styles["star-row"]} aria-label={`${stars} of ${starsNeeded} ${kind} stars`}>
      {Array.from({ length: starsNeeded }, (_, index) => (
        <Icon key={index} aria-hidden="true" strokeWidth={1.8} className={index < stars ? styles["star-earned"] : styles["star-empty"]} />
      ))}
    </span>
  );
}
