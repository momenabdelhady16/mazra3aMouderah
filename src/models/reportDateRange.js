import { InventoryModelError } from "./inventoryModel.js";

export const REPORT_TIMEZONE = "Africa/Cairo";
export const MAX_REPORT_RANGE_MONTHS = 24;
export const REPORT_DATE_PRESETS = Object.freeze([
  "month",
  "last30d",
  "last3m",
  "last6m",
  "custom"
]);

const YEAR_MONTH_PATTERN = /^(\d{4})-(\d{2})$/;
const MIN_YEAR = 1970;
const MAX_YEAR = 9999;

const CAIRO_PARTS_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: REPORT_TIMEZONE,
  hour12: false,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit"
});

const CAIRO_DISPLAY_FORMATTER = new Intl.DateTimeFormat("en-GB", {
  timeZone: REPORT_TIMEZONE,
  dateStyle: "medium",
  timeStyle: "short"
});

const CAIRO_MONTH_LABEL_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: REPORT_TIMEZONE,
  month: "long",
  year: "numeric"
});

function invalidDateRangeError() {
  return new InventoryModelError("inventory/invalid-date-range");
}

function toValidDate(value) {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  let candidate = null;
  if (value instanceof Date) {
    candidate = value;
  } else if (typeof value?.toDate === "function") {
    candidate = value.toDate();
  } else if (
    typeof value === "object" &&
    typeof value.seconds === "number" &&
    Number.isFinite(value.seconds)
  ) {
    const nanos =
      typeof value.nanoseconds === "number" && Number.isFinite(value.nanoseconds)
        ? value.nanoseconds
        : 0;
    candidate = new Date(value.seconds * 1000 + Math.trunc(nanos / 1_000_000));
  } else if (typeof value === "number" || typeof value === "string") {
    candidate = new Date(value);
  }

  if (!(candidate instanceof Date) || !Number.isFinite(candidate.getTime())) {
    return null;
  }

  return candidate;
}

function compareYmd(a, b) {
  const aKey = a.year * 10000 + a.month * 100 + a.day;
  const bKey = b.year * 10000 + b.month * 100 + b.day;
  return aKey - bKey;
}

function assertValidCalendarDate(year, month, day) {
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    year < MIN_YEAR ||
    year > MAX_YEAR ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    throw invalidDateRangeError();
  }

  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() + 1 !== month ||
    probe.getUTCDate() !== day
  ) {
    throw invalidDateRangeError();
  }
}

function formatMonthKey(year, month) {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}`;
}

function formatYmd(year, month, day) {
  return `${formatMonthKey(year, month)}-${String(day).padStart(2, "0")}`;
}

function shiftYearMonth(year, month, deltaMonths) {
  const totalMonths = year * 12 + (month - 1) + deltaMonths;
  return {
    year: Math.floor(totalMonths / 12),
    month: (totalMonths % 12) + 1
  };
}

export function getCairoDateParts(date = new Date()) {
  const validDate = date instanceof Date && Number.isFinite(date.getTime()) ? date : toValidDate(date);
  if (!validDate) {
    throw invalidDateRangeError();
  }

  const parts = CAIRO_PARTS_FORMATTER.formatToParts(validDate);
  const values = {};
  for (const part of parts) {
    if (part.type !== "literal") {
      values[part.type] = Number(part.value);
    }
  }

  const hour = values.hour === 24 ? 0 : values.hour;
  return {
    year: values.year,
    month: values.month,
    day: values.day,
    hour,
    minute: values.minute,
    second: values.second
  };
}

export function cairoLocalMidnightToUtcDate(year, month, day) {
  assertValidCalendarDate(year, month, day);

  const targetWallMs = Date.UTC(year, month - 1, day, 0, 0, 0, 0);
  const targetYmd = { year, month, day };
  let candidateMs = targetWallMs;

  for (let i = 0; i < 4; i += 1) {
    const parts = getCairoDateParts(new Date(candidateMs));
    const observedWallMs = Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute,
      parts.second,
      0
    );
    const diffMs = observedWallMs - targetWallMs;
    if (diffMs === 0) {
      // Check if a backward DST fold caused an earlier occurrence of 00:00:00 on the same local date.
      const earlierProbeMs = candidateMs - 3_600_000;
      const earlierParts = getCairoDateParts(new Date(earlierProbeMs));
      if (
        compareYmd(earlierParts, targetYmd) === 0 &&
        earlierParts.hour === 0 &&
        earlierParts.minute === 0 &&
        earlierParts.second === 0
      ) {
        return new Date(earlierProbeMs);
      }
      return new Date(candidateMs);
    }
    candidateMs -= diffMs;
  }

  // Spring-forward midnight gap: find the first valid UTC second belonging to targetYmd in Africa/Cairo.
  let loSec = Math.floor((targetWallMs - 14 * 3_600_000) / 1000);
  let hiSec = Math.ceil((targetWallMs + 14 * 3_600_000) / 1000);
  while (loSec < hiSec) {
    const midSec = Math.floor((loSec + hiSec) / 2);
    const midParts = getCairoDateParts(new Date(midSec * 1000));
    if (compareYmd(midParts, targetYmd) >= 0) {
      hiSec = midSec;
    } else {
      loSec = midSec + 1;
    }
  }

  const resolvedDate = new Date(loSec * 1000);
  const resolvedParts = getCairoDateParts(resolvedDate);
  if (compareYmd(resolvedParts, targetYmd) !== 0) {
    throw invalidDateRangeError();
  }
  return resolvedDate;
}

export function parseYearMonth(value) {
  if (typeof value !== "string") {
    throw invalidDateRangeError();
  }

  const match = YEAR_MONTH_PATTERN.exec(value);
  if (!match) {
    throw invalidDateRangeError();
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    year < MIN_YEAR ||
    year > MAX_YEAR ||
    month < 1 ||
    month > 12
  ) {
    throw invalidDateRangeError();
  }

  return { year, month };
}

export function formatCairoDateTime(value) {
  const validDate = toValidDate(value);
  if (!validDate) return "—";
  return CAIRO_DISPLAY_FORMATTER.format(validDate);
}

export function resolveReportDateRange({
  preset = "month",
  month,
  startMonth,
  endMonth,
  now = new Date()
} = {}) {
  if (!REPORT_DATE_PRESETS.includes(preset)) {
    throw invalidDateRangeError();
  }

  const nowParts = getCairoDateParts(now);

  if (preset === "month") {
    const target =
      month !== undefined && month !== null && month !== ""
        ? parseYearMonth(month)
        : { year: nowParts.year, month: nowParts.month };
    const next = shiftYearMonth(target.year, target.month, 1);
    const startDate = cairoLocalMidnightToUtcDate(target.year, target.month, 1);
    const endExclusiveDate = cairoLocalMidnightToUtcDate(next.year, next.month, 1);
    const monthKey = formatMonthKey(target.year, target.month);

    return {
      preset,
      timeZone: REPORT_TIMEZONE,
      startDate,
      endExclusiveDate,
      startMonthKey: monthKey,
      endMonthKey: monthKey,
      monthSpan: 1,
      label: CAIRO_MONTH_LABEL_FORMATTER.format(startDate)
    };
  }

  if (preset === "last30d") {
    const startCal = new Date(Date.UTC(nowParts.year, nowParts.month - 1, nowParts.day - 29));
    const endCal = new Date(Date.UTC(nowParts.year, nowParts.month - 1, nowParts.day + 1));

    const startYear = startCal.getUTCFullYear();
    const startMonthNum = startCal.getUTCMonth() + 1;
    const startDay = startCal.getUTCDate();

    const startDate = cairoLocalMidnightToUtcDate(startYear, startMonthNum, startDay);
    const endExclusiveDate = cairoLocalMidnightToUtcDate(
      endCal.getUTCFullYear(),
      endCal.getUTCMonth() + 1,
      endCal.getUTCDate()
    );
    const monthSpan =
      (nowParts.year - startYear) * 12 + (nowParts.month - startMonthNum) + 1;

    return {
      preset,
      timeZone: REPORT_TIMEZONE,
      startDate,
      endExclusiveDate,
      startMonthKey: formatMonthKey(startYear, startMonthNum),
      endMonthKey: formatMonthKey(nowParts.year, nowParts.month),
      monthSpan,
      label: `Last 30 Days (${formatYmd(startYear, startMonthNum, startDay)} – ${formatYmd(
        nowParts.year,
        nowParts.month,
        nowParts.day
      )})`
    };
  }

  if (preset === "last3m" || preset === "last6m") {
    const span = preset === "last3m" ? 3 : 6;
    const startYm = shiftYearMonth(nowParts.year, nowParts.month, -(span - 1));
    const nextYm = shiftYearMonth(nowParts.year, nowParts.month, 1);
    const startDate = cairoLocalMidnightToUtcDate(startYm.year, startYm.month, 1);
    const endExclusiveDate = cairoLocalMidnightToUtcDate(nextYm.year, nextYm.month, 1);
    const startMonthKey = formatMonthKey(startYm.year, startYm.month);
    const endMonthKey = formatMonthKey(nowParts.year, nowParts.month);

    return {
      preset,
      timeZone: REPORT_TIMEZONE,
      startDate,
      endExclusiveDate,
      startMonthKey,
      endMonthKey,
      monthSpan: span,
      label: `Last ${span} Months (${startMonthKey} – ${endMonthKey})`
    };
  }

  // Custom Month-to-Month
  const startYm = parseYearMonth(startMonth);
  const endYm = parseYearMonth(endMonth);
  const monthSpan = (endYm.year - startYm.year) * 12 + (endYm.month - startYm.month) + 1;

  if (monthSpan < 1 || monthSpan > MAX_REPORT_RANGE_MONTHS) {
    throw invalidDateRangeError();
  }

  const nextYm = shiftYearMonth(endYm.year, endYm.month, 1);
  const startDate = cairoLocalMidnightToUtcDate(startYm.year, startYm.month, 1);
  const endExclusiveDate = cairoLocalMidnightToUtcDate(nextYm.year, nextYm.month, 1);
  const startMonthKey = formatMonthKey(startYm.year, startYm.month);
  const endMonthKey = formatMonthKey(endYm.year, endYm.month);

  return {
    preset,
    timeZone: REPORT_TIMEZONE,
    startDate,
    endExclusiveDate,
    startMonthKey,
    endMonthKey,
    monthSpan,
    label:
      startMonthKey === endMonthKey
        ? CAIRO_MONTH_LABEL_FORMATTER.format(startDate)
        : `${startMonthKey} – ${endMonthKey}`
  };
}
