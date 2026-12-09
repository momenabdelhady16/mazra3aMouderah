import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState
} from "react";
import { Outlet, useLocation } from "react-router";
import Header from "./Header";
import ActionBar from "./ActionBar";
import { inventoryCategoryConfig } from "../../models/inventoryModel";
import { normalizeText } from "../../models/inventoryValidation";

export const SEARCH_DEBOUNCE_MS = 350;

const WorkspaceContext = createContext(null);

export function useWorkspace() {
  const context = useContext(WorkspaceContext);
  if (!context) {
    throw new Error("useWorkspace must be used within AppShell");
  }
  return context;
}

/**
 * Application frame that owns the global action bar, contextual search, and
 * blocks background refresh while a modal/overlay is open.
 */
export default function AppShell() {
  const location = useLocation();
  const [rawSearch, setRawSearch] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [refreshToken, setRefreshToken] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [hasBlockingOverlay, setHasBlockingOverlay] = useState(false);

  const routeKey = `${location.pathname}${location.search}`;

  useEffect(() => {
    setRawSearch("");
    setSearchQuery("");
  }, [routeKey]);

  useEffect(() => {
    const timer = setTimeout(() => setSearchQuery(rawSearch), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [rawSearch]);

  const requestRefresh = useCallback(() => {
    setIsRefreshing(true);
    setRefreshToken((token) => token + 1);
  }, []);

  const finishRefresh = useCallback(() => setIsRefreshing(false), []);
  const clearSearch = useCallback(() => {
    setRawSearch("");
    setSearchQuery("");
  }, []);

  const groupValue = new URLSearchParams(location.search).get("group");
  const categoryMatch = location.pathname.match(/^\/category\/([^/]+)\/?$/);
  const categorySchema = categoryMatch ? inventoryCategoryConfig[categoryMatch[1]] : null;
  const isInventoryRoute = location.pathname === "/" || Boolean(categorySchema);

  let searchPlaceholder = "Search all inventory…";
  if (categorySchema) {
    searchPlaceholder = groupValue
      ? `Search ${groupValue}…`
      : `Search ${categorySchema.title}…`;
  }

  const normalizedLength = normalizeText(rawSearch).length;
  const searchHint =
    normalizedLength === 1 ? "Type at least 2 characters to search." : "";

  const contextValue = useMemo(
    () => ({
      searchQuery,
      refreshToken,
      requestRefresh,
      finishRefresh,
      hasBlockingOverlay,
      setHasBlockingOverlay
    }),
    [searchQuery, refreshToken, requestRefresh, finishRefresh, hasBlockingOverlay]
  );

  return (
    <WorkspaceContext.Provider value={contextValue}>
      <div className="min-h-screen bg-page text-ink">
        <Header />
        <main className="mx-auto flex w-full max-w-[1540px] flex-col gap-4 px-3 pb-16 pt-3 sm:gap-6 sm:px-6 sm:pt-5">
          <ActionBar
            rawSearch={rawSearch}
            onSearchChange={setRawSearch}
            onClearSearch={clearSearch}
            onRefresh={requestRefresh}
            isRefreshing={isRefreshing}
            searchPlaceholder={searchPlaceholder}
            searchHint={searchHint}
            isSearchAvailable={isInventoryRoute}
          />
          <Outlet />
        </main>
      </div>
    </WorkspaceContext.Provider>
  );
}
