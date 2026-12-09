import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { inventoryCategorySchemas } from "../models/inventoryModel";
import { createItem, deleteItem } from "../services/inventoryCommands";
import { getAllCategoryAvailableCounts } from "../services/inventoryQueries";

function getCategoryIdFromHash() {
  const match = window.location.hash.match(/^#category\/(.+)$/);
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return null;
  }
}

function buildCategories(counts) {
  return inventoryCategorySchemas.map(schema => ({
    ...schema,
    availableCount: counts?.[schema.id] ?? 0
  }));
}

function filterCategories(categories, searchTerm) {
  const term = searchTerm.trim().toLowerCase();
  if (!term) return categories;
  return categories.filter(category =>
    `${category.title} ${category.id}`.toLowerCase().includes(term)
  );
}

function getItemsByCategory(items, categoryId) {
  return categoryId ? items.filter(item => item.categoryId === categoryId) : items;
}

function removeItem(items, itemId) {
  return items.filter(item => item.id !== itemId);
}

function formatCategoryCount(count) {
  return `${count} ${count === 1 ? "category" : "categories"}`;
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

    try {
      const counts = await getAllCategoryAvailableCounts();
      if (requestId !== loadSequence.current) return;
      setCategories(buildCategories(counts));
    } catch (error) {
      if (requestId !== loadSequence.current) return;
      setCategories([]);
      console.error("Failed to load inventory categories from Firestore", error);
      setCategoriesError(error?.code || "inventory/categories-load-failed");
    } finally {
      if (requestId === loadSequence.current) {
        setIsLoadingCategories(false);
        setIsLoadingItems(false);
      }
    }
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

  const onRetryLoad = useCallback(() => {
    refreshInventory();
  }, [refreshInventory]);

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
    () => filterCategories(categories, searchTerm),
    [categories, searchTerm]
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
    await createItem(item);
    setIsAddItemOpen(false);
    await refreshInventory();
  }, [refreshInventory]);

  const onDeleteItem = useCallback(async itemId => {
    const target = items.find(item => item.id === itemId);
    await deleteItem({
      category: target?.categoryId ?? selectedCategoryId,
      itemId,
      reason: "Removed from inventory",
      expectedLastEventId: target?.lastEventId ?? null
    });
    setItems(currentItems => removeItem(currentItems, itemId));
  }, [items, selectedCategoryId]);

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
