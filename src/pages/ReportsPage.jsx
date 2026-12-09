import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Navigate } from "react-router";
import { usePermissions } from "../contexts/PermissionsContext";
import { useWorkspace } from "../components/layout/AppShell";
import { useStaleFocusRefresh } from "../hooks/useStaleFocusRefresh";
import { formatHistoryError } from "../components/inventory/ItemHistoryDrawer";
import ReportFilters from "../components/reports/ReportFilters";
import ReportKpiBar from "../components/reports/ReportKpiBar";
import ReportTable, { REPORT_TYPE_META } from "../components/reports/ReportTable";
import PrintableReportTable from "../components/reports/PrintableReportTable";
import Button from "../components/ui/Button";
import { AlertIcon, PrintIcon } from "../components/ui/Icons";
import { inventoryCategoryConfig } from "../models/inventoryModel";
import {
  MAX_REPORT_RANGE_MONTHS,
  getCairoDateParts,
  resolveReportDateRange
} from "../models/reportDateRange";
import {
  MAX_EXPORT_ROWS,
  getReportEventsPage,
  getReportExportRows,
  getReportSummaryKpis
} from "../services/inventoryQueries";
import { listUsersForReports } from "../services/userService";

const PAGE_SIZE = 50;

function getDefaultMonthKey() {
  const parts = getCairoDateParts(new Date());
  return `${String(parts.year).padStart(4, "0")}-${String(parts.month).padStart(2, "0")}`;
}

function formatDateRangeValidationError(error) {
  if (error?.code === "inventory/invalid-date-range") {
    return `Enter a valid month range within ${MAX_REPORT_RANGE_MONTHS} months where Start Month is not after End Month.`;
  }
  return "Select a valid date range.";
}

function formatExportError(error) {
  const rawCode = typeof error?.code === "string" ? error.code : "";
  const code = rawCode.replace(/^[^/]+\//, "");
  if (code === "permission-denied" || code === "unauthenticated") {
    return "You do not have permission to export reports.";
  }
  if (
    code === "unavailable" ||
    code === "network-request-failed" ||
    code === "deadline-exceeded"
  ) {
    return "Export timed out. Check your connection and try again.";
  }
  return "Could not prepare printable report rows. Please try again.";
}

export default function ReportsPage() {
  const { can } = usePermissions();
  const { refreshToken, requestRefresh, finishRefresh, hasBlockingOverlay } = useWorkspace();

  const canReports = can("reports");
  const canViewCost = can("viewCost");

  const defaultMonth = useMemo(() => getDefaultMonthKey(), []);
  const [selectedTypes, setSelectedTypes] = useState([]);
  const [category, setCategory] = useState("all");
  const [actorUid, setActorUid] = useState("all");
  const [preset, setPreset] = useState("month");
  const [month, setMonth] = useState(defaultMonth);
  const [startMonth, setStartMonth] = useState(defaultMonth);
  const [endMonth, setEndMonth] = useState(defaultMonth);

  const [staffUsers, setStaffUsers] = useState([]);
  const [isStaffLoading, setIsStaffLoading] = useState(false);
  const [staffError, setStaffError] = useState(null);
  const [staffRetryToken, setStaffRetryToken] = useState(0);

  const [events, setEvents] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [hasMore, setHasMore] = useState(false);
  const [isTableLoading, setIsTableLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [tableError, setTableError] = useState(null);
  const [tableRetryToken, setTableRetryToken] = useState(0);

  const [kpis, setKpis] = useState(null);
  const [isKpiLoading, setIsKpiLoading] = useState(true);
  const [kpiError, setKpiError] = useState(null);
  const [kpiRetryToken, setKpiRetryToken] = useState(0);

  const [lastFetchedAt, setLastFetchedAt] = useState(null);
  const [isPreparingPrint, setIsPreparingPrint] = useState(false);
  const [exportTruncated, setExportTruncated] = useState(false);
  const [exportError, setExportError] = useState(null);
  const [printData, setPrintData] = useState(null);

  const staffSeq = useRef(0);
  const tableSeq = useRef(0);
  const kpiSeq = useRef(0);
  const exportSeq = useRef(0);
  const pendingPrintRef = useRef(false);

  const { dateRange, dateRangeError } = useMemo(() => {
    try {
      const resolved = resolveReportDateRange({
        preset,
        month,
        startMonth,
        endMonth
      });
      return { dateRange: resolved, dateRangeError: null };
    } catch (error) {
      return { dateRange: null, dateRangeError: formatDateRangeValidationError(error) };
    }
  }, [preset, month, startMonth, endMonth]);

  const queryFilters = useMemo(() => {
    if (!dateRange) return null;
    return {
      category,
      types: selectedTypes.length > 0 ? selectedTypes : null,
      actorUid,
      dateRange
    };
  }, [category, selectedTypes, actorUid, dateRange]);

  useEffect(() => {
    if (!canReports) return;
    document.title = "Reports — Farm Manager's Inventory";
  }, [canReports]);

  useEffect(() => {
    if (!canReports) {
      staffSeq.current += 1;
      setStaffUsers([]);
      setIsStaffLoading(false);
      setStaffError(null);
      return;
    }

    const seq = ++staffSeq.current;
    setIsStaffLoading(true);
    setStaffError(null);

    listUsersForReports()
      .then((users) => {
        if (seq !== staffSeq.current) return;
        setStaffUsers(users);
      })
      .catch((loadError) => {
        if (seq !== staffSeq.current) return;
        setStaffError(formatHistoryError(loadError, "staff"));
      })
      .finally(() => {
        if (seq !== staffSeq.current) return;
        setIsStaffLoading(false);
      });

    return () => {
      staffSeq.current += 1;
    };
  }, [canReports, staffRetryToken]);

  useEffect(() => {
    exportSeq.current += 1;
    pendingPrintRef.current = false;
    setExportTruncated(false);
    setExportError(null);
    setPrintData(null);
    setIsPreparingPrint(false);
  }, [queryFilters, refreshToken]);

  useEffect(() => {
    if (!canReports || !queryFilters) {
      tableSeq.current += 1;
      setEvents([]);
      setCursor(null);
      setHasMore(false);
      setIsTableLoading(false);
      setIsLoadingMore(false);
      setTableError(null);
      return undefined;
    }

    const seq = ++tableSeq.current;
    setEvents([]);
    setCursor(null);
    setHasMore(false);
    setIsTableLoading(true);
    setIsLoadingMore(false);
    setTableError(null);

    getReportEventsPage({ ...queryFilters, limitCount: PAGE_SIZE })
      .then((page) => {
        if (seq !== tableSeq.current) return;
        setEvents(page.events);
        setCursor(page.nextCursor);
        setHasMore(page.hasMore);
        setLastFetchedAt(Date.now());
      })
      .catch((loadError) => {
        if (seq !== tableSeq.current) return;
        setTableError(formatHistoryError(loadError, "reports"));
      })
      .finally(() => {
        if (seq !== tableSeq.current) return;
        setIsTableLoading(false);
      });

    return () => {
      tableSeq.current += 1;
    };
  }, [canReports, queryFilters, refreshToken, tableRetryToken]);

  useEffect(() => {
    if (!canReports || !queryFilters) {
      kpiSeq.current += 1;
      setKpis(null);
      setIsKpiLoading(false);
      setKpiError(null);
      return undefined;
    }

    const seq = ++kpiSeq.current;
    setKpis(null);
    setIsKpiLoading(true);
    setKpiError(null);

    getReportSummaryKpis(queryFilters)
      .then((summary) => {
        if (seq !== kpiSeq.current) return;
        setKpis(summary);
        setLastFetchedAt(Date.now());
      })
      .catch((loadError) => {
        if (seq !== kpiSeq.current) return;
        setKpiError(formatHistoryError(loadError, "reports"));
      })
      .finally(() => {
        if (seq !== kpiSeq.current) return;
        setIsKpiLoading(false);
      });

    return () => {
      kpiSeq.current += 1;
    };
  }, [canReports, queryFilters, refreshToken, kpiRetryToken]);

  useEffect(() => {
    if (!canReports || (!isTableLoading && !isKpiLoading)) {
      finishRefresh();
    }
  }, [canReports, isTableLoading, isKpiLoading, finishRefresh]);

  const loadMore = useCallback(async () => {
    if (!canReports || !queryFilters || !cursor || !hasMore || isTableLoading || isLoadingMore) {
      return;
    }

    const seq = tableSeq.current;
    setIsLoadingMore(true);
    setTableError(null);

    try {
      const page = await getReportEventsPage({
        ...queryFilters,
        limitCount: PAGE_SIZE,
        cursor
      });
      if (seq !== tableSeq.current) return;

      setEvents((previous) => {
        const seen = new Set(previous.map((event) => event.id));
        return [...previous, ...page.events.filter((event) => !seen.has(event.id))];
      });
      setCursor(page.nextCursor);
      setHasMore(page.hasMore);
      setLastFetchedAt(Date.now());
    } catch (loadError) {
      if (seq !== tableSeq.current) return;
      setTableError(formatHistoryError(loadError, "reports"));
    } finally {
      if (seq === tableSeq.current) {
        setIsLoadingMore(false);
      }
    }
  }, [canReports, queryFilters, cursor, hasMore, isTableLoading, isLoadingMore]);

  useStaleFocusRefresh({
    lastFetchedAt,
    isBusy: isTableLoading || isLoadingMore || isKpiLoading || isPreparingPrint,
    isBlocked: !canReports || hasBlockingOverlay || isPreparingPrint,
    onRefresh: requestRefresh
  });

  const filterSummary = useMemo(() => {
    const categoryLabel =
      category === "all"
        ? "All Categories"
        : inventoryCategoryConfig[category]?.title ?? category;
    const typesLabel =
      selectedTypes.length === 0
        ? "All Operations"
        : selectedTypes.map((type) => REPORT_TYPE_META[type]?.label ?? type).join(", ");
    const selectedStaff = staffUsers.find((user) => user.uid === actorUid);
    const actorLabel =
      actorUid === "all"
        ? "All Users"
        : selectedStaff
          ? `${selectedStaff.displayName || selectedStaff.email}${selectedStaff.email && selectedStaff.displayName ? ` (${selectedStaff.email})` : ""}`
          : actorUid;

    return {
      dateRangeLabel: dateRange?.label ?? "—",
      categoryLabel,
      typesLabel,
      actorLabel
    };
  }, [category, selectedTypes, staffUsers, actorUid, dateRange]);

  useEffect(() => {
    if (!printData || !pendingPrintRef.current) return undefined;
    pendingPrintRef.current = false;

    let settled = false;
    let fallbackTimer = null;

    const finishPrint = () => {
      if (settled) return;
      settled = true;
      if (fallbackTimer) clearTimeout(fallbackTimer);
      window.removeEventListener("afterprint", finishPrint);
      setIsPreparingPrint(false);
    };

    window.addEventListener("afterprint", finishPrint);
    const rafId = requestAnimationFrame(() => {
      window.print();
      fallbackTimer = setTimeout(finishPrint, 500);
    });

    return () => {
      window.removeEventListener("afterprint", finishPrint);
      cancelAnimationFrame(rafId);
      if (fallbackTimer) clearTimeout(fallbackTimer);
    };
  }, [printData]);

  const isOverExportLimit = Boolean(
    kpis && Number(kpis.totalMovements) > MAX_EXPORT_ROWS
  );

  const handlePrintExport = async () => {
    if (!canReports || !queryFilters || isOverExportLimit || isPreparingPrint) return;

    const seq = ++exportSeq.current;
    setIsPreparingPrint(true);
    setExportError(null);
    setExportTruncated(false);

    try {
      const result = await getReportExportRows({
        ...queryFilters,
        maxRows: MAX_EXPORT_ROWS
      });
      if (seq !== exportSeq.current) return;

      if (result.truncated) {
        pendingPrintRef.current = false;
        setExportTruncated(true);
        setPrintData(null);
        setIsPreparingPrint(false);
        return;
      }

      pendingPrintRef.current = true;
      setPrintData({
        rows: result.rows,
        generatedAt: new Date(),
        filterSummary,
        kpis
      });
    } catch (loadError) {
      if (seq !== exportSeq.current) return;
      setExportError(formatExportError(loadError));
      setIsPreparingPrint(false);
    }
  };

  if (!canReports) {
    return <Navigate to="/" replace />;
  }

  return (
    <>
      <div className="report-screen-only flex flex-col gap-4">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-[22px] font-extrabold tracking-[-0.03em] text-greenDeep sm:text-[29px]">
              Reports &amp; Export
            </h1>
            <p className="mt-1 text-[13px] text-muted">
              Analyze inventory movements, unit totals
              {canViewCost ? ", and spend across Africa/Cairo boundaries" : ""}.
            </p>
          </div>

          <Button
            onClick={handlePrintExport}
            disabled={!queryFilters || isOverExportLimit || isPreparingPrint}
            isLoading={isPreparingPrint}
            leftIcon={<PrintIcon className="h-4 w-4" />}
          >
            Print / Save as PDF
          </Button>
        </header>

        <ReportFilters
          selectedTypes={selectedTypes}
          onTypesChange={setSelectedTypes}
          category={category}
          onCategoryChange={setCategory}
          actorUid={actorUid}
          onActorUidChange={setActorUid}
          preset={preset}
          onPresetChange={setPreset}
          month={month}
          onMonthChange={setMonth}
          startMonth={startMonth}
          onStartMonthChange={setStartMonth}
          endMonth={endMonth}
          onEndMonthChange={setEndMonth}
          dateRange={dateRange}
          dateRangeError={dateRangeError}
          staffUsers={staffUsers}
          isStaffLoading={isStaffLoading}
          staffError={staffError}
          onRetryStaff={() => setStaffRetryToken((token) => token + 1)}
        />

        {isOverExportLimit || exportTruncated ? (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-[12px] border border-[#eab308]/60 bg-[#fef9c3] px-4 py-3 text-[13px] font-semibold text-[#7a5c00]"
          >
            <AlertIcon className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              More than {MAX_EXPORT_ROWS.toLocaleString("en-EG")} movements match your active
              filters. Narrow the month range or category filter before printing so no rows are
              truncated.
            </span>
          </div>
        ) : null}

        {exportError ? (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-[12px] border border-danger/40 bg-dangerSoft px-4 py-3 text-[13px] font-semibold text-danger"
          >
            <AlertIcon className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{exportError}</span>
          </div>
        ) : null}

        {!dateRangeError ? (
          <>
            <ReportKpiBar
              kpis={kpis}
              canViewCost={canViewCost}
              isLoading={isKpiLoading}
              error={kpiError}
              onRetry={() => setKpiRetryToken((token) => token + 1)}
            />

            <ReportTable
              events={events}
              canViewCost={canViewCost}
              isLoading={isTableLoading}
              isLoadingMore={isLoadingMore}
              hasMore={hasMore}
              error={tableError}
              onRetry={() => setTableRetryToken((token) => token + 1)}
              onLoadMore={loadMore}
            />
          </>
        ) : null}
      </div>

      <PrintableReportTable
        rows={printData?.rows ?? null}
        generatedAt={printData?.generatedAt ?? null}
        filterSummary={printData?.filterSummary ?? null}
        kpis={printData?.kpis ?? null}
        canViewCost={canViewCost}
      />
    </>
  );
}
