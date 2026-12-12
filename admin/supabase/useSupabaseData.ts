/* Loads data for an admin page and, if asked, fetches it again every few seconds while the page is on screen.
   If a refresh fails, the last good data stays on screen with isStale = true, so a Wi-Fi blip doesn't blank the page. */
import { useCallback, useEffect, useRef, useState } from "react";
import { problemMessage } from "./adminSupabaseRequests";

export type SupabaseDataState<Data> =
  | { status: "loading" }
  | { status: "problem"; message: string }
  | { status: "ready"; data: Data; isStale: boolean };

export function useSupabaseData<Data>(read: () => Promise<Data>, refreshEveryMs = 0) {
  const [state, setState] = useState<SupabaseDataState<Data>>({ status: "loading" });
  const readRef = useRef(read);
  readRef.current = read;

  const reload = useCallback(async () => {
    try {
      const data = await readRef.current();
      setState({ status: "ready", data, isStale: false });
    } catch (problem) {
      setState((current) => (current.status === "ready" ? { ...current, isStale: true } : { status: "problem", message: problemMessage(problem) }));
    }
  }, []);

  useEffect(() => {
    void reload();
    if (!refreshEveryMs) return;
    const refreshIfVisible = () => { if (document.visibilityState === "visible") void reload(); };
    const timer = window.setInterval(refreshIfVisible, refreshEveryMs);
    document.addEventListener("visibilitychange", refreshIfVisible); // coming back to the tab: up to date at once
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", refreshIfVisible); };
  }, [reload, refreshEveryMs]);

  return { state, reload };
}
