import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MAX_STOCKTAKE_BATCH_SIZE,
  STOCKTAKE_CONCURRENCY_LIMIT,
  validateStocktakeBatchInput
} from "../../src/services/inventoryCommands.js";

function makeRow(index = 1, overrides = {}) {
  return {
    itemId: `type-${index}::strain-${index}`,
    expectedLastEventId: `20261209T120000Z_row${String(index).padStart(5, "0")}`,
    expectedQuantity: 10,
    expectedUnit: "kg",
    actualQuantity: 12.5,
    ...overrides
  };
}

test("stocktake exports documented batch ceiling and concurrency pool constants", () => {
  assert.equal(MAX_STOCKTAKE_BATCH_SIZE, 100);
  assert.equal(STOCKTAKE_CONCURRENCY_LIMIT, 10);
});

test("validateStocktakeBatchInput accepts 1-row and 100-row batches, filters unchanged rows, and resolves reasons", () => {
  const single = validateStocktakeBatchInput({
    category: "seeds",
    reason: "  Monthly   count  ",
    rows: [
      makeRow(1, { expectedQuantity: 0.1, actualQuantity: 0.3 }),
      makeRow(2, { expectedQuantity: 5, actualQuantity: 5 }),
      makeRow(3, {
        expectedQuantity: 0.3,
        actualQuantity: undefined,
        quantity: 0,
        reason: "  Damaged   stock  "
      })
    ]
  });

  assert.equal(single.category, "seeds");
  assert.equal(single.rows.length, 2);
  assert.equal(single.rows[0].itemId, "type-1::strain-1");
  assert.equal(single.rows[0].delta, 0.2);
  assert.equal(single.rows[0].reason, "Monthly count");
  assert.equal(single.rows[1].itemId, "type-3::strain-3");
  assert.equal(single.rows[1].actualQuantity, 0);
  assert.equal(single.rows[1].delta, -0.3);
  assert.equal(single.rows[1].reason, "Damaged stock");

  const rowsAtCap = [
    ...Array.from({ length: 100 }, (_, i) =>
      makeRow(i + 1, { expectedUnit: "seedling", expectedQuantity: 10, actualQuantity: 11 })
    ),
    ...Array.from({ length: 5 }, (_, i) =>
      makeRow(200 + i, { expectedUnit: "seedling", expectedQuantity: 4, actualQuantity: 4 })
    )
  ];

  const atCap = validateStocktakeBatchInput({
    category: "seedlings",
    reason: "End of week count",
    rows: rowsAtCap
  });
  assert.equal(atCap.category, "seedlings");
  assert.equal(atCap.rows.length, 100);
});

test("validateStocktakeBatchInput rejects > 100 changed rows with inventory/stocktake-batch-limit-exceeded", () => {
  const rows = Array.from({ length: 101 }, (_, i) => makeRow(i + 1));

  assert.throws(
    () =>
      validateStocktakeBatchInput({
        category: "seeds",
        reason: "Too many rows",
        rows
      }),
    error => {
      assert.equal(error.code, "inventory/stocktake-batch-limit-exceeded");
      assert.equal(error.details?.limit, 100);
      assert.equal(error.details?.count, 101);
      return true;
    }
  );
});

test("validateStocktakeBatchInput rejects empty, non-array, and all-unchanged batches", () => {
  for (const rows of [undefined, null, "bad", []]) {
    assert.throws(
      () => validateStocktakeBatchInput({ category: "seeds", reason: "Count", rows }),
      { code: "inventory/stocktake-no-changes" }
    );
  }

  assert.throws(
    () =>
      validateStocktakeBatchInput({
        category: "seeds",
        reason: "Count",
        rows: [
          makeRow(1, { expectedQuantity: 0.3, actualQuantity: 0.1 + 0.2 }),
          makeRow(2, { expectedQuantity: 7, actualQuantity: 7 })
        ]
      }),
    { code: "inventory/stocktake-no-changes" }
  );
});

test("validateStocktakeBatchInput rejects unknown category and duplicate itemIds", () => {
  assert.throws(
    () =>
      validateStocktakeBatchInput({
        category: "not_a_category",
        reason: "Count",
        rows: [makeRow(1)]
      }),
    { code: "inventory/type-not-found" }
  );

  assert.throws(
    () =>
      validateStocktakeBatchInput({
        category: "seeds",
        reason: "Count",
        rows: [
          makeRow(1, { expectedQuantity: 5, actualQuantity: 5 }),
          makeRow(1, { expectedQuantity: 5, actualQuantity: 6 })
        ]
      }),
    error => {
      assert.equal(error.code, "inventory/duplicate-item");
      assert.ok(error.details?.rowErrors?.some(e => e.index === 1 && e.field === "itemId"));
      return true;
    }
  );
});

test("validateStocktakeBatchInput enforces 0..1e9 bounds and locked unit step rules", () => {
  for (const badQty of [-0.01, -1, 1_000_000_000.01, Number.NaN, Number.POSITIVE_INFINITY, "5", null]) {
    assert.throws(
      () =>
        validateStocktakeBatchInput({
          category: "seeds",
          reason: "Count",
          rows: [makeRow(1, { actualQuantity: badQty })]
        }),
      { code: "inventory/invalid-quantity" }
    );
  }

  for (const [category, unit] of [
    ["seedlings", "seedling"],
    ["medicines", "pack"],
    ["equipment", "eq"],
    ["agricultural_supplies", "piece"]
  ]) {
    assert.throws(
      () =>
        validateStocktakeBatchInput({
          category,
          reason: "Count",
          rows: [makeRow(1, { expectedUnit: unit, expectedQuantity: 5, actualQuantity: 4.5 })]
        }),
      { code: "inventory/invalid-quantity" }
    );
  }

  for (const [category, unit] of [
    ["seeds", "kg"],
    ["medicines", "g"],
    ["fertilizers", "l"]
  ]) {
    assert.throws(
      () =>
        validateStocktakeBatchInput({
          category,
          reason: "Count",
          rows: [makeRow(1, { expectedUnit: unit, expectedQuantity: 5, actualQuantity: 5.125 })]
        }),
      { code: "inventory/invalid-quantity" }
    );
  }

  assert.throws(
    () =>
      validateStocktakeBatchInput({
        category: "seeds",
        reason: "Count",
        rows: [makeRow(1, { expectedUnit: "l" })]
      }),
    { code: "inventory/unit-not-allowed" }
  );
});

test("validateStocktakeBatchInput rejects forbidden unit, cost, and minimumQuantity keys upfront", () => {
  for (const [field, value] of [
    ["unit", "l"],
    ["unit", "g"],
    ["cost", 99],
    ["minimumQuantity", 1]
  ]) {
    assert.throws(
      () =>
        validateStocktakeBatchInput({
          category: "medicines",
          reason: "Count",
          rows: [
            makeRow(1, {
              expectedUnit: "g",
              expectedQuantity: 10,
              actualQuantity: 9,
              [field]: value
            })
          ]
        }),
      error => {
        assert.equal(error.code, "inventory/field-not-editable");
        assert.ok(error.details?.rowErrors?.some(e => e.field === field));
        return true;
      }
    );
  }

  assert.throws(
    () =>
      validateStocktakeBatchInput({
        category: "medicines",
        reason: "Count",
        rows: [
          makeRow(1, { expectedUnit: "g", expectedQuantity: 10, actualQuantity: 10, unit: "l" }),
          makeRow(2, { expectedUnit: "g", expectedQuantity: 10, actualQuantity: 8 })
        ]
      }),
    { code: "inventory/field-not-editable" }
  );
});

test("validateStocktakeBatchInput enforces mandatory trimmed reason (1..500 chars) and supports per-row overrides", () => {
  for (const badReason of ["", "   ", "a".repeat(501), 123]) {
    assert.throws(
      () =>
        validateStocktakeBatchInput({
          category: "seeds",
          reason: badReason,
          rows: [makeRow(1)]
        }),
      { code: "inventory/invalid-reason" }
    );
  }

  const overrideOnly = validateStocktakeBatchInput({
    category: "seeds",
    reason: "",
    rows: [makeRow(1, { reason: "Shelf audit" })]
  });
  assert.equal(overrideOnly.rows[0].reason, "Shelf audit");

  const fallback = validateStocktakeBatchInput({
    category: "seeds",
    reason: "Global count",
    rows: [makeRow(1, { reason: "   " })]
  });
  assert.equal(fallback.rows[0].reason, "Global count");

  assert.throws(
    () =>
      validateStocktakeBatchInput({
        category: "seeds",
        reason: "Valid global",
        rows: [makeRow(1, { reason: "x".repeat(501) })]
      }),
    { code: "inventory/invalid-reason" }
  );
});

test("validateStocktakeBatchInput requires expectedLastEventId and aggregates multi-row errors upfront", () => {
  assert.throws(
    () =>
      validateStocktakeBatchInput({
        category: "seeds",
        reason: "Count",
        rows: [makeRow(1, { expectedLastEventId: "   " })]
      }),
    { code: "inventory/expected-last-event-id-required" }
  );

  assert.throws(
    () =>
      validateStocktakeBatchInput({
        category: "seedlings",
        reason: "Count",
        rows: [
          makeRow(1, { expectedUnit: "seedling", expectedQuantity: 10, actualQuantity: 9 }),
          makeRow(2, { expectedUnit: "seedling", expectedQuantity: 10, actualQuantity: 8.5 }),
          makeRow(3, { expectedUnit: "seedling", expectedQuantity: 10, actualQuantity: 7, expectedLastEventId: "" })
        ]
      }),
    error => {
      assert.equal(error.code, "inventory/stocktake-invalid");
      assert.equal(error.details?.rowErrors?.length, 2);
      assert.ok(error.details.rowErrors.some(e => e.index === 1 && e.code === "inventory/invalid-quantity"));
      assert.ok(error.details.rowErrors.some(e => e.index === 2 && e.code === "inventory/expected-last-event-id-required"));
      return true;
    }
  );
});
