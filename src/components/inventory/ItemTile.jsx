import { useId, useState } from "react";
import Badge from "../ui/Badge";
import Button from "../ui/Button";
import { usePermissions } from "../../contexts/PermissionsContext";
import { UNIT_LABELS } from "../../models/inventoryModel";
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

export default function ItemTile({
  item,
  schema,
  onDispense,
  onRestock,
  onEdit,
  onHistory,
  onDelete
}) {
  const { can } = usePermissions();
  const [isExpanded, setIsExpanded] = useState(false);
  const drawerId = useId();

  const quantity = Number(item.quantity) || 0;
  const minimumQuantity = Number(item.minimumQuantity) || 0;
  const unitShort = UNIT_LABELS[item.unit]?.short ?? item.unit ?? "";
  const isOutOfStock = quantity === 0;
  const isLowStock = quantity > 0 && quantity <= minimumQuantity;
  const canViewCost = can("viewCost");

  const title = item[schema.tileTitleField] ?? "";
  const subtitle = schema.tileSubtitleField ? item[schema.tileSubtitleField] : null;

  const actions = [];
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
      </span>
      {subtitle ? (
        <span className="mt-0.5 block truncate text-[12px] text-muted">{subtitle}</span>
      ) : null}
      <span className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-muted">
        <span className="tabular-nums">
          <span className="font-bold text-ink">{formatNumber(quantity)}</span> {unitShort}
        </span>
        <span className="tabular-nums">
          Min: {formatNumber(minimumQuantity)} {unitShort}
        </span>
        {canViewCost ? (
          <span className="tabular-nums">
            Latest Unit Cost:{" "}
            <span className="font-bold text-ink">{formatNumber(item.cost)}</span> EGP
          </span>
        ) : null}
      </span>
    </span>
  );

  return (
    <li
      className={cx(
        "rounded-[12px] bg-surface-raised",
        isLowStock ? "border-2 border-[#eab308]" : "border border-line"
      )}
    >
      <div className="flex items-start gap-2 p-3">
        {actions.length > 0 ? (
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

        {actions.length > 0 ? (
          <div className="hidden shrink-0 flex-wrap items-center justify-end gap-1.5 sm:flex">
            {actions.map((action) => renderAction(action))}
          </div>
        ) : null}
      </div>

      {actions.length > 0 ? (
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
