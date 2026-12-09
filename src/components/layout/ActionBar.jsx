import { useLocation, useNavigate } from "react-router";
import { usePermissions } from "../../contexts/PermissionsContext";
import { inventoryCategoryConfig } from "../../models/inventoryModel";
import Button from "../ui/Button";
import Input from "../ui/Input";
import {
  CloseIcon,
  DispenseIcon,
  ListIcon,
  PlusIcon,
  PrintIcon,
  RefreshIcon,
  SearchIcon
} from "../ui/Icons";

export default function ActionBar({
  rawSearch = "",
  onSearchChange,
  onClearSearch,
  onRefresh,
  isRefreshing = false,
  searchPlaceholder = "Search all inventory…",
  searchHint = "",
  isSearchAvailable = true,
  onOpenPurchase,
  onOpenDispense
}) {
  const { can } = usePermissions();
  const location = useLocation();
  const navigate = useNavigate();

  const canCreate = can("create");
  const canDispense = can("dispense");
  const canAdjust = can("adjust");
  const canReports = can("reports");
  const isReportsRoute = location.pathname === "/reports";

  const categoryMatch = location.pathname.match(/^\/category\/([^/]+)\/?$/);
  const categoryId = categoryMatch ? categoryMatch[1] : null;
  const isValidCategory = Boolean(categoryId && inventoryCategoryConfig[categoryId]);
  const searchParams = new URLSearchParams(location.search);
  const groupValue = searchParams.get("group");
  const isGroupItemsRoute = isValidCategory && Boolean(groupValue && groupValue.trim());
  const isStocktakeActive =
    isGroupItemsRoute && canAdjust && searchParams.get("mode") === "stocktake";

  const toggleStocktake = () => {
    if (!canAdjust || !isGroupItemsRoute) return;
    const nextParams = new URLSearchParams(location.search);
    if (isStocktakeActive) {
      nextParams.delete("mode");
    } else {
      onClearSearch?.();
      nextParams.set("mode", "stocktake");
    }
    const nextSearch = nextParams.toString();
    navigate(
      {
        pathname: location.pathname,
        search: nextSearch ? `?${nextSearch}` : ""
      },
      { replace: true }
    );
  };

  return (
    <section
      aria-label="Inventory actions"
      className="flex flex-col gap-2 rounded-[14px] border border-line bg-surface-raised p-2.5 sm:flex-row sm:items-start sm:gap-3 sm:p-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        {canCreate ? (
          <Button
            onClick={onOpenPurchase}
            disabled={isStocktakeActive}
            leftIcon={<PlusIcon className="h-4 w-4" />}
          >
            Purchase
          </Button>
        ) : null}
        {canDispense ? (
          <Button
            variant="secondary"
            onClick={onOpenDispense}
            disabled={isStocktakeActive}
            leftIcon={<DispenseIcon className="h-4 w-4" />}
          >
            Dispense
          </Button>
        ) : null}
        {canAdjust && isGroupItemsRoute ? (
          <Button
            variant={isStocktakeActive ? "mint" : "secondary"}
            onClick={toggleStocktake}
            aria-pressed={isStocktakeActive}
            leftIcon={<ListIcon className="h-4 w-4" />}
          >
            {isStocktakeActive ? "Exit Stocktake" : "Stocktake"}
          </Button>
        ) : null}
        {canReports ? (
          <Button
            variant={isReportsRoute ? "mint" : "secondary"}
            onClick={() => navigate("/reports")}
            disabled={isStocktakeActive}
            aria-current={isReportsRoute ? "page" : undefined}
            leftIcon={<PrintIcon className="h-4 w-4" />}
          >
            Reports
          </Button>
        ) : null}
        <Button
          variant="secondary"
          onClick={onRefresh}
          disabled={isRefreshing || isStocktakeActive}
          isLoading={isRefreshing}
          aria-label="Refresh inventory"
          title="Refresh inventory"
          className="w-11 !px-0"
          leftIcon={<RefreshIcon className="h-4 w-4" />}
        >
          <span className="sr-only">Refresh inventory</span>
        </Button>
      </div>

      {isSearchAvailable && !isStocktakeActive ? (
        <div className="min-w-0 flex-1 sm:ms-auto sm:max-w-[420px]">
          <Input
            type="search"
            value={rawSearch}
            onChange={(event) => onSearchChange?.(event.target.value)}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            leadingIcon={<SearchIcon className="h-4 w-4" />}
            hint={searchHint || undefined}
            trailing={
              rawSearch ? (
                <button
                  type="button"
                  onClick={onClearSearch}
                  aria-label="Clear search"
                  className="grid h-11 w-11 place-items-center rounded-[8px] text-muted hover:bg-surface-hover hover:text-ink focus-visible:outline-[3px] focus-visible:outline-[#4e8064] focus-visible:outline-offset-[3px] sm:h-9 sm:w-9"
                >
                  <CloseIcon className="h-4 w-4" />
                </button>
              ) : null
            }
          />
        </div>
      ) : null}
    </section>
  );
}
