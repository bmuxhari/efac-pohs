/* The red number on "Live orders" in the sidebar: how many orders nobody on the staff has opened yet.
   Asked every 10 seconds while the admin is on screen, and straight away when an order is opened or cancelled.
   Before 024_order-seen.sql has been run, or if the server can't be reached, it shows nothing. */
import { useEffect, useState } from "react";
import { ORDERS_SEEN_EVENT, readNewOrderCount } from "../live-orders/useLiveOrders";

const ASK_EVERY_MS = 10_000;

export function useNewOrderCount(isOn: boolean): number {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!isOn) { setCount(0); return; }
    let isGone = false;
    const ask = () => {
      if (document.visibilityState !== "visible") return;
      readNewOrderCount().then((value) => { if (!isGone) setCount(value); }, () => {}); // keep the last number on a blip
    };
    ask();
    const timer = window.setInterval(ask, ASK_EVERY_MS);
    document.addEventListener("visibilitychange", ask);
    window.addEventListener(ORDERS_SEEN_EVENT, ask);
    return () => {
      isGone = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", ask);
      window.removeEventListener(ORDERS_SEEN_EVENT, ask);
    };
  }, [isOn]);
  return count;
}
