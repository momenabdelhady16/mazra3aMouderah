import { usePermissions } from "../../contexts/PermissionsContext";
import Button from "../ui/Button";
import Input from "../ui/Input";
import { CloseIcon, DispenseIcon, PlusIcon, RefreshIcon, SearchIcon } from "../ui/Icons";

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
  const canCreate = can("create");
  const canDispense = can("dispense");

  return (
    <section
      aria-label="Inventory actions"
      className="flex flex-col gap-2 rounded-[14px] border border-line bg-surface-raised p-2.5 sm:flex-row sm:items-start sm:gap-3 sm:p-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        {canCreate ? (
          <Button onClick={onOpenPurchase} leftIcon={<PlusIcon className="h-4 w-4" />}>
            Purchase
          </Button>
        ) : null}
        {canDispense ? (
          <Button
            variant="secondary"
            onClick={onOpenDispense}
            leftIcon={<DispenseIcon className="h-4 w-4" />}
          >
            Dispense
          </Button>
        ) : null}
        <Button
          variant="secondary"
          onClick={onRefresh}
          disabled={isRefreshing}
          isLoading={isRefreshing}
          aria-label="Refresh inventory"
          title="Refresh inventory"
          className="w-11 !px-0"
          leftIcon={<RefreshIcon className="h-4 w-4" />}
        >
          <span className="sr-only">Refresh inventory</span>
        </Button>
      </div>

      {isSearchAvailable ? (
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
