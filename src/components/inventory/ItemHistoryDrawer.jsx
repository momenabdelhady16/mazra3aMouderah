import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Badge from "../ui/Badge";
import Button from "../ui/Button";
import EmptyState from "../ui/EmptyState";
import { AlertIcon, CloseIcon, HistoryIcon } from "../ui/Icons";
import { usePermissions } from "../../contexts/PermissionsContext";
import {
  UNIT_LABELS,
  formatItemLabel,
  inventoryCategoryConfig
} from "../../models/inventoryModel";
import { getItemHistory } from "../../services/inventoryQueries";

const PAGE_SIZE = 50;

const FOCUSABLE =
  'a[href],button:not([disabled]),textarea:not([disabled]),input:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])';

const DATE_FORMATTER = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Cairo",
  dateStyle: "medium",
  timeStyle: "short"
});

const TYPE_META = {
  purchase: { label: "Purchase", tone: "success" },
  restock: { label: "Restock", tone: "mint" },
  dispense: { label: "Dispense", tone: "info" },
  edit: { label: "Edit", tone: "warning" },
  stocktake: { label: "Stocktake", tone: "outline" },
  delete: { label: "Delete", tone: "danger" }
};

function cx(...parts) {
  return parts.filter(Boolean).join(" ");
}

function toDate(value) {
  if (value == null || value === "") return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (typeof value.toDate === "function") {
    try {
      const date = value.toDate();
      return date instanceof Date && !Number.isNaN(date.getTime()) ? date : null;
    } catch {
      return null;
    }
  }
  if (typeof value.seconds === "number") {
    const nanos = typeof value.nanoseconds === "number" ? value.nanoseconds : 0;
    const date = new Date(value.seconds * 1000 + Math.floor(nanos / 1e6));
    return Number.isNaN(date.getTime()) ? null : date;
  }
  if (typeof value === "string" || typeof value === "number") {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  return null;
}

function formatDate(value) {
  const date = toDate(value);
  if (!date) return "Unknown time";
  try {
    return DATE_FORMATTER.format(date);
  } catch {
    return "Unknown time";
  }
}

function formatDateTimeAttribute(value) {
  const date = toDate(value);
  return date ? date.toISOString() : undefined;
}

export function formatHistoryQuantity(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return "0";
  return numeric.toLocaleString("en-EG", { maximumFractionDigits: 2 });
}

export function formatHistoryMoney(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) {
    return (0).toLocaleString("en-EG", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  }
  return numeric.toLocaleString("en-EG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function formatSignedQuantity(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return "0";
  const rounded = Math.round(numeric * 100) / 100;
  const formatted = formatHistoryQuantity(Math.abs(rounded));
  if (rounded > 0) return `+${formatted}`;
  if (rounded < 0) return `-${formatted}`;
  return formatted;
}

function getUnitShort(unit) {
  return UNIT_LABELS[unit]?.short ?? unit ?? "";
}

function getCategoryTitle(category) {
  return inventoryCategoryConfig[category]?.title ?? category ?? "Category";
}

function resolveItemLabel(schema, item) {
  try {
    const hasIdentity =
      Array.isArray(schema?.identityFields) &&
      schema.identityFields.every((field) => typeof item?.[field] === "string" && item[field].trim());
    if (hasIdentity) {
      return formatItemLabel(schema.id, item);
    }
  } catch {
    /* Fall back to stored itemLabel or ID below. */
  }
  return item?.itemLabel || item?.id || "Item";
}

export function formatHistoryError(error, subject = "history") {
  const rawCode = typeof error?.code === "string" ? error.code : "";
  const code = rawCode.replace(/^[^/]+\//, "");
  const label = subject === "staff" ? "staff accounts" : "history";

  if (code === "permission-denied" || code === "unauthenticated") {
    return `You do not have permission to view ${label}.`;
  }
  if (
    code === "unavailable" ||
    code === "network-request-failed" ||
    code === "deadline-exceeded"
  ) {
    return subject === "staff"
      ? "Staff accounts are taking too long to load. Check your connection and try again."
      : "History is taking too long to load. Check your connection and try again.";
  }
  if (code === "failed-precondition") {
    return `Could not load ${label} right now because the required index is still building.`;
  }
  return `Could not load ${label}. Please try again.`;
}

export function HistoryErrorAlert({ message, onRetry }) {
  return (
    <div
      role="alert"
      className="flex flex-col gap-2 rounded-[12px] border border-danger/40 bg-dangerSoft px-4 py-3 text-[13px] text-danger sm:flex-row sm:items-center sm:justify-between"
    >
      <span className="flex items-center gap-2">
        <AlertIcon className="h-4 w-4 shrink-0" />
        {message}
      </span>
      {onRetry ? (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          Retry
        </Button>
      ) : null}
    </div>
  );
}

export function HistoryLoadingSkeleton({ label = "Loading history" }) {
  return (
    <div role="status" aria-busy="true" aria-label={label} className="flex flex-col gap-2">
      {Array.from({ length: 3 }, (_, index) => (
        <div
          key={index}
          aria-hidden="true"
          className="min-h-[104px] animate-pulse rounded-[12px] border border-line bg-surface-raised motion-reduce:animate-none"
        />
      ))}
    </div>
  );
}

function Meta({ label, children, wide = false }) {
  return (
    <div className={cx("min-w-0", wide && "sm:col-span-2")}>
      <dt className="text-[11px] font-bold uppercase tracking-[0.08em] text-muted">
        {label}
      </dt>
      <dd className="mt-0.5 break-words text-[13px] font-semibold text-ink">{children}</dd>
    </div>
  );
}

function StockTransition({ before, after, unit }) {
  const unitShort = getUnitShort(unit);
  return (
    <span className="tabular-nums">
      {formatHistoryQuantity(before)} {unitShort}
      <span className="px-1 text-muted" aria-hidden="true">
        →
      </span>
      <span className="sr-only"> to </span>
      {formatHistoryQuantity(after)} {unitShort}
    </span>
  );
}

function DiffRow({ label, before, after, numeric = false }) {
  return (
    <tr className="border-t border-line">
      <th scope="row" className="px-2 py-2 text-left text-[11px] font-bold text-muted">
        {label}
      </th>
      <td className={cx("px-2 py-2 text-[12px] text-muted", numeric && "tabular-nums")}>
        {before}
      </td>
      <td
        className={cx(
          "px-2 py-2 text-[12px] font-semibold text-ink",
          numeric && "tabular-nums"
        )}
      >
        {after}
      </td>
    </tr>
  );
}

function EditDiffTable({ before, after, unit, canViewCost }) {
  const beforeUnitShort = getUnitShort(before?.unit ?? unit);
  const afterUnitShort = getUnitShort(after?.unit ?? unit);

  return (
    <div className="mt-3 overflow-hidden rounded-[10px] border border-line">
      <table className="w-full border-collapse text-left">
        <caption className="sr-only">Edited fields before and after</caption>
        <thead className="bg-surface">
          <tr>
            <th scope="col" className="px-2 py-1.5 text-[11px] font-bold text-muted">
              Field
            </th>
            <th scope="col" className="px-2 py-1.5 text-[11px] font-bold text-muted">
              Before
            </th>
            <th scope="col" className="px-2 py-1.5 text-[11px] font-bold text-muted">
              After
            </th>
          </tr>
        </thead>
        <tbody>
          <DiffRow
            label="Quantity"
            before={`${formatHistoryQuantity(before?.quantity)} ${beforeUnitShort}`}
            after={`${formatHistoryQuantity(after?.quantity)} ${afterUnitShort}`}
            numeric
          />
          <DiffRow
            label="Minimum"
            before={`${formatHistoryQuantity(before?.minimumQuantity)} ${beforeUnitShort}`}
            after={`${formatHistoryQuantity(after?.minimumQuantity)} ${afterUnitShort}`}
            numeric
          />
          <DiffRow
            label="Unit"
            before={beforeUnitShort}
            after={afterUnitShort}
          />
          {canViewCost === true ? (
            <DiffRow
              label="Unit cost"
              before={`${formatHistoryMoney(before?.cost)} EGP`}
              after={`${formatHistoryMoney(after?.cost)} EGP`}
              numeric
            />
          ) : null}
        </tbody>
      </table>
    </div>
  );
}

function EventDetails({ event, canViewCost }) {
  const unitShort = getUnitShort(event.unit);
  const showCost = canViewCost === true;

  if (event.type === "purchase" || event.type === "restock") {
    return (
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5 sm:grid-cols-3">
        <Meta label="Quantity added">
          <span className="tabular-nums">
            {formatHistoryQuantity(event.quantityAdded)} {unitShort}
          </span>
        </Meta>
        {event.type === "restock" ? (
          <Meta label="Stock">
            <StockTransition before={event.before} after={event.after} unit={event.unit} />
          </Meta>
        ) : null}
        {showCost ? (
          <Meta label="Unit cost">
            <span className="tabular-nums">{formatHistoryMoney(event.unitCost)} EGP</span>
          </Meta>
        ) : null}
        {showCost ? (
          <Meta label="Movement total">
            <span className="tabular-nums">
              {formatHistoryMoney(event.movementTotal)} EGP
            </span>
          </Meta>
        ) : null}
      </dl>
    );
  }

  if (event.type === "dispense") {
    return (
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5">
        <Meta label="Dispensed">
          <span className="tabular-nums">
            {formatHistoryQuantity(event.quantityDispensed)} {unitShort}
          </span>
        </Meta>
        <Meta label="Stock">
          <StockTransition before={event.before} after={event.after} unit={event.unit} />
        </Meta>
      </dl>
    );
  }

  if (event.type === "edit") {
    return (
      <div>
        <p className="mt-3 break-words text-[13px] leading-relaxed text-ink">
          <span className="font-bold text-muted">Reason: </span>
          {event.reason || "—"}
        </p>
        <EditDiffTable
          before={event.before}
          after={event.after}
          unit={event.unit}
          canViewCost={showCost}
        />
      </div>
    );
  }

  if (event.type === "stocktake") {
    return (
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5 sm:grid-cols-3">
        <Meta label="Stock">
          <StockTransition before={event.before} after={event.after} unit={event.unit} />
        </Meta>
        <Meta label="Delta">
          <span className="tabular-nums">
            {formatSignedQuantity(event.delta)} {unitShort}
          </span>
        </Meta>
        <Meta label="Reason">{event.reason || "—"}</Meta>
        <Meta label="Stocktake session" wide>
          <span className="break-words text-[12px]">{event.stocktakeSessionId || "—"}</span>
        </Meta>
      </dl>
    );
  }

  if (event.type === "delete") {
    const deletedQuantity = event.deletedQuantity ?? event.itemSnapshot?.quantity;
    const unitCost = showCost ? (event.unitCost ?? event.itemSnapshot?.cost) : null;

    return (
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5 sm:grid-cols-3">
        <Meta label="Deleted quantity">
          <span className="tabular-nums">
            {formatHistoryQuantity(deletedQuantity)} {unitShort}
          </span>
        </Meta>
        {showCost ? (
          <Meta label="Unit cost">
            <span className="tabular-nums">{formatHistoryMoney(unitCost)} EGP</span>
          </Meta>
        ) : null}
        <Meta label="Reason" wide>
          {event.reason || "—"}
        </Meta>
      </dl>
    );
  }

  return null;
}

export function HistoryEventCard({ event, canViewCost = false }) {
  const meta = TYPE_META[event.type] ?? { label: event.type ?? "Operation", tone: "neutral" };

  return (
    <article className="rounded-[12px] border border-line bg-surface-raised p-3 sm:p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={meta.tone}>{meta.label}</Badge>
            <strong className="min-w-0 max-w-full break-words text-[14px] font-extrabold text-ink">
              {event.itemLabel || "Item"}
            </strong>
          </div>
          <p className="mt-1 text-[12px] text-muted">
            {getCategoryTitle(event.category)} · {event.actorName || "Unknown user"}
          </p>
        </div>
        <time
          dateTime={formatDateTimeAttribute(event.occurredAt)}
          className="shrink-0 text-[12px] font-semibold tabular-nums text-muted"
        >
          {formatDate(event.occurredAt)}
        </time>
      </div>
      <EventDetails event={event} canViewCost={canViewCost === true} />
    </article>
  );
}

export default function ItemHistoryDrawer({
  isOpen = false,
  onClose,
  item = null,
  schema = null
}) {
  const { can } = usePermissions();
  const canReports = can("reports");
  const canViewCost = can("viewCost");
  const isVisible = canReports && isOpen && Boolean(item) && Boolean(schema);
  const canLoad = isVisible && Boolean(item?.id) && Boolean(schema?.id);

  const dialogRef = useRef(null);
  const closeButtonRef = useRef(null);
  const restoreFocusRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const requestSeq = useRef(0);

  const [events, setEvents] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState(null);
  const [retryToken, setRetryToken] = useState(0);

  const titleId = useId();
  const descriptionId = useId();

  onCloseRef.current = onClose;

  const requestClose = useCallback(() => {
    onCloseRef.current?.();
  }, []);

  useEffect(() => {
    const categoryId = schema?.id;
    const itemId = item?.id;

    if (!canLoad || !categoryId || !itemId) {
      requestSeq.current += 1;
      setEvents([]);
      setCursor(null);
      setHasMore(false);
      setIsLoading(false);
      setIsLoadingMore(false);
      setError(null);
      return;
    }

    const seq = ++requestSeq.current;
    setEvents([]);
    setCursor(null);
    setHasMore(false);
    setIsLoading(true);
    setIsLoadingMore(false);
    setError(null);

    getItemHistory({ category: categoryId, itemId, limitCount: PAGE_SIZE })
      .then((page) => {
        if (seq !== requestSeq.current) return;
        setEvents(page.events);
        setCursor(page.nextCursor);
        setHasMore(page.hasMore);
      })
      .catch((loadError) => {
        if (seq !== requestSeq.current) return;
        setError(formatHistoryError(loadError));
      })
      .finally(() => {
        if (seq !== requestSeq.current) return;
        setIsLoading(false);
      });

    return () => {
      requestSeq.current += 1;
    };
  }, [canLoad, schema?.id, item?.id, retryToken]);

  const loadMore = useCallback(async () => {
    if (!canLoad || !cursor || !hasMore || isLoading || isLoadingMore) return;

    const seq = requestSeq.current;
    const categoryId = schema?.id;
    const itemId = item?.id;
    if (!categoryId || !itemId) return;

    setIsLoadingMore(true);
    setError(null);

    try {
      const page = await getItemHistory({
        category: categoryId,
        itemId,
        limitCount: PAGE_SIZE,
        cursor
      });
      if (seq !== requestSeq.current) return;

      setEvents((previous) => {
        const seen = new Set(previous.map((event) => event.id));
        return [...previous, ...page.events.filter((event) => !seen.has(event.id))];
      });
      setCursor(page.nextCursor);
      setHasMore(page.hasMore);
    } catch (loadError) {
      if (seq !== requestSeq.current) return;
      setError(formatHistoryError(loadError));
    } finally {
      if (seq === requestSeq.current) {
        setIsLoadingMore(false);
      }
    }
  }, [canLoad, cursor, hasMore, isLoading, isLoadingMore, schema?.id, item?.id]);

  useEffect(() => {
    if (!isVisible || typeof document === "undefined") return undefined;

    restoreFocusRef.current = document.activeElement;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const hasAnimationFrame = typeof requestAnimationFrame === "function";
    const focusTarget = () => {
      (closeButtonRef.current ?? dialogRef.current)?.focus();
    };
    const focusTimer = hasAnimationFrame
      ? requestAnimationFrame(focusTarget)
      : setTimeout(focusTarget, 0);

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        requestClose();
        return;
      }

      if (event.key !== "Tab") return;

      const node = dialogRef.current;
      if (!node) return;

      const focusables = Array.from(node.querySelectorAll(FOCUSABLE)).filter(
        (element) =>
          !element.hasAttribute("disabled") &&
          element.getAttribute("aria-hidden") !== "true" &&
          element.offsetParent !== null
      );

      if (focusables.length === 0) {
        event.preventDefault();
        node.focus();
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;

      if (!node.contains(active)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
        return;
      }

      if (event.shiftKey) {
        if (active === first || active === node) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown, true);

    return () => {
      document.removeEventListener("keydown", handleKeyDown, true);
      document.body.style.overflow = previousOverflow;
      if (hasAnimationFrame) {
        cancelAnimationFrame(focusTimer);
      } else {
        clearTimeout(focusTimer);
      }
      const restore = restoreFocusRef.current;
      if (restore && restore.isConnected && typeof restore.focus === "function") {
        restore.focus();
      }
    };
  }, [isVisible, requestClose]);

  if (!isVisible || typeof document === "undefined") {
    return null;
  }

  const itemLabel = resolveItemLabel(schema, item);

  const content = (
    <div className="fixed inset-0 z-50">
      <div
        className="absolute inset-0 bg-greenDeep/60 backdrop-blur-[2px] reduce-transparency:bg-greenDeep"
        aria-hidden="true"
        onMouseDown={requestClose}
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        aria-busy={isLoading || isLoadingMore || undefined}
        tabIndex={-1}
        className="absolute inset-y-0 right-0 z-10 flex w-full max-w-md flex-col border-l border-line bg-surface-raised shadow-[0_22px_70px_#0a1f193b] outline-none sm:max-w-lg"
      >
        <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3 sm:px-6 sm:py-4">
          <div className="min-w-0">
            <h2 id={titleId} className="text-[18px] font-extrabold leading-tight text-ink">
              Item History
            </h2>
            <p
              id={descriptionId}
              className="mt-1 truncate text-[13px] font-semibold text-ink"
              title={itemLabel}
            >
              {itemLabel}
            </p>
            <p className="mt-0.5 text-[12px] text-muted">{schema.title}</p>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={requestClose}
            aria-label="Close item history"
            className="grid h-11 w-11 min-h-11 min-w-11 shrink-0 place-items-center rounded-[10px] text-muted transition-colors hover:bg-surface-hover hover:text-ink focus-visible:outline-[3px] focus-visible:outline-[#4e8064] focus-visible:outline-offset-[3px] sm:h-10 sm:w-10 sm:min-h-10 sm:min-w-10"
          >
            <CloseIcon className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
          {error ? (
            <div className="mb-3">
              <HistoryErrorAlert
                message={error}
                onRetry={() => setRetryToken((token) => token + 1)}
              />
            </div>
          ) : null}

          {isLoading && events.length === 0 ? (
            <HistoryLoadingSkeleton label="Loading item history" />
          ) : events.length > 0 ? (
            <ul className="flex list-none flex-col gap-2 p-0" aria-label="Item history entries">
              {events.map((event) => (
                <li key={event.id}>
                  <HistoryEventCard event={event} canViewCost={canViewCost} />
                </li>
              ))}
            </ul>
          ) : !error && !isLoading ? (
            <EmptyState
              icon={HistoryIcon}
              title="No history yet"
              description="This item has no recorded operations."
            />
          ) : null}

          {hasMore ? (
            <div className="mt-3">
              <Button variant="secondary" onClick={loadMore} isLoading={isLoadingMore}>
                Load More
              </Button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );

  return createPortal(content, document.body);
}
