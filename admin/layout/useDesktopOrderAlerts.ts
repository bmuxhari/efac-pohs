/* New-order alerts inside the desktop app (desktop-app/). Push notifications, which the browsers use
   (useAdminOrderAlerts.ts), don't exist there: the app has no push service. The app stays open by the clock when its window is
   closed, so this page shows the notification itself, from the bell's own list of new orders (useOrderNotifications.ts). */
import { useEffect, useRef } from "react";
import { askToOpenOrder, type LiveOrder } from "../live-orders/useLiveOrders";
import { tableLabel } from "../tables/tableLabel";
import type { OrderNotifications } from "./useOrderNotifications";

export const isDesktopApp = /\bElectron\//.test(navigator.userAgent);
const LATE = 2 * 60_000; // an order that shows up a little after a newer one still gets its alert

export function showDesktopAlert(title: string, body: string, tag: string, onOpen?: () => void) {
  const alert = new Notification(title, { body, tag, icon: "/images/logo-192.png" }); // Windows adds its sound
  alert.onclick = () => { window.focus(); onOpen?.(); };
}

function alertFor(order: LiveOrder) {
  const items = order.items.reduce((total, item) => total + item.qty, 0);
  showDesktopAlert(`New order · ${tableLabel(order.table)}`,
    `Bill ${order.number} · KOT #${order.kotNumber} · ${order.customerName || "Guest"} · ₹${order.total.toLocaleString("en-IN")} · ${items} ${items === 1 ? "item" : "items"}`,
    `staff-order-${order.id}`, () => askToOpenOrder(order));
}

/* one alert for each order that comes in from now on; the ones already waiting are only noted */
export function useDesktopOrderAlerts({ status, orders }: OrderNotifications, isOn: boolean) {
  const known = useRef<{ ids: Set<string>; newest: number } | null>(null);
  useEffect(() => {
    if (!isDesktopApp || status !== "ready") return;
    const before = known.current ?? { ids: new Set<string>(), newest: Infinity };
    // clearing the newest 50 brings older ones onto the list: those aren't new
    const arrived = orders.filter((order) => !before.ids.has(order.id) && order.placedAt > before.newest - LATE);
    if (isOn) [...arrived].reverse().forEach(alertFor);
    orders.forEach((order) => before.ids.add(order.id));
    known.current = { ids: before.ids, newest: Math.max(known.current?.newest ?? 0, ...orders.map((order) => order.placedAt)) };
  }, [status, orders, isOn]);
}
