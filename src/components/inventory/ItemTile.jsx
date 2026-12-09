import { useId, useState } from "react";
import Badge from "../ui/Badge";
import Button from "../ui/Button";
import { usePermissions } from "../../contexts/PermissionsContext";
import { UNIT_LABELS } from "../../models/inventoryModel";
import {
  MAX_REASON_LENGTH,
  isIntegerUnit,
  isValidUnitStep,
  isWithinInventoryBounds,
  subQty
} from "../../models/inventoryValidation";
import {
  ChevronDownIcon,
  DispenseIcon,
  EditIcon,
  HistoryIcon,
  RefreshIcon,
  TrashIcon
} from "../ui/Icons";

function cx(...parts) {
  return parts.filter(Boolean).join(" ");
}

function formatNumber(value, maximumFractionDigits = 2) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return "0";
  return numeric.toLocaleString("en-EG", { maximumFractionDigits });
}

function parseStrictQuantityInput(raw) {
  if (typeof raw !== "string") return Number.NaN;
  const trimmed = raw.trim();
  if (!trimmed) return Number.NaN;
  if (!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(trimmed)) return Number.NaN;
  const numeric = Number(trimmed);
  return Number.isFinite(numeric) ? numeric : Number.NaN;
}

export default function ItemTile({
  item,
  schema,
  onDispense,
  onRestock,
  onEdit,
  onHistory,
  onDelete,
  stocktake = null
}) {
  const { can } = usePermissions();
  const [isExpanded, setIsExpanded] = useState(false);
  const drawerId = useId();
  const actualInputId = useId();
  const reasonInputId = useId();
  const qtyErrorId = useId();
  const reasonErrorId = useId();

  const quantity = Number(item.quantity) || 0;
  const minimumQuantity = Number(item.minimumQuantity) || 0;
  const unitShort = UNIT_LABELS[item.unit]?.short ?? item.unit ?? "";
  const isOutOfStock = quantity === 0;
  const isLowStock = quantity > 0 && quantity <= minimumQuantity;
  const canViewCost = can("viewCost");
  const isStocktake = Boolean(stocktake);
  const integerUnit = isIntegerUnit(item.unit);

  const title = item[schema.tileTitleField] ?? "";
  const subtitle = schema.tileSubtitleField ? item[schema.tileSubtitleField] : null;

  let stocktakeDeltaBadge = null;
  let isStocktakeChanged = false;

  if (isStocktake) {
    const parsedActual = parseStrictQuantityInput(stocktake.actualInput ?? "");
    const actualValid =
      Number.isFinite(parsedActual)
      && isWithinInventoryBounds(parsedActual)
      && isValidUnitStep(parsedActual, item.unit);

    if (stocktake.isDeleted) {
      stocktakeDeltaBadge = <Badge tone="danger">Removed</Badge>;
    } else if (!actualValid) {
      isStocktakeChanged = true;
      stocktakeDeltaBadge = <Badge tone="danger">Invalid</Badge>;
    } else {
      const delta = subQty(parsedActual, quantity);
      isStocktakeChanged = delta !== 0;
      if (delta > 0) {
        stocktakeDeltaBadge = (
          <Badge tone="success">
            +{formatNumber(delta)} {unitShort}
          </Badge>
        );
      } else if (delta < 0) {
        stocktakeDeltaBadge = (
          <Badge tone="warning">
            -{formatNumber(Math.abs(delta))} {unitShort}
          </Badge>
        );
      } else {
        stocktakeDeltaBadge = <Badge tone="neutral">No change</Badge>;
      }
    }
  }

  const actions = [];
  if (!isStocktake) {
    if (can("dispense") && quantity > 0) {
      actions.push({ key: "dispense", label: "Dispense", icon: DispenseIcon, onClick: onDispense });
    }
    if (can("restock")) {
      actions.push({
        key: "restock",
        label: "Restock",
        icon: RefreshIcon,
        onClick: onRestock,
        disabled: quantity > minimumQuantity,
        title:
          quantity > minimumQuantity
            ? "Restock is only available when stock is at or below minimum"
            : undefined
      });
    }
    if (can("edit")) {
      actions.push({ key: "edit", label: "Edit", icon: EditIcon, onClick: onEdit });
    }
    if (can("reports")) {
      actions.push({ key: "history", label: "History", icon: HistoryIcon, onClick: onHistory });
    }
    if (can("delete")) {
      actions.push({
        key: "delete",
        label: "Delete",
        icon: TrashIcon,
        onClick: onDelete,
        variant: "danger"
      });
    }
  }

  const renderAction = (action, isDrawer = false) => {
    const Icon = action.icon;
    return (
      <Button
        key={action.key}
        variant={action.variant ?? "secondary"}
        size="sm"
        onClick={() => action.onClick?.(item)}
        disabled={action.disabled}
        title={action.title}
        className={isDrawer ? "w-full" : undefined}
        leftIcon={Icon ? <Icon className="h-4 w-4" /> : null}
      >
        {action.label}
      </Button>
    );
  };

  const summary = (
    <span className="min-w-0 flex-1">
      <span className="flex flex-wrap items-center gap-2">
        <strong className="truncate text-[15px] font-bold text-ink">{title}</strong>
        {isLowStock ? <Badge tone="warning">Low Stock</Badge> : null}
        {isOutOfStock ? <Badge tone="danger">Out of Stock</Badge> : null}
        {isStocktake && stocktake.isConflict ? <Badge tone="danger">Conflict</Badge> : null}
        {isStocktake ? stocktakeDeltaBadge : null}
      </span>
      {subtitle ? (
        <span className="mt-0.5 block truncate text-[12px] text-muted">{subtitle}</span>
      ) : null}
      <span className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-muted">
        <span className="tabular-nums">
          {isStocktake ? (stocktake.isConflict ? "Live: " : "Recorded: ") : null}
          <span className="font-bold text-ink">{formatNumber(quantity)}</span> {unitShort}
        </span>
        <span className="tabular-nums">
          Min: {formatNumber(minimumQuantity)} {unitShort}
        </span>
        {isStocktake ? <span>Unit: {unitShort}</span> : null}
        {canViewCost ? (
          <span className="tabular-nums">
            Latest Unit Cost:{" "}
            <span className="font-bold text-ink">{formatNumber(item.cost)}</span> EGP
          </span>
        ) : null}
      </span>
    </span>
  );

  const hasStocktakeError =
    isStocktake
    && Boolean(
      stocktake.quantityError
        || stocktake.reasonError
        || stocktake.error
        || stocktake.isConflict
        || stocktake.isDeleted
    );

  const borderClass = hasStocktakeError
    ? "border-2 border-danger"
    : isStocktake && isStocktakeChanged
      ? "border-2 border-green-active"
      : isLowStock
        ? "border-2 border-[#eab308]"
        : "border border-line";

  return (
    <li className={cx("rounded-[12px] bg-surface-raised", borderClass)}>
      <div className="flex items-start gap-2 p-3">
        {!isStocktake && actions.length > 0 ? (
          <button
            type="button"
            onClick={() => setIsExpanded((value) => !value)}
            aria-expanded={isExpanded}
            aria-controls={drawerId}
            className="flex min-h-11 min-w-0 flex-1 items-start justify-between gap-2 rounded-[8px] text-left focus-visible:outline-[3px] focus-visible:outline-[#4e8064] focus-visible:outline-offset-[3px]"
          >
            {summary}
            <ChevronDownIcon
              className={cx(
                "mt-1 h-4 w-4 shrink-0 text-muted transition-transform sm:hidden",
                isExpanded && "rotate-180"
              )}
            />
          </button>
        ) : (
          <div className="flex min-h-11 min-w-0 flex-1 items-start justify-between gap-2 rounded-[8px] text-left">
            {summary}
          </div>
        )}

        {!isStocktake && actions.length > 0 ? (
          <div className="hidden shrink-0 flex-wrap items-center justify-end gap-1.5 sm:flex">
            {actions.map((action) => renderAction(action))}
          </div>
        ) : null}
      </div>

      {isStocktake ? (
        <div className="flex flex-col gap-2.5 border-t border-line p-3">
          {stocktake.conflictMessage ? (
            <p
              role="alert"
              className="rounded-[8px] border border-danger/35 bg-dangerSoft px-2.5 py-2 text-[12px] font-semibold text-danger"
            >
              {stocktake.conflictMessage}
            </p>
          ) : null}

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[minmax(0,180px)_minmax(0,1fr)]">
            <div className="flex flex-col gap-1">
              <label htmlFor={actualInputId} className="text-[12px] font-bold text-ink">
                Actual Quantity
              </label>
              <div className="flex items-center gap-2">
                <input
                  id={actualInputId}
                  type="number"
                  inputMode={integerUnit ? "numeric" : "decimal"}
                  step={integerUnit ? "1" : "0.01"}
                  min="0"
                  value={stocktake.actualInput ?? ""}
                  onChange={(event) => stocktake.onActualChange?.(event.target.value)}
                  disabled={stocktake.isSaving || stocktake.isDeleted}
                  aria-invalid={stocktake.quantityError ? true : undefined}
                  aria-describedby={stocktake.quantityError ? qtyErrorId : undefined}
                  className={cx(
                    "min-h-11 w-full rounded-[9px] border px-3 text-[15px] font-semibold tabular-nums text-ink transition-colors focus-visible:outline-[3px] focus-visible:outline-[#4e8064] focus-visible:outline-offset-[3px] disabled:cursor-not-allowed disabled:bg-surface-hover disabled:text-muted",
                    stocktake.quantityError ? "border-danger bg-dangerSoft" : "border-line bg-white"
                  )}
                />
                <span className="shrink-0 text-[12px] font-bold text-muted">{unitShort}</span>
              </div>
              {stocktake.quantityError ? (
                <p id={qtyErrorId} role="alert" className="text-[12px] font-semibold text-danger">
                  {stocktake.quantityError}
                </p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor={reasonInputId} className="text-[12px] font-bold text-ink">
                Row Reason (Optional)
              </label>
              <input
                id={reasonInputId}
                type="text"
                maxLength={MAX_REASON_LENGTH}
                value={stocktake.reasonOverride ?? ""}
                onChange={(event) => stocktake.onReasonChange?.(event.target.value)}
                placeholder="Optional row reason (overrides session reason)"
                disabled={stocktake.isSaving || stocktake.isDeleted}
                aria-invalid={stocktake.reasonError ? true : undefined}
                aria-describedby={stocktake.reasonError ? reasonErrorId : undefined}
                className={cx(
                  "min-h-11 w-full rounded-[9px] border px-3 text-[14px] text-ink transition-colors placeholder:text-[#6e7d71] focus-visible:outline-[3px] focus-visible:outline-[#4e8064] focus-visible:outline-offset-[3px] disabled:cursor-not-allowed disabled:bg-surface-hover disabled:text-muted",
                  stocktake.reasonError ? "border-danger bg-dangerSoft" : "border-line bg-white"
                )}
              />
              {stocktake.reasonError ? (
                <p id={reasonErrorId} role="alert" className="text-[12px] font-semibold text-danger">
                  {stocktake.reasonError}
                </p>
              ) : null}
            </div>
          </div>

          {stocktake.error ? (
            <p role="alert" className="text-[12px] font-semibold text-danger">
              {stocktake.error}
            </p>
          ) : null}
        </div>
      ) : null}

      {!isStocktake && actions.length > 0 ? (
        <div
          id={drawerId}
          hidden={!isExpanded}
          className="border-t border-line p-3 sm:hidden"
        >
          <div className="grid grid-cols-2 gap-2">
            {actions.map((action) => renderAction(action, true))}
          </div>
        </div>
      ) : null}
    </li>
  );
}
