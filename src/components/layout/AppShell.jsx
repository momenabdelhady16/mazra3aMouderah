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
import PurchaseModal from "../inventory/PurchaseModal";
import DispenseModal from "../inventory/DispenseModal";
import RestockModal from "../inventory/RestockModal";
import EditModal from "../inventory/EditModal";
import DeleteConfirmModal from "../inventory/DeleteConfirmModal";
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
  const [activeModal, setActiveModal] = useState(null);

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

  const openPurchase = useCallback(
    (options = {}) => setActiveModal({ type: "purchase", ...options }),
    []
  );
  const openDispense = useCallback(
    (options = {}) => setActiveModal({ type: "dispense", ...options }),
    []
  );
  const openRestock = useCallback(
    (options = {}) => setActiveModal({ type: "restock", ...options }),
    []
  );
  const openEdit = useCallback(
    (options = {}) => setActiveModal({ type: "edit", ...options }),
    []
  );
  const openDelete = useCallback(
    (options = {}) => setActiveModal({ type: "delete", ...options }),
    []
  );
  const closeModal = useCallback(() => setActiveModal(null), []);

  useEffect(() => {
    setHasBlockingOverlay(Boolean(activeModal));
  }, [activeModal]);

  const completeModal = useCallback(
    (result) => {
      activeModal?.onSuccess?.(result);
      requestRefresh();
    },
    [activeModal, requestRefresh]
  );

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
      setHasBlockingOverlay,
      openPurchase,
      openDispense,
      openRestock,
      openEdit,
      openDelete
    }),
    [
      searchQuery,
      refreshToken,
      requestRefresh,
      finishRefresh,
      hasBlockingOverlay,
      openPurchase,
      openDispense,
      openRestock,
      openEdit,
      openDelete
    ]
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
            onOpenPurchase={() => openPurchase()}
            onOpenDispense={() => openDispense()}
          />
          <Outlet />
        </main>

        {activeModal?.type === "purchase" ? (
          <PurchaseModal
            isOpen
            onClose={closeModal}
            onSuccess={completeModal}
            initialCategoryId={categorySchema?.id ?? ""}
            initialGroupValue={groupValue ?? ""}
          />
        ) : null}

        {activeModal?.type === "dispense" ? (
          <DispenseModal
            key={activeModal.item?.id ?? "picker"}
            isOpen
            onClose={closeModal}
            onSuccess={completeModal}
            initialItem={activeModal.item ?? null}
            initialSchema={activeModal.schema ?? null}
            initialCategoryId={categorySchema?.id ?? ""}
          />
        ) : null}

        {activeModal?.type === "restock" && activeModal.item && activeModal.schema ? (
          <RestockModal
            key={activeModal.item.id}
            isOpen
            onClose={closeModal}
            onSuccess={completeModal}
            item={activeModal.item}
            schema={activeModal.schema}
          />
        ) : null}

        {activeModal?.type === "edit" && activeModal.item && activeModal.schema ? (
          <EditModal
            key={activeModal.item.id}
            isOpen
            onClose={closeModal}
            onSuccess={completeModal}
            item={activeModal.item}
            schema={activeModal.schema}
          />
        ) : null}

        {activeModal?.type === "delete" && activeModal.item && activeModal.schema ? (
          <DeleteConfirmModal
            key={activeModal.item.id}
            isOpen
            onClose={closeModal}
            onSuccess={completeModal}
            item={activeModal.item}
            schema={activeModal.schema}
          />
        ) : null}
      </div>
    </WorkspaceContext.Provider>
  );
}
