/* The bill for one order: items, discount, total, how it was paid and any refund. Used on Payments and Refunds. */
import { AdminModal } from "../components/AdminModal";
import { AdminButton } from "../components/AdminButton";
import { dayAndTime, rupees, type HistoryOrder } from "../sample-data/sampleCafeHistory";
import styles from "./PaymentsPage.module.css";

export function OrderBillModal({ order, onClose }: { order: HistoryOrder; onClose: () => void }) {
  return (
    <AdminModal
      title={`Order #${order.number}`}
      subtitle={`Table ${order.table} · ${order.customerName} · ${dayAndTime(order.placedAt)}`}
      onClose={onClose}
      footer={<AdminButton variant="secondary" onClick={onClose}>Close</AdminButton>}
    >
      <ul className={styles["bill-item-list"]}>
        {order.items.map((item) => (
          <li key={item.id}><span>{item.qty} × {item.name}</span><span>{rupees(item.price * item.qty)}</span></li>
        ))}
      </ul>
      <dl className={styles["bill-sum-list"]}>
        <div><dt>Items</dt><dd>{rupees(order.subtotal)}</dd></div>
        {(order.drinkOff ?? 0) > 0 && <div><dt>Free drink{order.freeDrinkName ? ` (${order.freeDrinkName})` : ""}</dt><dd>− {rupees(order.drinkOff!)}</dd></div>}
        {(order.dessertOff ?? 0) > 0 && <div><dt>Free dessert{order.freeDessertName ? ` (${order.freeDessertName})` : ""}</dt><dd>− {rupees(order.dessertOff!)}</dd></div>}
        {order.discount > 0 && <div><dt>{order.usedReward && !order.dessertOff ? `Star reward (${order.percent}% off)` : `Offer (${order.percent}% off)`}</dt><dd>− {rupees(order.discount)}</dd></div>}
        {(order.serviceCharge ?? 0) > 0 && <div><dt>Service charge</dt><dd>{rupees(order.serviceCharge!)}</dd></div>}
        {(order.cgst ?? 0) > 0 && <div><dt>CGST</dt><dd>{rupees(order.cgst!)}</dd></div>}
        {(order.sgst ?? 0) > 0 && <div><dt>SGST</dt><dd>{rupees(order.sgst!)}</dd></div>}
        <div className={styles["bill-total-row"]}><dt>Total</dt><dd>{rupees(order.total)}</dd></div>
        {order.paymentStatus === "cancelled"
          ? <div><dt>Cancelled</dt><dd>{order.cancelledBy ? `by ${order.cancelledBy}` : "Yes"}{order.cancelledAt ? `, ${dayAndTime(order.cancelledAt)}` : ""}</dd></div>
          : <div><dt>Paid</dt><dd>{order.paymentStatus === "waiting" ? "Not yet" : `By ${order.paymentMethod}`}</dd></div>}
        {order.refundedAmount > 0 && <div><dt>Refunded</dt><dd>− {rupees(order.refundedAmount)}</dd></div>}
      </dl>
      {order.paymentStatus === "cancelled" && order.cancelReason && (
        <p className={styles["bill-cancel-note"]}><b>Why it was cancelled:</b> {order.cancelReason}. Not counted as a sale.</p>
      )}
    </AdminModal>
  );
}
