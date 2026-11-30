import { useCallback, useEffect, useMemo, useState } from "react";
import { filterInventoryItems, filterCategories, formatCategoryCount, getCategoryCounts } from "../models/inventoryModel";
import { addInventoryItem, listInventoryItems } from "../firebase/inventoryRepository";
export function useInventoryController(user) {
  const [isAddItemOpen, setIsAddItemOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [items, setItems] = useState([]);
  const [isLoadingItems, setIsLoadingItems] = useState(true);
  const [itemsError, setItemsError] = useState("");
  const refreshItems = useCallback(async () => {
    const nextItems = await listInventoryItems(user.uid);
    setItems(nextItems);
  }, [user.uid]);
  useEffect(() => {
    let isCurrent = true;
    setIsLoadingItems(true);
    setItemsError("");
    listInventoryItems(user.uid).then(nextItems => {
      if (isCurrent) setItems(nextItems);
    }).catch(() => {
      if (isCurrent) setItemsError("inventory/load-failed");
    }).finally(() => {
      if (isCurrent) setIsLoadingItems(false);
    });
    return () => {
      isCurrent = false;
    };
  }, [user.uid]);
  const visibleCategories = useMemo(() => filterCategories(getCategoryCounts(items), searchTerm), [items, searchTerm]);
  const visibleItems = useMemo(() => filterInventoryItems(items, searchTerm), [items, searchTerm]);
  const onSaveItem = async item => {
    setItemsError("");
    await addInventoryItem(user.uid, item);
    setIsAddItemOpen(false);
    try {
      await refreshItems();
    } catch {
      setItemsError("inventory/refresh-failed");
    }
  };
  return {
    isAddItemOpen,
    searchTerm,
    items: visibleItems,
    allItems: items,
    isLoadingItems,
    itemsError,
    visibleCategories,
    categoryCountLabel: formatCategoryCount(visibleCategories.length),
    onAddClick: () => setIsAddItemOpen(true),
    onCloseAddItem: () => setIsAddItemOpen(false),
    onSaveItem,
    onSearchChange: setSearchTerm,
    onViewAllClick: () => setSearchTerm("")
  };
}
