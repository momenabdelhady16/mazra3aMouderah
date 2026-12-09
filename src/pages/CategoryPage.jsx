import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Navigate, useLocation, useParams, useSearchParams } from "react-router";
import { useWorkspace } from "../components/layout/AppShell";
import GroupTile from "../components/inventory/GroupTile";
import ItemTile from "../components/inventory/ItemTile";
import ItemHistoryDrawer from "../components/inventory/ItemHistoryDrawer";
import StocktakeBar from "../components/inventory/StocktakeBar";
import Badge from "../components/ui/Badge";
import Breadcrumb from "../components/ui/Breadcrumb";
import Button from "../components/ui/Button";
import EmptyState from "../components/ui/EmptyState";
import { AlertIcon, ListIcon, SearchIcon } from "../components/ui/Icons";
import { useToast } from "../components/ui/Toast";
import { usePermissions } from "../contexts/PermissionsContext";
import { useRouteScrollMemory } from "../hooks/useRouteScrollMemory";
import { useStaleFocusRefresh } from "../hooks/useStaleFocusRefresh";
import { UNIT_LABELS, inventoryCategoryConfig } from "../models/inventoryModel";
import {
  cleanDisplayText,
  isValidUnitStep,
  isWithinInventoryBounds,
  normalizeText,
  toScaledUnits
} from "../models/inventoryValidation";
import {
  MAX_STOCKTAKE_BATCH_SIZE,
  submitStocktakeBatch,
  validateStocktakeBatchInput
} from "../services/inventoryCommands";
import {
  getCategoryGroups,
  getGroupItems,
  getGroupOutOfStockCount,
  searchCategory,
  searchGroup
} from "../services/inventoryQueries";

const DEFAULT_PAGE_SIZE = 50;

const EMPTY_FLAT_SEARCH = { items: [], isLoading: false, hasError: false };

function formatCount(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return "0";
  return numeric.toLocaleString("en-EG", { maximumFractionDigits: 0 });
}

function parseStrictQuantityInput(raw) {
  if (typeof raw !== "string") return Number.NaN;
  const trimmed = raw.trim();
  if (!trimmed) return Number.NaN;
  if (!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(trimmed)) return Number.NaN;
  const numeric = Number(trimmed);
  return Number.isFinite(numeric) ? numeric : Number.NaN;
}

function formatStocktakeBatchError(error) {
  const code = typeof error?.code === "string" ? error.code : "";
  if (code === "inventory/auth-required") return "Your session expired. Sign in again.";
  if (code === "inventory/user-not-found" || code === "inventory/user-disabled") {
    return "Your account is not authorized for stocktake.";
  }
  if (code === "inventory/user-profile-invalid") {
    return "Your account profile is incomplete.";
  }
  if (code === "permission-denied") {
    return "You do not have permission to perform stocktake.";
  }
  if (code === "unavailable" || code === "network-request-failed") {
    return "Network error. Check your connection and try again.";
  }
  return "Could not save stocktake. Please try again.";
}

function FlatSearchResults({
  schema,
  query,
  searchState,
  onRetry,
  scopeLabel = schema.title,
  itemActions
}) {
  const items = searchState.items ?? [];

  return (
    <section aria-labelledby="category-search-title" aria-busy={searchState.isLoading}>
      <div className="mb-3 flex items-end justify-between gap-3">
        <div>
          <h2
            id="category-search-title"
            className="text-[20px] font-extrabold tracking-[-0.02em] text-greenDeep sm:text-[25px]"
          >
            Search results
          </h2>
          <p className="mt-1 text-[13px] text-muted">
            Matching “{query}” in {scopeLabel}.
          </p>
        </div>
        <Badge tone="mint">{items.length} found</Badge>
      </div>

      {searchState.hasError ? (
        <div
          role="alert"
          className="mb-3 flex flex-col gap-2 rounded-[12px] border border-danger/40 bg-dangerSoft px-4 py-3 text-[13px] text-danger sm:flex-row sm:items-center sm:justify-between"
        >
          <span className="flex items-center gap-2">
            <AlertIcon className="h-4 w-4 shrink-0" />
            Could not search {scopeLabel}.
          </span>
          <Button variant="secondary" size="sm" onClick={onRetry}>
            Retry
          </Button>
        </div>
      ) : null}

      {searchState.isLoading && items.length === 0 ? (
        <p
          role="status"
          className="rounded-[12px] border border-line bg-surface-raised p-4 text-[13px] text-muted"
        >
          Searching {scopeLabel}…
        </p>
      ) : null}

      {!searchState.isLoading && !searchState.hasError && items.length === 0 ? (
        <EmptyState
          icon={SearchIcon}
          title="No matches found"
          description={`No items in ${scopeLabel} match “${query}”.`}
        />
      ) : null}

      {items.length > 0 ? (
        <ul className="grid list-none grid-cols-1 gap-2 p-0 sm:grid-cols-2">
          {items.map((item) => (
            <ItemTile
              key={item.id}
              item={item}
              schema={schema}
              {...(itemActions ? itemActions(item) : {})}
            />
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function CategoryGroupsView({ schema }) {
  const { can } = usePermissions();
  const canReports = can("reports");
  const {
    searchQuery,
    refreshToken,
    requestRefresh,
    finishRefresh,
    hasBlockingOverlay,
    setHasBlockingOverlay,
    openDispense,
    openRestock,
    openEdit,
    openDelete
  } = useWorkspace();

  const [groups, setGroups] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [searchState, setSearchState] = useState(EMPTY_FLAT_SEARCH);
  const [searchRetryToken, setSearchRetryToken] = useState(0);
  const [lastFetchedAt, setLastFetchedAt] = useState(null);
  const [historyTarget, setHistoryTarget] = useState(null);

  const searchSeq = useRef(0);
  const normalizedQuery = normalizeText(searchQuery);
  const isSearching = normalizedQuery.length >= 2;

  const isHistoryOpen = canReports && Boolean(historyTarget);

  useEffect(() => {
    if (!isHistoryOpen) return undefined;
    setHasBlockingOverlay(true);
    return () => setHasBlockingOverlay(false);
  }, [isHistoryOpen, setHasBlockingOverlay]);

  useEffect(() => {
    document.title = `${schema.title} — Farm Manager's Inventory`;
  }, [schema.title]);

  const loadGroups = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const next = await getCategoryGroups(schema.id);
      setGroups(next);
      setLastFetchedAt(Date.now());
    } catch (error) {
      setLoadError(error);
    } finally {
      setIsLoading(false);
      finishRefresh();
    }
  }, [schema.id, finishRefresh]);

  useEffect(() => {
    loadGroups();
  }, [loadGroups, refreshToken]);

  useEffect(() => {
    if (!isSearching) {
      searchSeq.current += 1;
      setSearchState(EMPTY_FLAT_SEARCH);
      return;
    }

    const seq = ++searchSeq.current;
    setSearchState((previous) => ({ ...previous, isLoading: true, hasError: false }));

    searchCategory({ category: schema.id, rawQuery: normalizedQuery })
      .then((items) => {
        if (seq !== searchSeq.current) return;
        setSearchState({ items, isLoading: false, hasError: false });
        setLastFetchedAt(Date.now());
      })
      .catch(() => {
        if (seq !== searchSeq.current) return;
        setSearchState((previous) => ({ ...previous, isLoading: false, hasError: true }));
      })
      .finally(() => {
        if (seq === searchSeq.current) finishRefresh();
      });
  }, [isSearching, normalizedQuery, refreshToken, searchRetryToken, schema.id, finishRefresh]);

  useStaleFocusRefresh({
    lastFetchedAt,
    isBusy: isLoading || searchState.isLoading,
    isBlocked: hasBlockingOverlay,
    onRefresh: requestRefresh
  });

  const applyMutation = useCallback((originalItem, result) => {
    if (!originalItem || !result) return;
    const { action, item: updatedItem } = result;
    const itemId = originalItem.id;
    const wasAvailable = Number(originalItem.quantity) > 0;
    const isAvailable = action !== "delete" && Number(updatedItem?.quantity) > 0;

    setSearchState((previous) => {
      const list = previous.items ?? [];
      const nextItems = action === "delete"
        ? list.filter((entry) => entry.id !== itemId)
        : list.map((entry) =>
            entry.id === updatedItem?.id ? { ...entry, ...updatedItem } : entry
          );
      return { ...previous, items: nextItems };
    });

    setGroups((previous) => {
      if (!previous) return previous;
      const groupKey = originalItem.groupKey;
      if (!groupKey) return previous;
      return previous
        .map((group) => {
          if (group.groupKey !== groupKey) return group;
          if (action === "delete") {
            const totalCount = Math.max(0, group.totalCount - 1);
            if (totalCount === 0) return null;
            return {
              ...group,
              totalCount,
              availableCount: Math.max(0, group.availableCount - (wasAvailable ? 1 : 0)),
              outOfStockCount: Math.max(0, group.outOfStockCount - (wasAvailable ? 0 : 1))
            };
          }
          if (wasAvailable === isAvailable) return group;
          const delta = isAvailable ? 1 : -1;
          return {
            ...group,
            availableCount: Math.max(0, group.availableCount + delta),
            outOfStockCount: Math.max(0, group.outOfStockCount - delta)
          };
        })
        .filter(Boolean);
    });
  }, []);

  const buildItemActions = useCallback(
    (item) => ({
      onDispense: (target) =>
        openDispense({
          item: target,
          schema,
          onSuccess: (result) => applyMutation(target, result)
        }),
      onRestock: (target) =>
        openRestock({
          item: target,
          schema,
          onSuccess: (result) => applyMutation(target, result)
        }),
      onEdit: (target) =>
        openEdit({
          item: target,
          schema,
          onSuccess: (result) => applyMutation(target, result)
        }),
      onDelete: (target) =>
        openDelete({
          item: target,
          schema,
          onSuccess: (result) => applyMutation(target, result)
        }),
      ...(canReports
        ? {
            onHistory: (target) => setHistoryTarget({ item: target, schema })
          }
        : {})
    }),
    [
      applyMutation,
      openDispense,
      openRestock,
      openEdit,
      openDelete,
      schema,
      canReports
    ]
  );

  return (
    <div className="flex flex-col gap-4">
      <Breadcrumb items={[{ label: "Home", to: "/" }, { label: schema.title }]} />

      {isSearching ? (
        <FlatSearchResults
          schema={schema}
          query={searchQuery.trim()}
          searchState={searchState}
          onRetry={() => setSearchRetryToken((token) => token + 1)}
          itemActions={buildItemActions}
        />
      ) : (
        <>
          <header>
            <h1 className="text-[22px] font-extrabold tracking-[-0.03em] text-greenDeep sm:text-[29px]">
              {schema.title}
            </h1>
            <p className="mt-1 text-[13px] text-muted">
              Choose a group to review its items.
            </p>
          </header>

          {loadError ? (
            <div
              role="alert"
              className="flex flex-col gap-2 rounded-[12px] border border-danger/40 bg-dangerSoft px-4 py-3 text-[13px] text-danger sm:flex-row sm:items-center sm:justify-between"
            >
              <span className="flex items-center gap-2">
                <AlertIcon className="h-4 w-4 shrink-0" />
                Could not load groups for {schema.title}.
              </span>
              <Button variant="secondary" size="sm" onClick={loadGroups}>
                Retry
              </Button>
            </div>
          ) : null}

          {isLoading && !groups ? (
            <ul
              aria-label="Loading groups"
              aria-busy="true"
              className="grid list-none grid-cols-1 gap-2 p-0 sm:grid-cols-2"
            >
              {Array.from({ length: 4 }, (_, index) => (
                <li
                  key={index}
                  aria-hidden="true"
                  className="min-h-[76px] animate-pulse rounded-[12px] border border-line bg-surface-raised p-4 motion-reduce:animate-none"
                />
              ))}
            </ul>
          ) : groups && groups.length > 0 ? (
            <ul className="grid list-none grid-cols-1 gap-2 p-0 sm:grid-cols-2">
              {groups.map((group) => (
                <GroupTile key={group.groupKey} categoryId={schema.id} group={group} />
              ))}
            </ul>
          ) : !loadError ? (
            <EmptyState
              icon={ListIcon}
              title="No groups yet"
              description={`${schema.title} has no recorded items.`}
            />
          ) : null}
        </>
      )}

      <ItemHistoryDrawer
        isOpen={isHistoryOpen}
        onClose={() => setHistoryTarget(null)}
        item={historyTarget?.item ?? null}
        schema={historyTarget?.schema ?? null}
      />
    </div>
  );
}

function GroupItemsView({ schema, groupValue, routeKey }) {
  const { can } = usePermissions();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const canReports = can("reports");
  const canAdjust = can("adjust");
  const {
    searchQuery,
    refreshToken,
    requestRefresh,
    finishRefresh,
    hasBlockingOverlay,
    setHasBlockingOverlay,
    openDispense,
    openRestock,
    openEdit,
    openDelete
  } = useWorkspace();

  const [isLoading, setIsLoading] = useState(true);
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);
  const [items, setItems] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [hasMore, setHasMore] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [listError, setListError] = useState(null);

  const [outOfStockCount, setOutOfStockCount] = useState(0);
  const [outOfStockExpanded, setOutOfStockExpanded] = useState(false);
  const [outOfStockItems, setOutOfStockItems] = useState([]);
  const [outOfStockCursor, setOutOfStockCursor] = useState(null);
  const [outOfStockHasMore, setOutOfStockHasMore] = useState(false);
  const [isOutOfStockLoading, setIsOutOfStockLoading] = useState(false);
  const [hasLoadedOutOfStockOnce, setHasLoadedOutOfStockOnce] = useState(false);
  const [outOfStockError, setOutOfStockError] = useState(null);

  const [searchState, setSearchState] = useState(EMPTY_FLAT_SEARCH);
  const [searchRetryToken, setSearchRetryToken] = useState(0);
  const [lastFetchedAt, setLastFetchedAt] = useState(null);
  const [historyTarget, setHistoryTarget] = useState(null);

  const [stocktakeDrafts, setStocktakeDrafts] = useState({});
  const [sessionReason, setSessionReason] = useState("");
  const [sessionReasonError, setSessionReasonError] = useState("");
  const [stocktakeSummaryError, setStocktakeSummaryError] = useState("");
  const [rowValidationErrors, setRowValidationErrors] = useState({});
  const [conflictRowsState, setConflictRowsState] = useState(null);
  const [isSavingStocktake, setIsSavingStocktake] = useState(false);

  const searchSeq = useRef(0);
  const isMountedRef = useRef(true);
  const hasPartialCommitRef = useRef(false);
  const normalizedQuery = normalizeText(searchQuery);
  const isSearching = normalizedQuery.length >= 2;

  const isHistoryOpen = canReports && Boolean(historyTarget);
  const isStocktakeMode = canAdjust && searchParams.get("mode") === "stocktake";
  const isOverlayBlocked = isHistoryOpen || isStocktakeMode;

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!isOverlayBlocked) return undefined;
    setHasBlockingOverlay(true);
    return () => setHasBlockingOverlay(false);
  }, [isOverlayBlocked, setHasBlockingOverlay]);

  const exitStocktakeUrl = useCallback(() => {
    setSearchParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        next.delete("mode");
        return next;
      },
      { replace: true }
    );
  }, [setSearchParams]);

  const memory = useRouteScrollMemory(routeKey, {
    ready:
      hasLoadedOnce &&
      !isLoading &&
      (!outOfStockExpanded || (hasLoadedOutOfStockOnce && !isOutOfStockLoading))
  });
  const { cachedLoadedCount, rememberLoadedCount, rememberOutOfStockExpanded } = memory;

  const initialPageSize = Math.max(
    DEFAULT_PAGE_SIZE,
    Math.min(cachedLoadedCount || DEFAULT_PAGE_SIZE, 250)
  );
  const loadedAvailableCountRef = useRef(0);
  const loadedOutOfStockCountRef = useRef(0);

  useEffect(() => {
    document.title = `${groupValue} · ${schema.title} — Farm Manager's Inventory`;
  }, [groupValue, schema.title]);

  useEffect(() => {
    setOutOfStockExpanded(memory.cachedOutOfStockExpanded === true);
  }, [memory.cachedOutOfStockExpanded]);

  const loadAvailable = useCallback(async () => {
    setIsLoading(true);
    setListError(null);
    const pageSize = Math.max(
      initialPageSize,
      Math.min(loadedAvailableCountRef.current || DEFAULT_PAGE_SIZE, 250)
    );
    try {
      const page = await getGroupItems({
        category: schema.id,
        groupValue,
        stockFilter: "available",
        pageSize
      });
      setItems(page.items);
      setCursor(page.nextCursor);
      setHasMore(page.hasMore);
      setLastFetchedAt(Date.now());
    } catch (error) {
      setListError(error);
    } finally {
      setIsLoading(false);
      setHasLoadedOnce(true);
      finishRefresh();
    }
  }, [schema.id, groupValue, initialPageSize, finishRefresh]);

  useEffect(() => {
    loadedAvailableCountRef.current = Math.min(items.length, 250);
  }, [items.length]);

  const isStocktakeModeRef = useRef(isStocktakeMode);
  isStocktakeModeRef.current = isStocktakeMode;
  const hasInitializedAvailableRef = useRef(false);
  const hasInitializedOutOfStockCountRef = useRef(false);
  const prevOutOfStockRefreshRef = useRef(refreshToken);

  useEffect(() => {
    if (!hasInitializedAvailableRef.current) {
      hasInitializedAvailableRef.current = true;
      loadAvailable();
      return;
    }
    if (isStocktakeModeRef.current) return;
    loadAvailable();
  }, [loadAvailable, refreshToken]);

  useEffect(() => {
    if (!isLoading) rememberLoadedCount(items.length);
  }, [items.length, isLoading, rememberLoadedCount]);

  const loadMore = useCallback(async () => {
    if (!cursor || !hasMore || isLoadingMore) return;
    setIsLoadingMore(true);
    setListError(null);
    try {
      const page = await getGroupItems({
        category: schema.id,
        groupValue,
        stockFilter: "available",
        pageSize: DEFAULT_PAGE_SIZE,
        cursor
      });
      setItems((previous) => {
        const seen = new Set(previous.map((entry) => entry.id));
        return [...previous, ...page.items.filter((entry) => !seen.has(entry.id))];
      });
      setCursor(page.nextCursor);
      setHasMore(page.hasMore);
      setLastFetchedAt(Date.now());
    } catch (error) {
      setListError(error);
    } finally {
      setIsLoadingMore(false);
    }
  }, [cursor, hasMore, isLoadingMore, schema.id, groupValue]);

  const loadOutOfStockCount = useCallback(async () => {
    try {
      const count = await getGroupOutOfStockCount({ category: schema.id, groupValue });
      setOutOfStockCount(count);
    } catch {
      /* The count toggle is auxiliary; browsing available stock remains usable. */
    }
  }, [schema.id, groupValue]);

  useEffect(() => {
    if (!hasInitializedOutOfStockCountRef.current) {
      hasInitializedOutOfStockCountRef.current = true;
      loadOutOfStockCount();
      return;
    }
    if (isStocktakeModeRef.current) return;
    loadOutOfStockCount();
  }, [loadOutOfStockCount, refreshToken]);

  const loadOutOfStock = useCallback(
    async ({ append = false, cursor: nextCursor = null } = {}) => {
      setIsOutOfStockLoading(true);
      setOutOfStockError(null);
      try {
        const pageSize = append
          ? DEFAULT_PAGE_SIZE
          : Math.max(
              DEFAULT_PAGE_SIZE,
              Math.min(loadedOutOfStockCountRef.current || DEFAULT_PAGE_SIZE, 250)
            );
        const page = await getGroupItems({
          category: schema.id,
          groupValue,
          stockFilter: "outOfStock",
          pageSize,
          cursor: nextCursor
        });
        setOutOfStockItems((previous) => {
          if (!append) return page.items;
          const seen = new Set(previous.map((entry) => entry.id));
          return [...previous, ...page.items.filter((entry) => !seen.has(entry.id))];
        });
        setOutOfStockCursor(page.nextCursor);
        setOutOfStockHasMore(page.hasMore);
        setLastFetchedAt(Date.now());
      } catch (error) {
        setOutOfStockError(error);
      } finally {
        setIsOutOfStockLoading(false);
        setHasLoadedOutOfStockOnce(true);
      }
    },
    [schema.id, groupValue]
  );

  useEffect(() => {
    loadedOutOfStockCountRef.current = Math.min(outOfStockItems.length, 250);
  }, [outOfStockItems.length]);

  useEffect(() => {
    if (!outOfStockExpanded) {
      prevOutOfStockRefreshRef.current = refreshToken;
      return;
    }
    const onlyRefreshChanged = prevOutOfStockRefreshRef.current !== refreshToken;
    prevOutOfStockRefreshRef.current = refreshToken;
    if (onlyRefreshChanged && isStocktakeModeRef.current) return;
    loadOutOfStock();
  }, [outOfStockExpanded, refreshToken, loadOutOfStock]);

  const toggleOutOfStock = useCallback(() => {
    setOutOfStockExpanded((value) => {
      const next = !value;
      rememberOutOfStockExpanded(next);
      return next;
    });
  }, [rememberOutOfStockExpanded]);

  useEffect(() => {
    if (!isSearching || isStocktakeMode) {
      searchSeq.current += 1;
      setSearchState(EMPTY_FLAT_SEARCH);
      return;
    }

    const seq = ++searchSeq.current;
    setSearchState((previous) => ({ ...previous, isLoading: true, hasError: false }));

    searchGroup({ category: schema.id, groupValue, rawQuery: normalizedQuery })
      .then((nextItems) => {
        if (seq !== searchSeq.current) return;
        setSearchState({ items: nextItems, isLoading: false, hasError: false });
        setLastFetchedAt(Date.now());
      })
      .catch(() => {
        if (seq !== searchSeq.current) return;
        setSearchState((previous) => ({ ...previous, isLoading: false, hasError: true }));
      })
      .finally(() => {
        if (seq === searchSeq.current) finishRefresh();
      });
  }, [
    isSearching,
    isStocktakeMode,
    normalizedQuery,
    refreshToken,
    searchRetryToken,
    schema.id,
    groupValue,
    finishRefresh
  ]);

  useStaleFocusRefresh({
    lastFetchedAt,
    isBusy:
      isLoading
      || isLoadingMore
      || isOutOfStockLoading
      || searchState.isLoading
      || isSavingStocktake,
    isBlocked: hasBlockingOverlay || isStocktakeMode,
    onRefresh: requestRefresh
  });

  const prevStocktakeModeRef = useRef(false);

  useEffect(() => {
    const wasStocktake = prevStocktakeModeRef.current;
    prevStocktakeModeRef.current = isStocktakeMode;

    if (!isStocktakeMode) {
      setStocktakeDrafts({});
      setSessionReason("");
      setSessionReasonError("");
      setStocktakeSummaryError("");
      setRowValidationErrors({});
      setConflictRowsState(null);
      setIsSavingStocktake(false);
      if (wasStocktake && hasPartialCommitRef.current) {
        hasPartialCommitRef.current = false;
        loadAvailable();
        loadOutOfStockCount();
        if (outOfStockExpanded) loadOutOfStock();
      }
      return;
    }

    if (!wasStocktake) {
      hasPartialCommitRef.current = false;
      setSessionReason("");
      setSessionReasonError("");
      setStocktakeSummaryError("");
      setRowValidationErrors({});
      setConflictRowsState(null);
    }
  }, [
    isStocktakeMode,
    loadAvailable,
    loadOutOfStockCount,
    loadOutOfStock,
    outOfStockExpanded
  ]);

  useEffect(() => {
    if (!isStocktakeMode || conflictRowsState) return;
    const loaded = outOfStockExpanded ? [...items, ...outOfStockItems] : items;
    if (loaded.length === 0) return;

    setStocktakeDrafts((previous) => {
      let changed = false;
      const next = { ...previous };
      for (const entry of loaded) {
        if (!(entry.id in next)) {
          next[entry.id] = {
            actualInput: String(entry.quantity ?? ""),
            reasonOverride: ""
          };
          changed = true;
        }
      }
      return changed ? next : previous;
    });
  }, [isStocktakeMode, conflictRowsState, items, outOfStockItems, outOfStockExpanded]);

  const activeStocktakeItems = useMemo(() => {
    if (conflictRowsState) {
      return conflictRowsState.filter((entry) => !entry.isDeleted).map((entry) => entry.item);
    }
    if (!outOfStockExpanded) return items;
    const seen = new Set();
    const combined = [];
    for (const entry of [...items, ...outOfStockItems]) {
      if (!seen.has(entry.id)) {
        seen.add(entry.id);
        combined.push(entry);
      }
    }
    return combined;
  }, [conflictRowsState, items, outOfStockItems, outOfStockExpanded]);

  const changedCount = useMemo(() => {
    if (!isStocktakeMode) return 0;
    let count = 0;
    for (const entry of activeStocktakeItems) {
      const draft = stocktakeDrafts[entry.id] ?? {
        actualInput: String(entry.quantity ?? ""),
        reasonOverride: ""
      };
      const parsed = parseStrictQuantityInput(draft.actualInput);
      const valid =
        Number.isFinite(parsed)
        && isWithinInventoryBounds(parsed)
        && isValidUnitStep(parsed, entry.unit);
      if (!valid || toScaledUnits(parsed) !== toScaledUnits(entry.quantity)) {
        count += 1;
      }
    }
    return count;
  }, [isStocktakeMode, activeStocktakeItems, stocktakeDrafts]);

  const handleActualChange = useCallback((itemId, value) => {
    setStocktakeDrafts((previous) => ({
      ...previous,
      [itemId]: {
        reasonOverride: previous[itemId]?.reasonOverride ?? "",
        actualInput: value
      }
    }));
    setStocktakeSummaryError("");
    setRowValidationErrors((previous) => {
      if (!previous[itemId]) return previous;
      const { quantityError, error, ...rest } = previous[itemId];
      if (!quantityError && !error) return previous;
      const next = { ...previous };
      if (Object.keys(rest).length === 0) {
        delete next[itemId];
      } else {
        next[itemId] = rest;
      }
      return next;
    });
  }, []);

  const handleReasonChange = useCallback((itemId, value) => {
    setStocktakeDrafts((previous) => ({
      ...previous,
      [itemId]: {
        actualInput: previous[itemId]?.actualInput ?? "",
        reasonOverride: value
      }
    }));
    setStocktakeSummaryError("");
    setRowValidationErrors((previous) => {
      if (!previous[itemId]?.reasonError) return previous;
      const { reasonError, ...rest } = previous[itemId];
      const next = { ...previous };
      if (Object.keys(rest).length === 0) {
        delete next[itemId];
      } else {
        next[itemId] = rest;
      }
      return next;
    });
  }, []);

  const handleSessionReasonChange = useCallback((value) => {
    setSessionReason(value);
    setSessionReasonError("");
    setStocktakeSummaryError("");
    setRowValidationErrors((previous) => {
      let changed = false;
      const next = {};
      for (const [itemId, entry] of Object.entries(previous)) {
        if (entry?.reasonError) {
          changed = true;
          const { reasonError, ...rest } = entry;
          if (Object.keys(rest).length > 0) next[itemId] = rest;
        } else {
          next[itemId] = entry;
        }
      }
      return changed ? next : previous;
    });
  }, []);

  const handleSaveStocktake = useCallback(async () => {
    if (isSavingStocktake || !isStocktakeMode) return;
    if (conflictRowsState && activeStocktakeItems.length === 0) return;

    const candidateRows = activeStocktakeItems.map((entry) => {
      const draft = stocktakeDrafts[entry.id] ?? {
        actualInput: String(entry.quantity ?? ""),
        reasonOverride: ""
      };
      return {
        itemId: entry.id,
        expectedLastEventId: entry.lastEventId,
        expectedQuantity: entry.quantity,
        expectedUnit: entry.unit,
        actualQuantity: parseStrictQuantityInput(draft.actualInput),
        reason: draft.reasonOverride
      };
    });

    try {
      validateStocktakeBatchInput({
        category: schema.id,
        rows: candidateRows,
        reason: sessionReason
      });
    } catch (validationError) {
      if (validationError?.code === "inventory/stocktake-no-changes") {
        setSessionReasonError("");
        setRowValidationErrors({});
        setStocktakeSummaryError("No quantity changes to save.");
        showToast({ tone: "info", title: "No quantity changes to save." });
        return;
      }

      if (validationError?.code === "inventory/stocktake-batch-limit-exceeded") {
        setSessionReasonError("");
        setRowValidationErrors({});
        setStocktakeSummaryError(
          `Too many changed items (${validationError.details?.count ?? changedCount}). Save at most ${MAX_STOCKTAKE_BATCH_SIZE} items per batch.`
        );
        return;
      }

      const rowErrors = validationError?.details?.rowErrors ?? [];
      const nextRowErrors = {};
      let missingSessionReason = false;

      for (const rowError of rowErrors) {
        if (!rowError?.itemId) continue;
        const current = nextRowErrors[rowError.itemId] ?? {};
        if (rowError.field === "quantity" || rowError.field === "expectedQuantity") {
          const rawInput = stocktakeDrafts[rowError.itemId]?.actualInput ?? "";
          current.quantityError =
            rawInput.trim() === "" ? "Actual quantity is required." : rowError.message;
        } else if (rowError.field === "reason") {
          current.reasonError = rowError.message;
          if (!cleanDisplayText(sessionReason)) missingSessionReason = true;
        } else {
          current.error = rowError.message;
        }
        nextRowErrors[rowError.itemId] = current;
      }

      setRowValidationErrors(nextRowErrors);
      setSessionReasonError(
        missingSessionReason ? "Session reason is required (1 to 500 characters)." : ""
      );
      setStocktakeSummaryError(
        rowErrors.length > 0
          ? "Please fix the highlighted item errors before saving."
          : "Please review your stocktake entries and try again."
      );
      return;
    }

    setSessionReasonError("");
    setStocktakeSummaryError("");
    setRowValidationErrors({});
    setIsSavingStocktake(true);

    try {
      const result = await submitStocktakeBatch({
        category: schema.id,
        rows: candidateRows,
        reason: sessionReason
      });
      if (!isMountedRef.current) return;

      const succeeded = result?.succeeded ?? [];
      const conflicts = result?.conflicts ?? [];
      const errors = result?.errors ?? [];

      if (succeeded.length > 0) {
        hasPartialCommitRef.current = true;
      }

      if (conflicts.length === 0 && errors.length === 0) {
        hasPartialCommitRef.current = false;
        showToast({
          tone: "success",
          title: `Updated ${succeeded.length} ${succeeded.length === 1 ? "item" : "items"}`
        });
        exitStocktakeUrl();
        loadAvailable();
        loadOutOfStockCount();
        if (outOfStockExpanded) loadOutOfStock();
        return;
      }

      const prevById = new Map(activeStocktakeItems.map((entry) => [entry.id, entry]));
      const nextConflictRows = [];
      const nextRowErrors = {};

      for (const conflict of conflicts) {
        const liveItem = conflict.liveItem ?? prevById.get(conflict.itemId);
        if (!liveItem) continue;
        const draft = stocktakeDrafts[conflict.itemId];
        const parsedDraft = parseStrictQuantityInput(draft?.actualInput ?? "");
        if (
          !Number.isFinite(parsedDraft)
          || !isWithinInventoryBounds(parsedDraft)
          || !isValidUnitStep(parsedDraft, liveItem.unit)
        ) {
          const unitShort = UNIT_LABELS[liveItem.unit]?.short ?? liveItem.unit;
          nextRowErrors[conflict.itemId] = {
            quantityError: `Live unit is ${unitShort} — update this quantity before retrying.`
          };
        }
        nextConflictRows.push({
          item: liveItem,
          isConflict: true,
          isDeleted: false,
          message: "Updated concurrently — review live balance and retry."
        });
      }

      for (const rowError of errors) {
        const isDeleted = rowError.code === "inventory/item-not-found";
        const fallbackItem = prevById.get(rowError.itemId) ?? {
          id: rowError.itemId,
          unit: "",
          quantity: 0,
          minimumQuantity: 0
        };
        nextConflictRows.push({
          item: fallbackItem,
          isConflict: false,
          isDeleted,
          message: isDeleted
            ? "This item was deleted before stocktake saved."
            : rowError.code === "permission-denied"
              ? "You do not have permission to update this item."
              : rowError.message || "Could not update this item."
        });
      }

      const remainingCount = conflicts.length + errors.length;
      setConflictRowsState(nextConflictRows);
      setRowValidationErrors(nextRowErrors);
      setStocktakeSummaryError(
        succeeded.length > 0
          ? `Updated ${succeeded.length} ${succeeded.length === 1 ? "item" : "items"}. ${remainingCount} ${remainingCount === 1 ? "row needs" : "rows need"} review.`
          : `${remainingCount} ${remainingCount === 1 ? "row" : "rows"} could not be saved. Review details below.`
      );
      showToast({
        tone: "warning",
        title: "Stocktake needs review",
        description: `${succeeded.length} updated, ${remainingCount} remaining.`
      });
    } catch (submitError) {
      if (!isMountedRef.current) return;
      const message = formatStocktakeBatchError(submitError);
      setStocktakeSummaryError(message);
      showToast({ tone: "error", title: "Could not save stocktake", description: message });
    } finally {
      if (isMountedRef.current) setIsSavingStocktake(false);
    }
  }, [
    isSavingStocktake,
    isStocktakeMode,
    conflictRowsState,
    activeStocktakeItems,
    stocktakeDrafts,
    schema.id,
    sessionReason,
    changedCount,
    showToast,
    exitStocktakeUrl,
    loadAvailable,
    loadOutOfStockCount,
    loadOutOfStock,
    outOfStockExpanded
  ]);

  const handleCancelStocktake = useCallback(() => {
    if (isSavingStocktake) return;
    exitStocktakeUrl();
  }, [isSavingStocktake, exitStocktakeUrl]);

  const buildStocktakeTileProps = useCallback(
    (item, conflictMeta = null) => {
      const draft = stocktakeDrafts[item.id] ?? {
        actualInput: String(item.quantity ?? ""),
        reasonOverride: ""
      };
      const rowError = rowValidationErrors[item.id] ?? {};
      return {
        actualInput: draft.actualInput,
        reasonOverride: draft.reasonOverride,
        quantityError: rowError.quantityError ?? null,
        reasonError: rowError.reasonError ?? null,
        error: rowError.error ?? null,
        isConflict: Boolean(conflictMeta?.isConflict),
        isDeleted: Boolean(conflictMeta?.isDeleted),
        conflictMessage: conflictMeta?.message ?? null,
        isSaving: isSavingStocktake,
        onActualChange: (value) => handleActualChange(item.id, value),
        onReasonChange: (value) => handleReasonChange(item.id, value)
      };
    },
    [
      stocktakeDrafts,
      rowValidationErrors,
      isSavingStocktake,
      handleActualChange,
      handleReasonChange
    ]
  );

  const applyMutation = useCallback(
    (originalItem, result) => {
      if (!originalItem || !result) return;
      const { action, item: updatedItem } = result;
      const itemId = originalItem.id;
      const wasAvailable = Number(originalItem.quantity) > 0;
      const isAvailable = action !== "delete" && Number(updatedItem?.quantity) > 0;

      setItems((previous) => {
        const exists = previous.some((entry) => entry.id === itemId);
        if (action === "delete" || !isAvailable) {
          return exists ? previous.filter((entry) => entry.id !== itemId) : previous;
        }
        if (exists) {
          return previous.map((entry) =>
            entry.id === itemId ? { ...entry, ...updatedItem } : entry
          );
        }
        if (!wasAvailable && updatedItem) return [...previous, updatedItem];
        return previous;
      });

      setOutOfStockItems((previous) => {
        const exists = previous.some((entry) => entry.id === itemId);
        if (action === "delete" || isAvailable) {
          return exists ? previous.filter((entry) => entry.id !== itemId) : previous;
        }
        if (exists) {
          return previous.map((entry) =>
            entry.id === itemId ? { ...entry, ...updatedItem } : entry
          );
        }
        if (wasAvailable && updatedItem && outOfStockExpanded && hasLoadedOutOfStockOnce) {
          return [...previous, updatedItem];
        }
        return previous;
      });

      if (action === "delete") {
        if (!wasAvailable) setOutOfStockCount((count) => Math.max(0, count - 1));
      } else if (wasAvailable !== isAvailable) {
        setOutOfStockCount((count) =>
          Math.max(0, count + (isAvailable ? -1 : 1))
        );
      }

      setSearchState((previous) => {
        const list = previous.items ?? [];
        const nextItems = action === "delete"
          ? list.filter((entry) => entry.id !== itemId)
          : list.map((entry) =>
              entry.id === itemId ? { ...entry, ...updatedItem } : entry
            );
        return { ...previous, items: nextItems };
      });
    },
    [outOfStockExpanded, hasLoadedOutOfStockOnce]
  );

  const buildItemActions = useCallback(
    (item) => ({
      onDispense: (target) =>
        openDispense({
          item: target,
          schema,
          onSuccess: (result) => applyMutation(target, result)
        }),
      onRestock: (target) =>
        openRestock({
          item: target,
          schema,
          onSuccess: (result) => applyMutation(target, result)
        }),
      onEdit: (target) =>
        openEdit({
          item: target,
          schema,
          onSuccess: (result) => applyMutation(target, result)
        }),
      onDelete: (target) =>
        openDelete({
          item: target,
          schema,
          onSuccess: (result) => applyMutation(target, result)
        }),
      ...(canReports
        ? {
            onHistory: (target) => setHistoryTarget({ item: target, schema })
          }
        : {})
    }),
    [
      applyMutation,
      openDispense,
      openRestock,
      openEdit,
      openDelete,
      schema,
      canReports
    ]
  );

  return (
    <div className="flex flex-col gap-4">
      <Breadcrumb
        items={[
          { label: "Home", to: "/" },
          { label: schema.title, to: `/category/${schema.id}` },
          { label: groupValue }
        ]}
      />

      {isSearching && !isStocktakeMode ? (
        <FlatSearchResults
          schema={schema}
          query={searchQuery.trim()}
          searchState={searchState}
          onRetry={() => setSearchRetryToken((token) => token + 1)}
          scopeLabel={groupValue}
          itemActions={buildItemActions}
        />
      ) : (
        <>
          <header className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h1 className="text-[22px] font-extrabold tracking-[-0.03em] text-greenDeep sm:text-[29px]">
                {groupValue}
              </h1>
              <p className="mt-1 text-[13px] text-muted">{schema.title} group</p>
            </div>
            <Badge tone="neutral">{formatCount(items.length)} items</Badge>
          </header>

          {isStocktakeMode ? (
            <StocktakeBar
              changedCount={changedCount}
              maxBatchSize={MAX_STOCKTAKE_BATCH_SIZE}
              sessionReason={sessionReason}
              onSessionReasonChange={handleSessionReasonChange}
              sessionReasonError={sessionReasonError}
              summaryError={stocktakeSummaryError}
              isConflictMode={Boolean(conflictRowsState)}
              conflictCount={
                conflictRowsState ? conflictRowsState.filter((entry) => entry.isConflict).length : 0
              }
              errorCount={
                conflictRowsState ? conflictRowsState.filter((entry) => !entry.isConflict).length : 0
              }
              isSaving={isSavingStocktake}
              canSubmit={!conflictRowsState || activeStocktakeItems.length > 0}
              onSave={handleSaveStocktake}
              onCancel={handleCancelStocktake}
            />
          ) : null}

          {listError ? (
            <div
              role="alert"
              className="flex flex-col gap-2 rounded-[12px] border border-danger/40 bg-dangerSoft px-4 py-3 text-[13px] text-danger sm:flex-row sm:items-center sm:justify-between"
            >
              <span className="flex items-center gap-2">
                <AlertIcon className="h-4 w-4 shrink-0" />
                Could not load items in this group.
              </span>
              <Button variant="secondary" size="sm" onClick={loadAvailable}>
                Retry
              </Button>
            </div>
          ) : null}

          {isStocktakeMode && conflictRowsState ? (
            <ul className="grid list-none grid-cols-1 gap-2 p-0 sm:grid-cols-2">
              {conflictRowsState.map((entry) => (
                <ItemTile
                  key={entry.item.id}
                  item={entry.item}
                  schema={schema}
                  stocktake={buildStocktakeTileProps(entry.item, entry)}
                />
              ))}
            </ul>
          ) : (
            <>
              {isLoading && items.length === 0 ? (
                <ul
                  aria-label="Loading items"
                  aria-busy="true"
                  className="grid list-none grid-cols-1 gap-2 p-0 sm:grid-cols-2"
                >
                  {Array.from({ length: 4 }, (_, index) => (
                    <li
                      key={index}
                      aria-hidden="true"
                      className="min-h-[88px] animate-pulse rounded-[12px] border border-line bg-surface-raised p-3 motion-reduce:animate-none"
                    />
                  ))}
                </ul>
              ) : items.length > 0 ? (
                <ul className="grid list-none grid-cols-1 gap-2 p-0 sm:grid-cols-2">
                  {items.map((item) => (
                    <ItemTile
                      key={item.id}
                      item={item}
                      schema={schema}
                      {...(isStocktakeMode
                        ? { stocktake: buildStocktakeTileProps(item) }
                        : buildItemActions(item))}
                    />
                  ))}
                </ul>
              ) : !listError ? (
                <EmptyState
                  icon={ListIcon}
                  title="No available items"
                  description="This group has no items in stock right now."
                />
              ) : null}

              {hasMore ? (
                <div>
                  <Button
                    variant="secondary"
                    onClick={loadMore}
                    isLoading={isLoadingMore}
                    disabled={isSavingStocktake}
                  >
                    Load More
                  </Button>
                </div>
              ) : null}

              {outOfStockCount > 0 ? (
                <div>
                  <Button
                    variant="secondary"
                    onClick={toggleOutOfStock}
                    disabled={isSavingStocktake}
                    aria-expanded={outOfStockExpanded}
                    aria-controls="group-out-of-stock"
                  >
                    {outOfStockExpanded
                      ? `Hide out-of-stock (${formatCount(outOfStockCount)})`
                      : `Show out-of-stock (${formatCount(outOfStockCount)})`}
                  </Button>
                </div>
              ) : null}

              {outOfStockExpanded && outOfStockCount > 0 ? (
                <section
                  id="group-out-of-stock"
                  aria-labelledby="group-out-of-stock-title"
                  aria-busy={isOutOfStockLoading}
                  className="flex flex-col gap-2"
                >
                  <h2
                    id="group-out-of-stock-title"
                    className="text-[15px] font-extrabold text-greenDeep"
                  >
                    Out of stock ({formatCount(outOfStockCount)})
                  </h2>

                  {outOfStockError ? (
                    <div
                      role="alert"
                      className="flex flex-col gap-2 rounded-[12px] border border-danger/40 bg-dangerSoft px-4 py-3 text-[13px] text-danger sm:flex-row sm:items-center sm:justify-between"
                    >
                      <span className="flex items-center gap-2">
                        <AlertIcon className="h-4 w-4 shrink-0" />
                        Could not load out-of-stock items.
                      </span>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => loadOutOfStock()}
                      >
                        Retry
                      </Button>
                    </div>
                  ) : null}

                  {isOutOfStockLoading && outOfStockItems.length === 0 ? (
                    <p
                      role="status"
                      className="rounded-[12px] border border-line bg-surface-raised p-4 text-[13px] text-muted"
                    >
                      Loading out-of-stock items…
                    </p>
                  ) : outOfStockItems.length > 0 ? (
                    <ul className="grid list-none grid-cols-1 gap-2 p-0 sm:grid-cols-2">
                      {outOfStockItems.map((item) => (
                        <ItemTile
                          key={item.id}
                          item={item}
                          schema={schema}
                          {...(isStocktakeMode
                            ? { stocktake: buildStocktakeTileProps(item) }
                            : buildItemActions(item))}
                        />
                      ))}
                    </ul>
                  ) : !outOfStockError && !isOutOfStockLoading ? (
                    <EmptyState
                      icon={ListIcon}
                      title="Nothing out of stock"
                      description="All recorded items in this group have stock."
                    />
                  ) : null}

                  {outOfStockHasMore ? (
                    <div>
                      <Button
                        variant="secondary"
                        onClick={() => loadOutOfStock({ append: true, cursor: outOfStockCursor })}
                        isLoading={isOutOfStockLoading}
                        disabled={isSavingStocktake}
                      >
                        Load More
                      </Button>
                    </div>
                  ) : null}
                </section>
              ) : null}
            </>
          )}
        </>
      )}

      <ItemHistoryDrawer
        isOpen={isHistoryOpen}
        onClose={() => setHistoryTarget(null)}
        item={historyTarget?.item ?? null}
        schema={historyTarget?.schema ?? null}
      />
    </div>
  );
}

export default function CategoryPage() {
  const { categoryId } = useParams();
  const location = useLocation();
  const schema = inventoryCategoryConfig[categoryId] ?? null;

  if (!schema) {
    return <Navigate to="/" replace />;
  }

  const groupValue = new URLSearchParams(location.search).get("group");
  const routeKey = `/category/${schema.id}${
    groupValue ? `?group=${encodeURIComponent(groupValue)}` : ""
  }`;

  return groupValue ? (
    <GroupItemsView
      key={routeKey}
      schema={schema}
      groupValue={groupValue}
      routeKey={routeKey}
    />
  ) : (
    <CategoryGroupsView key={routeKey} schema={schema} routeKey={routeKey} />
  );
}
