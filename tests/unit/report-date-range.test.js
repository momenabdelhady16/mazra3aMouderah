import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MAX_REPORT_RANGE_MONTHS,
  REPORT_DATE_PRESETS,
  REPORT_TIMEZONE,
  cairoLocalMidnightToUtcDate,
  formatCairoDateTime,
  getCairoDateParts,
  parseYearMonth,
  resolveReportDateRange
} from "../../src/models/reportDateRange.js";

test("exports documented Cairo timezone, max span, and presets", () => {
  assert.equal(REPORT_TIMEZONE, "Africa/Cairo");
  assert.equal(MAX_REPORT_RANGE_MONTHS, 24);
  assert.deepEqual(REPORT_DATE_PRESETS, ["month", "last30d", "last3m", "last6m", "custom"]);
});

test("cairoLocalMidnightToUtcDate resolves exact UTC+2 winter and UTC+3 summer DST boundaries", () => {
  // Winter (UTC+2)
  assert.equal(
    cairoLocalMidnightToUtcDate(2025, 1, 1).toISOString(),
    "2024-12-31T22:00:00.000Z"
  );
  assert.equal(
    cairoLocalMidnightToUtcDate(2025, 4, 1).toISOString(),
    "2025-03-31T22:00:00.000Z"
  );

  // Summer DST (UTC+3)
  assert.equal(
    cairoLocalMidnightToUtcDate(2025, 5, 1).toISOString(),
    "2025-04-30T21:00:00.000Z"
  );
  assert.equal(
    cairoLocalMidnightToUtcDate(2025, 10, 1).toISOString(),
    "2025-09-30T21:00:00.000Z"
  );

  // Back to Winter (UTC+2)
  assert.equal(
    cairoLocalMidnightToUtcDate(2025, 11, 1).toISOString(),
    "2025-10-31T22:00:00.000Z"
  );
});

test("cairoLocalMidnightToUtcDate handles Egypt spring-forward midnight gap cleanly", () => {
  // In Egypt 2025, DST starts last Friday of April (2025-04-25): 00:00 jumps directly to 01:00+03:00
  const springDay = cairoLocalMidnightToUtcDate(2025, 4, 25);
  assert.equal(springDay.toISOString(), "2025-04-24T22:00:00.000Z");

  const parts = getCairoDateParts(springDay);
  assert.equal(parts.year, 2025);
  assert.equal(parts.month, 4);
  assert.equal(parts.day, 25);

  const oneSecondBefore = getCairoDateParts(new Date(springDay.getTime() - 1000));
  assert.equal(oneSecondBefore.year, 2025);
  assert.equal(oneSecondBefore.month, 4);
  assert.equal(oneSecondBefore.day, 24);
});

test("specific month preset spans exact DST-adjusted durations (719h April, 745h October) and leap years", () => {
  const april = resolveReportDateRange({ preset: "month", month: "2025-04" });
  assert.equal(april.startDate.toISOString(), "2025-03-31T22:00:00.000Z");
  assert.equal(april.endExclusiveDate.toISOString(), "2025-04-30T21:00:00.000Z");
  assert.equal((april.endExclusiveDate - april.startDate) / 3_600_000, 30 * 24 - 1);
  assert.equal(april.monthSpan, 1);
  assert.equal(april.startMonthKey, "2025-04");
  assert.equal(april.endMonthKey, "2025-04");

  const october = resolveReportDateRange({ preset: "month", month: "2025-10" });
  assert.equal(october.startDate.toISOString(), "2025-09-30T21:00:00.000Z");
  assert.equal(october.endExclusiveDate.toISOString(), "2025-10-31T22:00:00.000Z");
  assert.equal((october.endExclusiveDate - october.startDate) / 3_600_000, 31 * 24 + 1);

  const leapFeb = resolveReportDateRange({ preset: "month", month: "2024-02" });
  assert.equal((leapFeb.endExclusiveDate - leapFeb.startDate) / 3_600_000, 29 * 24);

  const nonLeapFeb = resolveReportDateRange({ preset: "month", month: "2025-02" });
  assert.equal((nonLeapFeb.endExclusiveDate - nonLeapFeb.startDate) / 3_600_000, 28 * 24);

  // Defaults to current Cairo month when month is omitted
  const defaultMonth = resolveReportDateRange({
    preset: "month",
    now: new Date("2025-04-30T21:30:00.000Z") // Already May 1 00:30 in Africa/Cairo (UTC+3)
  });
  assert.equal(defaultMonth.startMonthKey, "2025-05");
  assert.equal(defaultMonth.startDate.toISOString(), "2025-04-30T21:00:00.000Z");
});

test("last30d preset aligns to Cairo calendar day including UTC-vs-Cairo date rollover and DST", () => {
  // 2025-05-01T21:30:00.000Z is 2025-05-02 00:30 in Africa/Cairo (UTC+3)
  // 30 inclusive Cairo days ending 2025-05-02 => 2025-04-03 (UTC+2) through 2025-05-03 (UTC+3 exclusive)
  const range = resolveReportDateRange({
    preset: "last30d",
    now: new Date("2025-05-01T21:30:00.000Z")
  });
  assert.equal(range.startDate.toISOString(), "2025-04-02T22:00:00.000Z");
  assert.equal(range.endExclusiveDate.toISOString(), "2025-05-02T21:00:00.000Z");
  assert.equal((range.endExclusiveDate - range.startDate) / 3_600_000, 30 * 24 - 1);
  assert.equal(range.startMonthKey, "2025-04");
  assert.equal(range.endMonthKey, "2025-05");
});

test("last3m and last6m presets cross year boundaries cleanly", () => {
  const now = new Date("2026-01-15T10:00:00.000Z");

  const last3m = resolveReportDateRange({ preset: "last3m", now });
  assert.equal(last3m.startMonthKey, "2025-11");
  assert.equal(last3m.endMonthKey, "2026-01");
  assert.equal(last3m.monthSpan, 3);
  assert.equal(last3m.startDate.toISOString(), "2025-10-31T22:00:00.000Z");
  assert.equal(last3m.endExclusiveDate.toISOString(), "2026-01-31T22:00:00.000Z");

  const last6m = resolveReportDateRange({ preset: "last6m", now });
  assert.equal(last6m.startMonthKey, "2025-08");
  assert.equal(last6m.endMonthKey, "2026-01");
  assert.equal(last6m.monthSpan, 6);
  // August 2025 is summer DST (UTC+3), Feb 2026 is winter (UTC+2)
  assert.equal(last6m.startDate.toISOString(), "2025-07-31T21:00:00.000Z");
  assert.equal(last6m.endExclusiveDate.toISOString(), "2026-01-31T22:00:00.000Z");
});

test("custom month-to-month validates ordering and 24-month inclusive ceiling", () => {
  const single = resolveReportDateRange({
    preset: "custom",
    startMonth: "2025-06",
    endMonth: "2025-06"
  });
  assert.equal(single.monthSpan, 1);
  assert.equal(single.startDate.toISOString(), "2025-05-31T21:00:00.000Z");
  assert.equal(single.endExclusiveDate.toISOString(), "2025-06-30T21:00:00.000Z");

  const maxSpan = resolveReportDateRange({
    preset: "custom",
    startMonth: "2024-01",
    endMonth: "2025-12"
  });
  assert.equal(maxSpan.monthSpan, 24);

  // 25 months rejected
  assert.throws(
    () =>
      resolveReportDateRange({
        preset: "custom",
        startMonth: "2024-01",
        endMonth: "2026-01"
      }),
    { code: "inventory/invalid-date-range" }
  );

  // Reversed range rejected
  assert.throws(
    () =>
      resolveReportDateRange({
        preset: "custom",
        startMonth: "2025-06",
        endMonth: "2025-05"
      }),
    { code: "inventory/invalid-date-range" }
  );
});

test("invalid dates, month strings, and presets throw inventory/invalid-date-range", () => {
  for (const bad of ["", "2025-00", "2025-13", "25-01", "2025-1", "1969-12", null, 202501]) {
    assert.throws(() => parseYearMonth(bad), { code: "inventory/invalid-date-range" });
  }

  for (const [y, m, d] of [
    [2025, 2, 29],
    [2025, 4, 31],
    [2025, 13, 1],
    [1969, 1, 1],
    [2025, 1, 0]
  ]) {
    assert.throws(() => cairoLocalMidnightToUtcDate(y, m, d), {
      code: "inventory/invalid-date-range"
    });
  }

  assert.throws(() => resolveReportDateRange({ preset: "last12m" }), {
    code: "inventory/invalid-date-range"
  });
  assert.throws(() => getCairoDateParts(new Date("invalid")), {
    code: "inventory/invalid-date-range"
  });
});

test("formatCairoDateTime formats Date and Timestamp-like inputs and handles empty safely", () => {
  const fromDate = formatCairoDateTime(new Date("2025-05-01T09:15:00.000Z"));
  assert.match(fromDate, /2025/);
  assert.match(fromDate, /12:15/);

  const fromTimestampLike = formatCairoDateTime({
    toDate: () => new Date("2025-01-10T10:00:00.000Z")
  });
  assert.match(fromTimestampLike, /12:00/);

  const fromRawSeconds = formatCairoDateTime({
    seconds: Math.floor(Date.parse("2025-01-10T10:00:00.000Z") / 1000),
    nanoseconds: 0
  });
  assert.equal(fromRawSeconds, fromTimestampLike);
  assert.equal(formatCairoDateTime(null), "—");
});
