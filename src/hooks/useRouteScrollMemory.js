import { useCallback, useEffect, useLayoutEffect, useRef } from "react";

export const MAX_RESTORE_ITEMS = 250;

const DEFAULT_STATE = {
  loadedCount: 0,
  outOfStockExpanded: false,
  scrollY: 0,
  updatedAt: 0
};

function clampLoadedCount(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0;
  return Math.min(Math.max(0, Math.trunc(numeric)), MAX_RESTORE_ITEMS);
}

function readCache(cacheKey) {
  try {
    if (typeof sessionStorage === "undefined") return { ...DEFAULT_STATE };
    const raw = sessionStorage.getItem(cacheKey);
    if (!raw) return { ...DEFAULT_STATE };
    const parsed = JSON.parse(raw);
    return {
      loadedCount: clampLoadedCount(parsed?.loadedCount),
      outOfStockExpanded: parsed?.outOfStockExpanded === true,
      scrollY: Number.isFinite(parsed?.scrollY) ? Math.max(0, parsed.scrollY) : 0,
      updatedAt: Number.isFinite(parsed?.updatedAt) ? parsed.updatedAt : 0
    };
  } catch {
    return { ...DEFAULT_STATE };
  }
}

/**
 * Persists pagination + scroll state per route in `sessionStorage` and restores
 * the previous scroll position once the initial data load commits its DOM.
 */
export function useRouteScrollMemory(routeKey, { ready = true } = {}) {
  const cacheKey = `mazra3a:view:${routeKey}`;
  const initialRef = useRef(null);
  if (initialRef.current === null) {
    initialRef.current = readCache(cacheKey);
  }

  const stateRef = useRef({ ...initialRef.current });
  const hasRestoredRef = useRef(false);
  const trackingRef = useRef(false);
  const frameRef = useRef(0);

  const persist = useCallback(() => {
    try {
      if (typeof sessionStorage === "undefined") return;
      sessionStorage.setItem(
        cacheKey,
        JSON.stringify({ ...stateRef.current, updatedAt: Date.now() })
      );
    } catch {
      /* sessionStorage can be unavailable (private mode / quota); ignore. */
    }
  }, [cacheKey]);

  const rememberLoadedCount = useCallback(
    (count) => {
      const next = clampLoadedCount(count);
      if (stateRef.current.loadedCount === next) return;
      stateRef.current.loadedCount = next;
      persist();
    },
    [persist]
  );

  const rememberOutOfStockExpanded = useCallback(
    (expanded) => {
      const next = Boolean(expanded);
      if (stateRef.current.outOfStockExpanded === next) return;
      stateRef.current.outOfStockExpanded = next;
      persist();
    },
    [persist]
  );

  useEffect(() => {
    const requestFrame =
      typeof requestAnimationFrame === "function"
        ? requestAnimationFrame
        : (callback) => setTimeout(callback, 16);
    const cancelFrame =
      typeof cancelAnimationFrame === "function" ? cancelAnimationFrame : clearTimeout;

    const handleScroll = () => {
      if (!trackingRef.current || frameRef.current) return;
      frameRef.current = requestFrame(() => {
        frameRef.current = 0;
        stateRef.current.scrollY =
          typeof window !== "undefined" ? Math.max(0, window.scrollY || 0) : 0;
        persist();
      });
    };

    window.addEventListener("scroll", handleScroll, { passive: true });

    return () => {
      window.removeEventListener("scroll", handleScroll);
      if (frameRef.current) {
        cancelFrame(frameRef.current);
        frameRef.current = 0;
      }
      if (trackingRef.current && typeof window !== "undefined") {
        stateRef.current.scrollY = Math.max(0, window.scrollY || 0);
        persist();
      }
    };
  }, [persist]);

  useLayoutEffect(() => {
    if (!ready || hasRestoredRef.current) return undefined;
    const target = stateRef.current.scrollY || 0;

    const frame = requestAnimationFrame(() => {
      hasRestoredRef.current = true;
      if (typeof window !== "undefined") {
        window.scrollTo({ top: target, behavior: "instant" });
      }
      trackingRef.current = true;
    });

    return () => cancelAnimationFrame(frame);
  }, [ready]);

  return {
    cachedLoadedCount: initialRef.current.loadedCount,
    cachedOutOfStockExpanded: initialRef.current.outOfStockExpanded,
    rememberLoadedCount,
    rememberOutOfStockExpanded
  };
}

export default useRouteScrollMemory;
