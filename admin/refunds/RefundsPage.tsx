/* Refunds & complaints: when something goes wrong with an order (item ran out, wrong item, cold food),
   staff write it down here, and the owner gives money back or closes it without a refund. */
import { useState } from "react";
import { CircleArrowLeft, CircleCheck, MessageSquareWarning, Plus, ReceiptText, Undo2, XCircle } from "lucide-react";
import { StatCard, StatCardRow } from "../components/StatCard";
import { SectionCard } from "../components/SectionCard";
import { FilterPills } from "../components/FilterPills";
import { SampleDataBadge, StatusPill } from "../components/StatusPill";
import { DataTable } from "../components/DataTable";
import { RowActionsMenu } from "../components/RowActionsMenu";
import { AdminButton } from "../components/AdminButton";
import { AdminModal, FormField, ModalSection, formInputClass, formTwoColumnClass } from "../components/AdminModal";
import { useAdminToast } from "../components/useAdminToast";
import { PageHeaderActions } from "../layout/PageHeaderActions";
import { OrderBillModal } from "../payments/OrderBillModal";
import {
  dayAndTime, rupees, sampleHistoryStore,
  type ComplaintReason, type ComplaintStatus, type HistoryOrder, type PaymentMethod, type SampleComplaint,
} from "../sample-data/sampleCafeHistory";
import styles from "./RefundsPage.module.css";

type FilterKey = "all" | ComplaintStatus;
const STATUS_PILL: Record<ComplaintStatus, { label: string; tone: "orange" | "grey" | "sage" }> = {
  open: { label: "Open", tone: "orange" },
  refunded: { label: "Refunded", tone: "sage" },
  closed: { label: "Closed, no refund", tone: "grey" },
};
const REASONS: ComplaintReason[] = ["Item ran out", "Wrong item", "Food quality", "Waited too long", "Charged twice", "Other"];

export function RefundsPage({ searchText }: { searchText: string }) {
  const { orders, complaints } = sampleHistoryStore.useValue();
  const [activeFilter, setActiveFilter] = useState<FilterKey>("open");
  const [isNewComplaintOpen, setIsNewComplaintOpen] = useState(false);
  const [complaintToRefund, setComplaintToRefund] = useState<SampleComplaint | null>(null);
  const [complaintToClose, setComplaintToClose] = useState<SampleComplaint | null>(null);
  const [billToShow, setBillToShow] = useState<HistoryOrder | null>(null);
  const { toast, showToast } = useAdminToast();

  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime();
  const thisMonth = complaints.filter((complaint) => complaint.createdAt >= monthStart);
  const orderOf = (complaint: SampleComplaint) => orders.find((order) => order.number === complaint.orderNumber)!;
  const words = searchText.trim().toLowerCase().replace(/^#/, "");
  const visibleComplaints = complaints
    .filter((complaint) => activeFilter === "all" || complaint.status === activeFilter)
    .filter((complaint) => !words || String(complaint.orderNumber).includes(words) || complaint.customerName.toLowerCase().includes(words) || complaint.reason.toLowerCase().includes(words))
    .sort((a, b) => b.createdAt - a.createdAt);
  const countOf = (status: ComplaintStatus) => complaints.filter((complaint) => complaint.status === status).length;

  function addComplaint(complaint: SampleComplaint) {
    sampleHistoryStore.change((history) => ({ ...history, complaints: [complaint, ...history.complaints] }));
    setIsNewComplaintOpen(false);
    setActiveFilter("open");
    showToast(`Complaint for order #${complaint.orderNumber} saved`);
  }
  function refund(complaint: SampleComplaint, amount: number, method: PaymentMethod) {
    sampleHistoryStore.change((history) => ({
      ...history,
      complaints: history.complaints.map((candidate) => (candidate.id === complaint.id ? { ...candidate, status: "refunded", refundedAmount: amount, refundMethod: method } : candidate)),
      orders: history.orders.map((order) => {
        if (order.number !== complaint.orderNumber) return order;
        const refundedAmount = order.refundedAmount + amount;
        return { ...order, refundedAmount, paymentStatus: refundedAmount >= order.total ? "refunded" : order.paymentStatus };
      }),
    }));
    setComplaintToRefund(null);
    showToast(`${rupees(amount)} refunded to ${complaint.customerName} by ${method}`);
  }
  function close(complaint: SampleComplaint, closeNote: string) {
    sampleHistoryStore.change((history) => ({
      ...history,
      complaints: history.complaints.map((candidate) => (candidate.id === complaint.id ? { ...candidate, status: "closed", closeNote } : candidate)),
    }));
    setComplaintToClose(null);
    showToast(`Complaint for order #${complaint.orderNumber} closed`);
  }

  return (
    <>
      <PageHeaderActions>
        <AdminButton Icon={Plus} onClick={() => setIsNewComplaintOpen(true)}>New complaint</AdminButton>
      </PageHeaderActions>

      <StatCardRow>
        <StatCard label="Open complaints" value={countOf("open")} Icon={MessageSquareWarning} isHighlighted={countOf("open") > 0} note={countOf("open") ? "Waiting for the owner" : "Nothing waiting"} />
        <StatCard label="Refunded this month" value={rupees(thisMonth.reduce((sum, complaint) => sum + complaint.refundedAmount, 0))} Icon={CircleArrowLeft} note={`${thisMonth.filter((complaint) => complaint.status === "refunded").length} refunds`} />
        <StatCard label="Closed, no refund" value={thisMonth.filter((complaint) => complaint.status === "closed").length} Icon={CircleCheck} note="This month" />
        <StatCard label="Complaints this month" value={thisMonth.length} Icon={Undo2} note={`Most common: ${mostCommonReason(thisMonth) ?? "none"}`} />
      </StatCardRow>

      <SectionCard
        title="Complaints"
        subtitle="Only the owner can give a refund."
        badge={<SampleDataBadge />}
        tools={
          <FilterPills
            groupLabel="Show complaints"
            activeKey={activeFilter}
            onChange={setActiveFilter}
            options={[
              { key: "open", label: "Open", count: countOf("open") },
              { key: "refunded", label: "Refunded", count: countOf("refunded") },
              { key: "closed", label: "Closed", count: countOf("closed") },
              { key: "all", label: "All", count: complaints.length },
            ]}
          />
        }
      >
        <DataTable
          caption="Complaints"
          rows={visibleComplaints}
          rowKey={(complaint) => complaint.id}
          isRowHighlighted={(complaint) => complaint.status === "open"}
          emptyMessage={words ? `No complaints match "${searchText.trim()}".` : activeFilter === "open" ? "No open complaints. Nice." : "No complaints here."}
          columns={[
            {
              key: "problem", header: "Problem", isMainColumn: true, render: (complaint) => (
                <span className={styles["problem-cell"]}>
                  <b>{complaint.reason}</b>
                  <small>{complaint.note}</small>
                  {complaint.closeNote && <small>Closed: {complaint.closeNote}</small>}
                </span>
              ),
            },
            { key: "order", header: "Order", render: (complaint) => <span className={styles["order-cell"]}>#{complaint.orderNumber} · Table {complaint.table}<small>{dayAndTime(complaint.createdAt)}</small></span> },
            { key: "customer", header: "Customer", render: (complaint) => complaint.customerName },
            {
              key: "amount", header: "Money back", align: "end", render: (complaint) => (
                complaint.status === "refunded"
                  ? <span className={styles["order-cell"]}>{rupees(complaint.refundedAmount)}<small>by {complaint.refundMethod}</small></span>
                  : <span className={styles["order-cell"]}>{rupees(complaint.amountAsked)}<small>asked</small></span>
              ),
            },
            { key: "status", header: "Status", align: "center", render: (complaint) => <StatusPill tone={STATUS_PILL[complaint.status].tone}>{STATUS_PILL[complaint.status].label}</StatusPill> },
            {
              key: "actions", header: "", render: (complaint) => (
                <RowActionsMenu
                  menuLabel={`Complaint for order #${complaint.orderNumber} actions`}
                  actions={[
                    { label: "Refund…", Icon: CircleArrowLeft, isHidden: complaint.status !== "open", onSelect: () => setComplaintToRefund(complaint) },
                    { label: "Close without refund…", Icon: XCircle, isHidden: complaint.status !== "open", onSelect: () => setComplaintToClose(complaint) },
                    { label: "View order", Icon: ReceiptText, onSelect: () => setBillToShow(orderOf(complaint)) },
                  ]}
                />
              ),
            },
          ]}
        />
      </SectionCard>

      {isNewComplaintOpen && <NewComplaintModal orders={orders} onSave={addComplaint} onClose={() => setIsNewComplaintOpen(false)} />}
      {complaintToRefund && <RefundModal complaint={complaintToRefund} order={orderOf(complaintToRefund)} onRefund={refund} onClose={() => setComplaintToRefund(null)} />}
      {complaintToClose && <CloseComplaintModal complaint={complaintToClose} onCloseComplaint={close} onClose={() => setComplaintToClose(null)} />}
      {billToShow && <OrderBillModal order={billToShow} onClose={() => setBillToShow(null)} />}
      {toast}
    </>
  );
}

function mostCommonReason(complaints: SampleComplaint[]) {
  const counts = new Map<string, number>();
  for (const complaint of complaints) counts.set(complaint.reason, (counts.get(complaint.reason) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
}

function NewComplaintModal({ orders, onSave, onClose }: { orders: HistoryOrder[]; onSave: (complaint: SampleComplaint) => void; onClose: () => void }) {
  const [orderNumberText, setOrderNumberText] = useState("");
  const [reason, setReason] = useState<ComplaintReason>("Item ran out");
  const [note, setNote] = useState("");
  const [amountText, setAmountText] = useState("");
  const [errors, setErrors] = useState<Partial<Record<"order" | "note" | "amount", string>>>({});
  const order = orders.find((candidate) => String(candidate.number) === orderNumberText.trim());
  const refundableLeft = order ? order.total - order.refundedAmount : 0;

  function save() {
    const amount = Number(amountText || 0);
    const nextErrors: typeof errors = {};
    if (!orderNumberText.trim()) nextErrors.order = "Enter the order number from the bill.";
    else if (!order) nextErrors.order = "No order with this number.";
    else if (order.paymentStatus === "waiting") nextErrors.order = "This order isn't paid yet. Fix the bill instead of refunding.";
    if (!note.trim()) nextErrors.note = "Write what happened, in a few words.";
    if (order && (!Number.isInteger(amount) || amount < 0 || amount > refundableLeft)) nextErrors.amount = `Enter up to ${rupees(refundableLeft)}, or 0 for no money back.`;
    setErrors(nextErrors);
    const firstError = (["order", "note", "amount"] as const).find((field) => nextErrors[field]);
    if (firstError) { document.getElementById(`new-complaint-${firstError}`)?.focus(); return; }
    onSave({
      id: `complaint-${Date.now()}`, orderNumber: order!.number, table: order!.table, customerName: order!.customerName,
      createdAt: Date.now(), reason, note: note.trim(), amountAsked: amount, status: "open", refundedAmount: 0,
    });
  }

  return (
    <AdminModal
      title="New complaint"
      subtitle="Write it down now. The owner decides on the refund."
      onClose={onClose}
      onSubmit={save}
      footer={<><AdminButton variant="secondary" onClick={onClose}>Cancel</AdminButton><AdminButton type="submit">Save complaint</AdminButton></>}
    >
      <ModalSection number={1} title="Which order">
        <FormField label="Order number" htmlFor="new-complaint-order" error={errors.order} hint={order ? `${order.customerName} · Table ${order.table} · ${rupees(order.total)} · ${dayAndTime(order.placedAt)}` : "On the bill and on Live orders, e.g. 1043."}>
          <input id="new-complaint-order" className={formInputClass} inputMode="numeric" value={orderNumberText} onChange={(event) => setOrderNumberText(event.target.value.replace(/[^\d]/g, ""))} aria-invalid={Boolean(errors.order)} autoComplete="off" />
        </FormField>
      </ModalSection>
      <ModalSection number={2} title="What went wrong">
        <FormField label="Problem" htmlFor="new-complaint-reason">
          <select id="new-complaint-reason" className={formInputClass} value={reason} onChange={(event) => setReason(event.target.value as ComplaintReason)}>
            {REASONS.map((option) => <option key={option}>{option}</option>)}
          </select>
        </FormField>
        <FormField label="What happened" htmlFor="new-complaint-note" error={errors.note}>
          <textarea id="new-complaint-note" className={formInputClass} value={note} onChange={(event) => setNote(event.target.value)} maxLength={200} aria-invalid={Boolean(errors.note)} />
        </FormField>
      </ModalSection>
      <ModalSection number={3} title="Money back">
        <FormField label="Amount the customer asks for" htmlFor="new-complaint-amount" error={errors.amount} hint={order ? `Up to ${rupees(refundableLeft)}. Leave empty for none.` : "Leave empty for none."}>
          <input id="new-complaint-amount" className={formInputClass} inputMode="numeric" value={amountText} onChange={(event) => setAmountText(event.target.value.replace(/[^\d]/g, ""))} aria-invalid={Boolean(errors.amount)} autoComplete="off" />
        </FormField>
      </ModalSection>
    </AdminModal>
  );
}

function RefundModal({ complaint, order, onRefund, onClose }: { complaint: SampleComplaint; order: HistoryOrder; onRefund: (complaint: SampleComplaint, amount: number, method: PaymentMethod) => void; onClose: () => void }) {
  const refundableLeft = order.total - order.refundedAmount;
  const [amountText, setAmountText] = useState(String(Math.min(complaint.amountAsked, refundableLeft) || ""));
  const [method, setMethod] = useState<PaymentMethod>(order.paymentMethod ?? "UPI");
  const [error, setError] = useState("");

  function confirm() {
    const amount = Number(amountText);
    if (!Number.isInteger(amount) || amount < 1 || amount > refundableLeft) {
      setError(`Enter an amount from ₹1 to ${rupees(refundableLeft)}.`);
      document.getElementById("refund-amount")?.focus();
      return;
    }
    onRefund(complaint, amount, method);
  }

  return (
    <AdminModal
      title={`Refund order #${order.number}`}
      subtitle={`${order.customerName} · paid ${rupees(order.total)} by ${order.paymentMethod}`}
      onClose={onClose}
      onSubmit={confirm}
      footer={<><AdminButton variant="secondary" onClick={onClose}>Cancel</AdminButton><AdminButton type="submit" variant="danger">Refund {amountText ? rupees(Number(amountText)) : ""}</AdminButton></>}
    >
      <p className={styles["owner-only-note"]}>Only the owner can do this. Send the money back first, then confirm here.</p>
      <div className={formTwoColumnClass}>
        <FormField label="Amount" htmlFor="refund-amount" error={error} hint={`Up to ${rupees(refundableLeft)}`}>
          <input id="refund-amount" className={formInputClass} inputMode="numeric" value={amountText} onChange={(event) => setAmountText(event.target.value.replace(/[^\d]/g, ""))} aria-invalid={Boolean(error)} autoComplete="off" />
        </FormField>
        <FormField label="Paid back by" htmlFor="refund-method">
          <select id="refund-method" className={formInputClass} value={method} onChange={(event) => setMethod(event.target.value as PaymentMethod)}>
            <option>UPI</option><option>Cash</option><option>Card</option>
          </select>
        </FormField>
      </div>
    </AdminModal>
  );
}

function CloseComplaintModal({ complaint, onCloseComplaint, onClose }: { complaint: SampleComplaint; onCloseComplaint: (complaint: SampleComplaint, note: string) => void; onClose: () => void }) {
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  function confirm() {
    if (!note.trim()) { setError("Write how it was sorted out."); document.getElementById("close-complaint-note")?.focus(); return; }
    onCloseComplaint(complaint, note.trim());
  }
  return (
    <AdminModal
      title="Close without refund?"
      subtitle={`Order #${complaint.orderNumber} · ${complaint.reason}`}
      onClose={onClose}
      onSubmit={confirm}
      footer={<><AdminButton variant="secondary" onClick={onClose}>Cancel</AdminButton><AdminButton type="submit">Close complaint</AdminButton></>}
    >
      <FormField label="How was it sorted out?" htmlFor="close-complaint-note" error={error} hint="For example: remade the dish, customer happy.">
        <textarea id="close-complaint-note" className={formInputClass} value={note} onChange={(event) => setNote(event.target.value)} maxLength={200} aria-invalid={Boolean(error)} />
      </FormField>
    </AdminModal>
  );
}
