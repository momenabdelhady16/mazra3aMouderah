import { useCallback, useEffect, useRef, useState } from "react";
import { useWorkspace } from "../components/layout/AppShell";
import CategoryCard from "../components/inventory/CategoryCard";
import ItemTile from "../components/inventory/ItemTile";
import Badge from "../components/ui/Badge";
import Button from "../components/ui/Button";
import EmptyState from "../components/ui/EmptyState";
import { AlertIcon, SearchIcon } from "../components/ui/Icons";
import { useStaleFocusRefresh } from "../hooks/useStaleFocusRefresh";
import { inventoryCategoryIds, inventoryCategorySchemas } from "../models/inventoryModel";
import { normalizeText } from "../models/inventoryValidation";
import { getAllCategoryAvailableCounts, searchAll } from "../services/inventoryQueries";

const EMPTY_SEARCH = {
  results: {},
  failedCategories: [],
  isLoading: false,
  hasError: false
};

export default function HomePage() {
  const {
    searchQuery,
    refreshToken,
    requestRefresh,
    finishRefresh,
    hasBlockingOverlay,
    openDispense,
    openRestock,
    openEdit,
    openDelete
  } = useWorkspace();

  const [counts, setCounts] = useState(null);
  const [countsError, setCountsError] = useState(null);
  const [isLoadingCounts, setIsLoadingCounts] = useState(true);
  const [searchState, setSearchState] = useState(EMPTY_SEARCH);
  const [searchRetryToken, setSearchRetryToken] = useState(0);
  const [lastFetchedAt, setLastFetchedAt] = useState(null);

  const searchSeq = useRef(0);
  const normalizedQuery = normalizeText(searchQuery);
  const isSearching = normalizedQuery.length >= 2;

  useEffect(() => {
    document.title = "Inventory — Farm Manager's Inventory";
  }, []);

  const loadCounts = useCallback(async () => {
    setIsLoadingCounts(true);
    setCountsError(null);
    try {
      const next = await getAllCategoryAvailableCounts();
      setCounts(next);
      setLastFetchedAt(Date.now());
    } catch (error) {
      setCountsError(error);
    } finally {
      setIsLoadingCounts(false);
      finishRefresh();
    }
  }, [finishRefresh]);

  useEffect(() => {
    loadCounts();
  }, [loadCounts, refreshToken]);

  useEffect(() => {
    if (!isSearching) {
      searchSeq.current += 1;
      setSearchState(EMPTY_SEARCH);
      return;
    }

    const seq = ++searchSeq.current;
    setSearchState((previous) => ({ ...previous, isLoading: true, hasError: false }));

    searchAll({ rawQuery: normalizedQuery })
      .then(({ results, failedCategories }) => {
        if (seq !== searchSeq.current) return;
        setSearchState({ results, failedCategories, isLoading: false, hasError: false });
        setLastFetchedAt(Date.now());
      })
      .catch(() => {
        if (seq !== searchSeq.current) return;
        setSearchState({
          results: {},
          failedCategories: inventoryCategoryIds,
          isLoading: false,
          hasError: true
        });
      })
      .finally(() => {
        if (seq === searchSeq.current) finishRefresh();
      });
  }, [isSearching, normalizedQuery, refreshToken, searchRetryToken, finishRefresh]);

  useStaleFocusRefresh({
    lastFetchedAt,
    isBusy: isLoadingCounts || searchState.isLoading,
    isBlocked: hasBlockingOverlay,
    onRefresh: requestRefresh
  });

  const totalResults = inventoryCategoryIds.reduce(
    (total, category) => total + (searchState.results[category]?.length ?? 0),
    0
  );

  const retrySearch = () => setSearchRetryToken((token) => token + 1);

  const applyMutation = useCallback(
    (schemaId, originalItem, result) => {
      if (!schemaId || !originalItem || !result) return;
      const { action, item: updatedItem } = result;

      setCounts((previous) => {
        if (!previous) return previous;
        const wasAvailable = Number(originalItem.quantity) > 0;
        const isAvailable = action !== "delete" && Number(updatedItem?.quantity) > 0;
        if (wasAvailable === isAvailable) return previous;
        const current = previous[schemaId] ?? 0;
        return {
          ...previous,
          [schemaId]: Math.max(0, current + (isAvailable ? 1 : -1))
        };
      });

      setSearchState((previous) => {
        const list = previous.results[schemaId];
        if (!list) return previous;
        const nextList = action === "delete"
          ? list.filter((entry) => entry.id !== originalItem.id)
          : list.map((entry) =>
              entry.id === updatedItem?.id ? { ...entry, ...updatedItem } : entry
            );
        return {
          ...previous,
          results: { ...previous.results, [schemaId]: nextList }
        };
      });
    },
    []
  );

  const buildItemActions = useCallback(
    (schema) => ({
      onDispense: (target) =>
        openDispense({
          item: target,
          schema,
          onSuccess: (result) => applyMutation(schema.id, target, result)
        }),
      onRestock: (target) =>
        openRestock({
          item: target,
          schema,
          onSuccess: (result) => applyMutation(schema.id, target, result)
        }),
      onEdit: (target) =>
        openEdit({
          item: target,
          schema,
          onSuccess: (result) => applyMutation(schema.id, target, result)
        }),
      onDelete: (target) =>
        openDelete({
          item: target,
          schema,
          onSuccess: (result) => applyMutation(schema.id, target, result)
        })
    }),
    [applyMutation, openDispense, openRestock, openEdit, openDelete]
  );

  return (
    <div className="flex flex-col gap-6 sm:gap-8">
      {isSearching ? (
        <section aria-labelledby="search-results-title" aria-busy={searchState.isLoading}>
          <div className="mb-3 flex items-end justify-between gap-3">
            <div>
              <h2
                id="search-results-title"
                className="text-[20px] font-extrabold tracking-[-0.02em] text-greenDeep sm:text-[25px]"
              >
                Search results
              </h2>
              <p className="mt-1 text-[13px] text-muted">
                Matching “{searchQuery.trim()}” across all categories.
              </p>
            </div>
            <Badge tone="mint">{totalResults} found</Badge>
          </div>

          {searchState.failedCategories.length > 0 ? (
            <div
              role="alert"
              className="mb-3 flex flex-col gap-2 rounded-[12px] border border-[#eab308]/60 bg-[#fef9c3] px-4 py-3 text-[13px] text-[#7a5c00] sm:flex-row sm:items-center sm:justify-between"
            >
              <span className="flex items-center gap-2">
                <AlertIcon className="h-4 w-4 shrink-0" />
                Some categories could not be searched:{" "}
                {searchState.failedCategories
                  .map((category) => inventoryCategorySchemas.find((s) => s.id === category)?.title)
                  .filter(Boolean)
                  .join(", ")}
                .
              </span>
              <Button variant="secondary" size="sm" onClick={retrySearch}>
                Retry
              </Button>
            </div>
          ) : null}

          {searchState.isLoading && totalResults === 0 ? (
            <p role="status" className="rounded-[12px] border border-line bg-surface-raised p-4 text-[13px] text-muted">
              Searching inventory…
            </p>
          ) : null}

          {!searchState.isLoading && totalResults === 0 && searchState.failedCategories.length === 0 ? (
            <EmptyState
              icon={SearchIcon}
              title="No matches found"
              description={`No inventory items match “${searchQuery.trim()}”. Try a different term.`}
            />
          ) : null}

          <div className="flex flex-col gap-5">
            {inventoryCategorySchemas.map((schema) => {
              const items = searchState.results[schema.id] ?? [];
              if (items.length === 0) return null;
              return (
                <section key={schema.id} aria-labelledby={`search-${schema.id}`}>
                  <div className="mb-2 flex items-center gap-2">
                    <h3
                      id={`search-${schema.id}`}
                      className="text-[15px] font-extrabold text-greenDeep"
                    >
                      {schema.title}
                    </h3>
                    <Badge size="sm" tone="neutral">
                      {items.length}
                    </Badge>
                  </div>
                  <ul className="grid list-none grid-cols-1 gap-2 p-0 sm:grid-cols-2">
                    {items.map((item) => (
                      <ItemTile
                        key={`${schema.id}:${item.id}`}
                        item={item}
                        schema={schema}
                        {...buildItemActions(schema)}
                      />
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        </section>
      ) : null}

      <section aria-labelledby="category-list-title">
        <div className="mb-3 flex items-end justify-between gap-3">
          <div>
            <h1
              id="category-list-title"
              className="text-[22px] font-extrabold tracking-[-0.03em] text-greenDeep sm:text-[29px]"
            >
              Inventory
            </h1>
            <p className="mt-1 text-[13px] text-muted">
              Choose a category to review its recorded items.
            </p>
          </div>
        </div>

        {countsError ? (
          <div
            role="alert"
            className="mb-3 flex flex-col gap-2 rounded-[12px] border border-danger/40 bg-dangerSoft px-4 py-3 text-[13px] text-danger sm:flex-row sm:items-center sm:justify-between"
          >
            <span className="flex items-center gap-2">
              <AlertIcon className="h-4 w-4 shrink-0" />
              Could not load category counts.
            </span>
            <Button variant="secondary" size="sm" onClick={loadCounts}>
              Retry
            </Button>
          </div>
        ) : null}

        <ul className="grid list-none grid-cols-1 gap-2 p-0 sm:grid-cols-2">
          {inventoryCategorySchemas.map((schema) => (
            <CategoryCard
              key={schema.id}
              schema={schema}
              count={counts?.[schema.id]}
              isLoading={isLoadingCounts && !counts}
            />
          ))}
        </ul>
      </section>
    </div>
  );
}
