import {
  HistoryErrorAlert,
  HistoryLoadingSkeleton,
  formatHistoryMoney,
  formatHistoryQuantity
} from "../inventory/ItemHistoryDrawer";
import Badge from "../ui/Badge";
import Button from "../ui/Button";
import EmptyState from "../ui/EmptyState";
import { HistoryIcon } from "../ui/Icons";
import { UNIT_LABELS, inventoryCategoryConfig } from "../../models/inventoryModel";
import { formatCairoDateTime } from "../../models/reportDateRange";

export const REPORT_TYPE_META = {
  purchase: { label: "Purchase", tone: "success" },
  restock: { label: "Restock", tone: "mint" },
  dispense: { label: "Dispense", tone: "info" },
  edit: { label: "Edit", tone: "warning" },
  stocktake: { label: "Stocktake", tone: "outline" },
  delete: { label: "Delete", tone: "danger" }
};

export function getUnitShort(unit) {
  return UNIT_LABELS[unit]?.short ?? unit ?? "";
}

export function getCategoryTitle(category) {
  return inventoryCategoryConfig[category]?.title ?? category ?? "Category";
}

export function formatSignedQuantity(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return "0";
  const rounded = Math.round(numeric * 100) / 100;
  const formatted = formatHistoryQuantity(Math.abs(rounded));
  if (rounded > 0) return `+${formatted}`;
  if (rounded < 0) return `-${formatted}`;
  return formatted;
}

export function formatOccurredAtIso(value) {
  if (value instanceof Date && Number.isFinite(value.getTime())) {
    return value.toISOString();
  }
  if (typeof value?.toDate === "function") {
    try {
      const converted = value.toDate();
      if (converted instanceof Date && Number.isFinite(converted.getTime())) {
        return converted.toISOString();
      }
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export function renderEventDetailsCell(event) {
  const unitShort = getUnitShort(event.unit);

  if (event.type === "purchase") {
    return (
      <div className="flex flex-col gap-0.5">
        <span className="font-bold text-greenDeep tabular-nums">
          +{formatHistoryQuantity(event.quantityAdded)} {unitShort}
        </span>
        <span className="text-[12px] text-muted tabular-nums">
          Balance: {formatHistoryQuantity(event.after ?? event.quantityAdded)} {unitShort}
        </span>
      </div>
    );
  }

  if (event.type === "restock") {
    return (
      <div className="flex flex-col gap-0.5">
        <span className="font-bold text-greenDeep tabular-nums">
          +{formatHistoryQuantity(event.quantityAdded)} {unitShort}
        </span>
        <span className="text-[12px] text-muted tabular-nums">
          {formatHistoryQuantity(event.before)} → {formatHistoryQuantity(event.after)}{" "}
          {unitShort}
        </span>
      </div>
    );
  }

  if (event.type === "dispense") {
    return (
      <div className="flex flex-col gap-0.5">
        <span className="font-bold text-ink tabular-nums">
          -{formatHistoryQuantity(event.quantityDispensed)} {unitShort}
        </span>
        <span className="text-[12px] text-muted tabular-nums">
          {formatHistoryQuantity(event.before)} → {formatHistoryQuantity(event.after)}{" "}
          {unitShort}
        </span>
      </div>
    );
  }

  if (event.type === "edit") {
    const beforeUnit = getUnitShort(event.before?.unit ?? event.unit);
    const afterUnit = getUnitShort(event.after?.unit ?? event.unit);
    return (
      <div className="flex flex-col gap-0.5">
        <span className="text-[12px] text-ink tabular-nums">
          Qty: {formatHistoryQuantity(event.before?.quantity)} {beforeUnit} →{" "}
          {formatHistoryQuantity(event.after?.quantity)} {afterUnit}
        </span>
        <span className="text-[12px] text-muted tabular-nums">
          Min: {formatHistoryQuantity(event.before?.minimumQuantity)} {beforeUnit} →{" "}
          {formatHistoryQuantity(event.after?.minimumQuantity)} {afterUnit}
          {beforeUnit !== afterUnit ? ` • Unit: ${beforeUnit} → ${afterUnit}` : ""}
        </span>
        <span className="text-[12px] text-muted break-words">
          Reason: {event.reason || "—"}
        </span>
      </div>
    );
  }

  if (event.type === "stocktake") {
    return (
      <div className="flex flex-col gap-0.5">
        <span className="font-bold text-ink tabular-nums">
          {formatSignedQuantity(event.delta)} {unitShort} (
          {formatHistoryQuantity(event.before)} → {formatHistoryQuantity(event.after)}{" "}
          {unitShort})
        </span>
        <span className="text-[12px] text-muted break-words">
          Reason: {event.reason || "—"}
        </span>
        {event.stocktakeSessionId ? (
          <span className="text-[11px] text-muted break-all">
            Session: {event.stocktakeSessionId}
          </span>
        ) : null}
      </div>
    );
  }

  if (event.type === "delete") {
    const deletedQty = event.deletedQuantity ?? event.itemSnapshot?.quantity;
    return (
      <div className="flex flex-col gap-0.5">
        <span className="font-bold text-danger tabular-nums">
          Deleted {formatHistoryQuantity(deletedQty)} {unitShort}
        </span>
        <span className="text-[12px] text-muted break-words">
          Reason: {event.reason || "—"}
        </span>
      </div>
    );
  }

  return <span className="text-[12px] text-muted">—</span>;
}

export function renderEventCostCell(event) {
  if (event.type === "purchase" || event.type === "restock") {
    return (
      <div className="flex flex-col gap-0.5 tabular-nums">
        <span className="font-bold text-ink">
          {formatHistoryMoney(event.movementTotal)} EGP
        </span>
        <span className="text-[12px] text-muted">
          @ {formatHistoryMoney(event.unitCost)} EGP
        </span>
      </div>
    );
  }

  if (event.type === "edit") {
    return (
      <span className="text-[12px] text-ink tabular-nums">
        {formatHistoryMoney(event.before?.cost)} → {formatHistoryMoney(event.after?.cost)}{" "}
        EGP
      </span>
    );
  }

  if (event.type === "delete") {
    const unitCost = event.unitCost ?? event.itemSnapshot?.cost;
    return (
      <div className="flex flex-col gap-0.5 tabular-nums">
        <span className="text-ink">{formatHistoryMoney(unitCost)} EGP</span>
        <span className="text-[11px] text-muted">Unit cost</span>
      </div>
    );
  }

  return <span className="text-muted">—</span>;
}

export default function ReportTable({
  events = [],
  canViewCost = false,
  isLoading = false,
  isLoadingMore = false,
  hasMore = false,
  error = null,
  onRetry,
  onLoadMore
}) {
  const showCost = canViewCost === true;

  return (
    <section aria-labelledby="report-results-title" aria-busy={isLoading}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2
          id="report-results-title"
          className="text-[16px] font-extrabold text-greenDeep sm:text-[18px]"
        >
          Movement Ledger
        </h2>
        <Badge tone="neutral">
          {events.length} loaded {events.length === 1 ? "row" : "rows"}
        </Badge>
      </div>

      {error ? (
        <div className="mb-3">
          <HistoryErrorAlert message={error} onRetry={onRetry} />
        </div>
      ) : null}

      {isLoading && events.length === 0 ? (
        <HistoryLoadingSkeleton label="Loading report movements" />
      ) : events.length > 0 ? (
        <div className="overflow-x-auto rounded-[12px] border border-line bg-surface-raised">
          <table className="w-full min-w-[760px] border-collapse text-left text-[13px]">
            <thead className="bg-surface text-[11px] font-bold uppercase tracking-[0.06em] text-muted">
              <tr className="border-b border-line">
                <th scope="col" className="px-3.5 py-2.5">
                  Date &amp; Time
                </th>
                <th scope="col" className="px-3.5 py-2.5">
                  Operation
                </th>
                <th scope="col" className="px-3.5 py-2.5">
                  Item &amp; Category
                </th>
                <th scope="col" className="px-3.5 py-2.5">
                  Quantity / Details
                </th>
                {showCost ? (
                  <th scope="col" className="px-3.5 py-2.5">
                    Cost / Total (EGP)
                  </th>
                ) : null}
                <th scope="col" className="px-3.5 py-2.5">
                  User
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {events.map((event) => {
                const typeMeta = REPORT_TYPE_META[event.type] ?? {
                  label: event.type ?? "Event",
                  tone: "neutral"
                };

                return (
                  <tr key={event.id} className="align-top hover:bg-surface-hover">
                    <td className="whitespace-nowrap px-3.5 py-3 text-[12px] font-semibold text-ink tabular-nums">
                      <time dateTime={formatOccurredAtIso(event.occurredAt)}>
                        {formatCairoDateTime(event.occurredAt)}
                      </time>
                    </td>
                    <td className="whitespace-nowrap px-3.5 py-3">
                      <Badge tone={typeMeta.tone} size="sm">
                        {typeMeta.label}
                      </Badge>
                    </td>
                    <td className="px-3.5 py-3">
                      <div className="font-bold text-ink break-words">
                        {event.itemLabel || event.itemId || "Item"}
                      </div>
                      <div className="text-[12px] text-muted">
                        {getCategoryTitle(event.category)}
                      </div>
                    </td>
                    <td className="px-3.5 py-3">{renderEventDetailsCell(event)}</td>
                    {showCost ? (
                      <td className="whitespace-nowrap px-3.5 py-3">
                        {renderEventCostCell(event)}
                      </td>
                    ) : null}
                    <td className="px-3.5 py-3 text-[13px] font-semibold text-ink break-words">
                      {event.actorName || event.actorUid || "Unknown user"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : !error && !isLoading ? (
        <EmptyState
          icon={HistoryIcon}
          title="No matching movements"
          description="Try adjusting the date range, category, operation type, or user filter."
        />
      ) : null}

      {hasMore ? (
        <div className="mt-3">
          <Button variant="secondary" onClick={onLoadMore} isLoading={isLoadingMore}>
            Load More
          </Button>
        </div>
      ) : null}
    </section>
  );
}
