import {
  formatHistoryMoney,
  formatHistoryQuantity
} from "../inventory/ItemHistoryDrawer";
import {
  REPORT_TYPE_META,
  getCategoryTitle,
  getUnitShort,
  renderEventCostCell,
  renderEventDetailsCell
} from "./ReportTable";
import {
  REPORT_TIMEZONE,
  formatCairoDateTime
} from "../../models/reportDateRange";

export default function PrintableReportTable({
  rows = null,
  generatedAt = null,
  filterSummary = null,
  kpis = null,
  canViewCost = false
}) {
  if (!Array.isArray(rows)) {
    return null;
  }

  const showCost = canViewCost === true;
  const byUnit = Array.isArray(kpis?.byUnit) ? kpis.byUnit : [];

  return (
    <section
      className="report-print-root hidden"
      aria-label="Printable inventory movements report"
    >
      <div className="report-print-header mb-4 border-b border-[#9ca3af] pb-3">
        <h1 className="text-[18px] font-extrabold text-[#111111]">
          Farm Manager&apos;s Inventory — Inventory Movements Report
        </h1>
        <p className="mt-1 text-[11px] text-[#374151]">
          Generated: {formatCairoDateTime(generatedAt)} ({REPORT_TIMEZONE})
        </p>

        {filterSummary ? (
          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-[11px]">
            <div>
              <dt className="inline font-bold">Date Range: </dt>
              <dd className="inline">{filterSummary.dateRangeLabel}</dd>
            </div>
            <div>
              <dt className="inline font-bold">Category: </dt>
              <dd className="inline">{filterSummary.categoryLabel}</dd>
            </div>
            <div>
              <dt className="inline font-bold">Operations: </dt>
              <dd className="inline">{filterSummary.typesLabel}</dd>
            </div>
            <div>
              <dt className="inline font-bold">Staff Member: </dt>
              <dd className="inline">{filterSummary.actorLabel}</dd>
            </div>
            <div>
              <dt className="inline font-bold">Rows Included: </dt>
              <dd className="inline tabular-nums">{rows.length}</dd>
            </div>
          </dl>
        ) : null}
      </div>

      <div className="mb-4 grid grid-cols-3 gap-2 border border-[#9ca3af] p-2.5 text-[11px]">
        <div>
          <p className="font-bold uppercase text-[#4b5563]">Total Movements</p>
          <p className="mt-0.5 text-[14px] font-extrabold tabular-nums">
            {kpis
              ? (Number(kpis.totalMovements) || 0).toLocaleString("en-EG")
              : rows.length.toLocaleString("en-EG")}
          </p>
        </div>

        {showCost ? (
          <div>
            <p className="font-bold uppercase text-[#4b5563]">Total Spend (EGP)</p>
            <p className="mt-0.5 text-[14px] font-extrabold tabular-nums">
              {kpis ? `${formatHistoryMoney(kpis.totalSpendEgp)} EGP` : "Unavailable"}
            </p>
            <p className="text-[10px] text-[#4b5563]">Purchase &amp; Restock only</p>
          </div>
        ) : null}

        <div className={showCost ? "" : "col-span-2"}>
          <p className="font-bold uppercase text-[#4b5563]">Quantities by Unit</p>
          {byUnit.length > 0 ? (
            <ul className="mt-0.5 list-none p-0 tabular-nums">
              {byUnit.map((entry) => (
                <li key={entry.unit}>
                  <strong>{getUnitShort(entry.unit)}</strong>: In +
                  {formatHistoryQuantity(entry.totalIn)} · Out -
                  {formatHistoryQuantity(entry.totalOut)}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-0.5 text-[#4b5563]">
              {kpis ? "No quantity movements" : "Unavailable"}
            </p>
          )}
        </div>
      </div>

      <table className="report-print-table">
        <thead>
          <tr>
            <th>Date &amp; Time</th>
            <th>Operation</th>
            <th>Item &amp; Category</th>
            <th>Quantity / Details</th>
            {showCost ? <th>Cost / Total (EGP)</th> : null}
            <th>User</th>
          </tr>
        </thead>
        <tbody>
          {rows.length > 0 ? (
            rows.map((event) => {
              const typeMeta = REPORT_TYPE_META[event.type] ?? {
                label: event.type ?? "Event"
              };

              return (
                <tr key={event.id}>
                  <td>{formatCairoDateTime(event.occurredAt)}</td>
                  <td>{typeMeta.label}</td>
                  <td>
                    <div className="font-bold">
                      {event.itemLabel || event.itemId || "Item"}
                    </div>
                    <div className="text-[10px] text-[#4b5563]">
                      {getCategoryTitle(event.category)}
                    </div>
                  </td>
                  <td>{renderEventDetailsCell(event)}</td>
                  {showCost ? <td>{renderEventCostCell(event)}</td> : null}
                  <td>{event.actorName || event.actorUid || "Unknown user"}</td>
                </tr>
              );
            })
          ) : (
            <tr>
              <td colSpan={showCost ? 6 : 5}>
                No inventory movements matched the active filters.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </section>
  );
}
