import {
  HistoryErrorAlert,
  formatHistoryMoney,
  formatHistoryQuantity
} from "../inventory/ItemHistoryDrawer";
import { getUnitShort } from "./ReportTable";

export default function ReportKpiBar({
  kpis = null,
  canViewCost = false,
  isLoading = false,
  error = null,
  onRetry
}) {
  const showCost = canViewCost === true;
  const skeletonCount = showCost ? 3 : 2;
  const byUnit = Array.isArray(kpis?.byUnit) ? kpis.byUnit : [];

  return (
    <section aria-label="Report summary KPIs" aria-busy={isLoading}>
      {error ? (
        <div className="mb-3">
          <HistoryErrorAlert message={error} onRetry={onRetry} />
        </div>
      ) : null}

      {isLoading && !kpis ? (
        <div
          role="status"
          aria-busy="true"
          aria-label="Loading report KPIs"
          className={
            showCost
              ? "grid grid-cols-1 gap-3 sm:grid-cols-3"
              : "grid grid-cols-1 gap-3 sm:grid-cols-2"
          }
        >
          {Array.from({ length: skeletonCount }, (_, index) => (
            <div
              key={index}
              aria-hidden="true"
              className="min-h-[96px] animate-pulse rounded-[14px] border border-line bg-surface-raised motion-reduce:animate-none"
            />
          ))}
        </div>
      ) : kpis ? (
        <div
          className={
            showCost
              ? "grid grid-cols-1 gap-3 sm:grid-cols-3"
              : "grid grid-cols-1 gap-3 sm:grid-cols-2"
          }
        >
          <article className="rounded-[14px] border border-line bg-surface-raised p-4">
            <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-muted">
              Total Movements
            </p>
            <p className="mt-1.5 text-[24px] font-extrabold leading-tight text-greenDeep tabular-nums">
              {(Number(kpis.totalMovements) || 0).toLocaleString("en-EG")}
            </p>
            <p className="mt-1 text-[12px] text-muted">Matching operations in range</p>
          </article>

          {showCost ? (
            <article className="rounded-[14px] border border-line bg-surface-raised p-4">
              <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-muted">
                Total Spend (EGP)
              </p>
              <p className="mt-1.5 text-[24px] font-extrabold leading-tight text-greenDeep tabular-nums">
                {formatHistoryMoney(kpis.totalSpendEgp)} EGP
              </p>
              <p className="mt-1 text-[12px] text-muted">Purchase &amp; Restock only</p>
            </article>
          ) : null}

          <article className="rounded-[14px] border border-line bg-surface-raised p-4">
            <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-muted">
              Quantities by Unit
            </p>
            {byUnit.length > 0 ? (
              <ul className="mt-2 flex list-none flex-col gap-1.5 p-0">
                {byUnit.map((entry) => {
                  const unitShort = getUnitShort(entry.unit);
                  return (
                    <li
                      key={entry.unit}
                      className="flex flex-wrap items-baseline justify-between gap-2 text-[13px] tabular-nums"
                    >
                      <span className="font-bold text-ink">{unitShort}</span>
                      <span className="text-muted">
                        <span className="font-bold text-greenDeep">
                          In: +{formatHistoryQuantity(entry.totalIn)}
                        </span>
                        {" · "}
                        <span className="font-bold text-ink">
                          Out: -{formatHistoryQuantity(entry.totalOut)}
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="mt-2 text-[13px] text-muted">No quantity movements</p>
            )}
          </article>
        </div>
      ) : null}
    </section>
  );
}
