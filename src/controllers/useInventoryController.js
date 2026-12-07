import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  addInventoryItem as addInventoryItemToModel,
  createInventoryItem,
  deleteInventoryItem as deleteInventoryItemFromModel,
  filterCategories,
  formatCategoryCount,
  getCategoryCounts,
  getItemsByCategory
} from "../models/inventoryModel";
import {
  addInventoryItem as addInventoryItemToFirestore,
  listInventoryItems,
  listInventoryTypes,
  removeInventoryItem
} from "../services/inventoryService";

function getCategoryIdFromHash() {
  const match = window.location.hash.match(/^#category\/(.+)$/);
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return null;
  }
}

export function useInventoryController(user) {
  const loadSequence = useRef(0);
  const [isAddItemOpen, setIsAddItemOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCategoryId, setSelectedCategoryId] = useState(getCategoryIdFromHash);
  const [categories, setCategories] = useState([]);
  const [items, setItems] = useState([]);
  const [isLoadingCategories, setIsLoadingCategories] = useState(true);
  const [isLoadingItems, setIsLoadingItems] = useState(true);
  const [itemsError, setItemsError] = useState("");
  const [categoriesError, setCategoriesError] = useState("");

  const refreshInventory = useCallback(async () => {
    if (!user) return;
    const requestId = ++loadSequence.current;
    setIsLoadingCategories(true);
    setIsLoadingItems(true);
    setItemsError("");
    setCategoriesError("");
    setCategories([]);
    setItems([]);

    const [typesResult, itemsResult] = await Promise.allSettled([
      listInventoryTypes(),
      listInventoryItems(user.uid)
    ]);
    if (requestId !== loadSequence.current) return;

    if (typesResult.status === "fulfilled") {
      setCategories(typesResult.value);
    } else {
      setCategories([]);
      const error = typesResult.reason;
      console.error("Failed to load inventory type documents from Firestore", error);
      setCategoriesError(error?.code || "inventory/types-load-failed");
    }

    if (itemsResult.status === "fulfilled") {
      setItems(itemsResult.value);
    } else {
      setItems([]);
      const error = itemsResult.reason;
      console.error("Failed to load inventory items from Firestore", error);
      setItemsError(error?.code || "inventory/items-load-failed");
    }
    setIsLoadingCategories(false);
    setIsLoadingItems(false);

  }, [user?.uid]);

  useEffect(() => {
    let isCurrent = true;
    refreshInventory().finally(() => {
      if (!isCurrent) return;
      setIsLoadingCategories(false);
      setIsLoadingItems(false);
    });
    return () => {
      isCurrent = false;
      loadSequence.current += 1;
    };
  }, [refreshInventory]);

  /*
   * A retry always rereads both Firestore sources. Empty results are kept empty;
   * errors are surfaced to the dashboard instead of being replaced by samples.
   */
  const onRetryLoad = useCallback(() => {
    refreshInventory();
  }, [refreshInventory]);

  /*
   * Route state is intentionally separate from Firestore document state.
   */
  useEffect(() => {
    const syncCategoryRoute = () => {
      setSelectedCategoryId(getCategoryIdFromHash());
      setSearchTerm("");
    };
    window.addEventListener("hashchange", syncCategoryRoute);
    return () => window.removeEventListener("hashchange", syncCategoryRoute);
  }, []);

  useEffect(() => {
    if (isLoadingCategories || !selectedCategoryId) return;
    if (!categories.some(category => category.id === selectedCategoryId)) {
      window.location.hash = "categories";
    }
  }, [categories, isLoadingCategories, selectedCategoryId]);

  const visibleCategories = useMemo(
    () => filterCategories(getCategoryCounts(items, categories), searchTerm),
    [categories, items, searchTerm]
  );
  const selectedCategory = useMemo(
    () => categories.find(category => category.id === selectedCategoryId) ?? null,
    [categories, selectedCategoryId]
  );
  const selectedCategoryItems = useMemo(
    () => getItemsByCategory(items, selectedCategoryId),
    [items, selectedCategoryId]
  );

  const onSaveItem = useCallback(async item => {
    setItemsError("");
    const normalizedItem = createInventoryItem(item, categories);
    const id = await addInventoryItemToFirestore(user.uid, normalizedItem);
    setItems(currentItems => addInventoryItemToModel(currentItems, { ...normalizedItem, id }, categories));
    setIsAddItemOpen(false);
  }, [categories, user?.uid]);

  const onDeleteItem = useCallback(async itemId => {
    await removeInventoryItem(user.uid, selectedCategoryId, itemId);
    setItems(currentItems => deleteInventoryItemFromModel(currentItems, itemId));
  }, [selectedCategoryId, user?.uid]);

  const onViewAllClick = useCallback(() => {
    setSelectedCategoryId(null);
    setSearchTerm("");
    if (window.location.hash !== "#categories") window.location.hash = "categories";
  }, []);

  const onAddClick = useCallback(() => setIsAddItemOpen(true), []);
  const onCloseAddItem = useCallback(() => setIsAddItemOpen(false), []);

  return {
    isAddItemOpen,
    searchTerm,
    categories,
    items,
    selectedCategory,
    selectedCategoryItems,
    isLoadingCategories,
    isLoadingItems,
    itemsError,
    categoriesError,
    visibleCategories,
    categoryCountLabel: formatCategoryCount(visibleCategories.length),
    onAddClick,
    onCloseAddItem,
    onSaveItem,
    onDeleteItem,
    onSearchChange: setSearchTerm,
    onViewAllClick,
    onRetryLoad
  };
}
