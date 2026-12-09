import { useEffect, useRef } from "react";

export const DEFAULT_STALE_MS = 60_000;

/**
 * Refreshes stale data when the tab becomes visible or the window regains focus.
 * Fires at most when `lastFetchedAt` is older than `staleMs` and no work/modals block it.
 */
export function useStaleFocusRefresh({
  lastFetchedAt,
  isBusy = false,
  isBlocked = false,
  onRefresh,
  staleMs = DEFAULT_STALE_MS
}) {
  const onRefreshRef = useRef(onRefresh);
  const lastFetchedAtRef = useRef(lastFetchedAt);
  const isBusyRef = useRef(isBusy);
  const isBlockedRef = useRef(isBlocked);

  onRefreshRef.current = onRefresh;
  lastFetchedAtRef.current = lastFetchedAt;
  isBusyRef.current = isBusy;
  isBlockedRef.current = isBlocked;

  useEffect(() => {
    const tryRefresh = () => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      if (isBusyRef.current || isBlockedRef.current) return;

      const fetchedAt = lastFetchedAtRef.current;
      if (!Number.isFinite(fetchedAt)) return;
      if (Date.now() - fetchedAt < staleMs) return;

      if (typeof onRefreshRef.current === "function") {
        onRefreshRef.current();
      }
    };

    const handleVisibilityChange = () => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        tryRefresh();
      }
    };

    window.addEventListener("focus", tryRefresh);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.removeEventListener("focus", tryRefresh);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [staleMs]);
}

export default useStaleFocusRefresh;
