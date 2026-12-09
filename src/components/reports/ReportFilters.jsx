import { HistoryErrorAlert } from "../inventory/ItemHistoryDrawer";
import { REPORT_TYPE_META } from "./ReportTable";
import Button from "../ui/Button";
import Input from "../ui/Input";
import Select from "../ui/Select";
import { HISTORY_EVENT_TYPES } from "../../models/inventoryHistoryModel";
import {
  inventoryCategoryConfig,
  inventoryCategoryIds
} from "../../models/inventoryModel";
import {
  MAX_REPORT_RANGE_MONTHS,
  REPORT_TIMEZONE
} from "../../models/reportDateRange";

const PRESET_OPTIONS = [
  { value: "month", label: "Specific Month" },
  { value: "last30d", label: "Last 30 Days" },
  { value: "last3m", label: "Last 3 Months" },
  { value: "last6m", label: "Last 6 Months" },
  { value: "custom", label: "Custom Month-to-Month" }
];

function formatStaffLabel(user) {
  const displayName = user.displayName?.trim() ?? "";
  const email = user.email?.trim() ?? "";
  if (displayName && email) return `${displayName} (${email})`;
  return displayName || email || user.uid;
}

export default function ReportFilters({
  selectedTypes = [],
  onTypesChange,
  category = "all",
  onCategoryChange,
  actorUid = "all",
  onActorUidChange,
  preset = "month",
  onPresetChange,
  month = "",
  onMonthChange,
  startMonth = "",
  onStartMonthChange,
  endMonth = "",
  onEndMonthChange,
  dateRange = null,
  dateRangeError = null,
  staffUsers = [],
  isStaffLoading = false,
  staffError = null,
  onRetryStaff
}) {
  const isAllOperations = selectedTypes.length === 0;

  const handleToggleType = (type) => {
    if (!onTypesChange) return;
    if (selectedTypes.includes(type)) {
      const remaining = selectedTypes.filter((entry) => entry !== type);
      onTypesChange(remaining);
      return;
    }

    const combined = HISTORY_EVENT_TYPES.filter(
      (entry) => selectedTypes.includes(entry) || entry === type
    );
    onTypesChange(combined.length === HISTORY_EVENT_TYPES.length ? [] : combined);
  };

  const categoryOptions = [
    { value: "all", label: "All Categories" },
    ...inventoryCategoryIds.map((id) => ({
      value: id,
      label: inventoryCategoryConfig[id].title
    }))
  ];

  const userOptions = [
    { value: "all", label: "All Users" },
    ...staffUsers.map((user) => ({
      value: user.uid,
      label: formatStaffLabel(user)
    }))
  ];

  return (
    <section
      aria-label="Report filters"
      className="flex flex-col gap-4 rounded-[14px] border border-line bg-surface-raised p-3 sm:p-4"
    >
      <div className="flex flex-col gap-2">
        <span className="text-[12px] font-bold text-ink">Operation Types</span>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Operation types">
          <Button
            size="sm"
            variant={isAllOperations ? "mint" : "secondary"}
            aria-pressed={isAllOperations}
            onClick={() => onTypesChange?.([])}
          >
            All Operations
          </Button>
          {HISTORY_EVENT_TYPES.map((type) => {
            const isSelected = selectedTypes.includes(type);
            const label = REPORT_TYPE_META[type]?.label ?? type;
            return (
              <Button
                key={type}
                size="sm"
                variant={isSelected ? "mint" : "secondary"}
                aria-pressed={isSelected}
                onClick={() => handleToggleType(type)}
              >
                {label}
              </Button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Select
          label="Category"
          value={category}
          onChange={(event) => onCategoryChange?.(event.target.value)}
          options={categoryOptions}
        />

        <Select
          label="Staff Member"
          value={actorUid}
          onChange={(event) => onActorUidChange?.(event.target.value)}
          options={userOptions}
          disabled={isStaffLoading}
          hint={isStaffLoading ? "Loading staff accounts…" : undefined}
        />

        <Select
          label="Date Range Preset"
          value={preset}
          onChange={(event) => onPresetChange?.(event.target.value)}
          options={PRESET_OPTIONS}
        />

        {preset === "month" ? (
          <Input
            type="month"
            label="Month"
            value={month}
            onChange={(event) => onMonthChange?.(event.target.value)}
          />
        ) : null}

        {preset === "custom" ? (
          <>
            <Input
              type="month"
              label="Start Month"
              value={startMonth}
              onChange={(event) => onStartMonthChange?.(event.target.value)}
              hint={`Max span: ${MAX_REPORT_RANGE_MONTHS} months`}
            />
            <Input
              type="month"
              label="End Month"
              value={endMonth}
              onChange={(event) => onEndMonthChange?.(event.target.value)}
            />
          </>
        ) : null}
      </div>

      {staffError ? (
        <HistoryErrorAlert message={staffError} onRetry={onRetryStaff} />
      ) : null}

      {dateRangeError ? (
        <p
          role="alert"
          className="rounded-[10px] border border-danger/40 bg-dangerSoft px-3 py-2 text-[13px] font-semibold text-danger"
        >
          {dateRangeError}
        </p>
      ) : dateRange ? (
        <p className="text-[12px] text-muted">
          Active window:{" "}
          <span className="font-bold text-ink">{dateRange.label}</span> ({REPORT_TIMEZONE})
        </p>
      ) : null}
    </section>
  );
}
