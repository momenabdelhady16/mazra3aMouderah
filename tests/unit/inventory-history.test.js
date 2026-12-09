import test from "node:test";
import assert from "node:assert/strict";

import {
  HISTORY_EVENT_TYPES,
  HISTORY_BASE_FIELDS,
  HISTORY_EVENT_ALLOWED_FIELDS,
  generateSortableEventId,
  buildDeleteEventId,
  buildHistoryEvent
} from "../../src/models/inventoryHistoryModel.js";
import { InventoryModelError } from "../../src/models/inventoryModel.js";

const BASE_INPUT = {
  category: "seeds",
  itemId: "tomato::roma",
  itemLabel: "Tomato \u2014 Roma",
  unit: "kg",
  actorUid: "uid-1",
  actorName: "Alice",
  occurredAt: new Date("2026-12-09T01:15:30Z")
};

function baseInput(type, overrides = {}) {
  return { ...BASE_INPUT, type, ...overrides };
}

function sortedKeys(object) {
  return Object.keys(object).sort();
}

function throwsCode(fn, code) {
  assert.throws(
    fn,
    (error) => {
      assert.equal(error instanceof InventoryModelError, true);
      assert.equal(error.code, code);
      return true;
    }
  );
}

const BASE_KEYS = [
  "category",
  "itemId",
  "itemLabel",
  "unit",
  "type",
  "actorUid",
  "actorName",
  "occurredAt"
];

test("HISTORY_EVENT_TYPES lists the six event types in canonical order", () => {
  assert.deepEqual(HISTORY_EVENT_TYPES, [
    "purchase",
    "restock",
    "dispense",
    "edit",
    "stocktake",
    "delete"
  ]);
});

test("HISTORY_BASE_FIELDS lists the common header fields", () => {
  assert.deepEqual(HISTORY_BASE_FIELDS, BASE_KEYS);
});

test("HISTORY_EVENT_ALLOWED_FIELDS covers base plus every payload field", () => {
  for (const field of [
    ...BASE_KEYS,
    "before",
    "after",
    "quantityAdded",
    "quantityDispensed",
    "unitCost",
    "movementTotal",
    "delta",
    "reason",
    "stocktakeSessionId",
    "deletedQuantity",
    "itemSnapshot"
  ]) {
    assert.equal(HISTORY_EVENT_ALLOWED_FIELDS.includes(field), true, `missing ${field}`);
  }
});

test("generateSortableEventId produces the documented sortable 25-char format", () => {
  const id = generateSortableEventId(new Date("2026-12-09T01:15:30.999Z"));
  assert.match(id, /^[0-9]{8}T[0-9]{6}Z_[a-z0-9]{8}$/);
  assert.equal(id.length, 25);
  assert.equal(id.startsWith("20261209T011530Z_"), true);
});

test("generateSortableEventId accepts date strings and Date instances", () => {
  assert.equal(
    generateSortableEventId("2026-12-09T01:15:30Z").startsWith("20261209T011530Z_"),
    true
  );
  assert.equal(
    generateSortableEventId(new Date("2027-01-02T03:04:05Z")).startsWith("20270102T030405Z_"),
    true
  );
});

test("generateSortableEventId is unique across many calls", () => {
  const ids = new Set();
  for (let index = 0; index < 200; index += 1) {
    ids.add(generateSortableEventId(new Date("2026-12-09T01:15:30Z")));
  }
  assert.equal(ids.size, 200);
});

test("generateSortableEventId rejects invalid dates", () => {
  throwsCode(() => generateSortableEventId(new Date("not-a-date")), "inventory/history-event-id-invalid");
  throwsCode(() => generateSortableEventId("not-a-date"), "inventory/history-event-id-invalid");
  throwsCode(() => generateSortableEventId(new Date(Number.NaN)), "inventory/history-event-id-invalid");
});

test("buildDeleteEventId is deterministic and prefixes del_", () => {
  const lastEventId = "20261209T011530Z_k9m4p2x7";
  const first = buildDeleteEventId(lastEventId);
  const second = buildDeleteEventId(lastEventId);
  assert.equal(first, second);
  assert.equal(first, `del_${lastEventId}`);
});

test("buildDeleteEventId rejects empty, whitespace and non-string ids", () => {
  throwsCode(() => buildDeleteEventId(""), "inventory/history-delete-event-id-invalid");
  throwsCode(() => buildDeleteEventId("   "), "inventory/history-delete-event-id-invalid");
  throwsCode(() => buildDeleteEventId(null), "inventory/history-delete-event-id-invalid");
  throwsCode(() => buildDeleteEventId(undefined), "inventory/history-delete-event-id-invalid");
  throwsCode(() => buildDeleteEventId(123), "inventory/history-delete-event-id-invalid");
});

test("buildDeleteEventId rejects ids containing a path separator", () => {
  throwsCode(() => buildDeleteEventId("a/b"), "inventory/history-delete-event-id-invalid");
  throwsCode(() => buildDeleteEventId("/"), "inventory/history-delete-event-id-invalid");
});

test("buildDeleteEventId enforces the 1,500-byte ceiling", () => {
  const atLimit = "a".repeat(1496);
  assert.equal(buildDeleteEventId(atLimit), `del_${atLimit}`);
  assert.equal(buildDeleteEventId(atLimit).length, 1500);
  throwsCode(
    () => buildDeleteEventId("a".repeat(1497)),
    "inventory/history-delete-event-id-invalid"
  );
});

test("buildHistoryEvent rejects non-object input and invalid envelope fields", () => {
  throwsCode(() => buildHistoryEvent(null), "inventory/history-event-field-required");
  throwsCode(() => buildHistoryEvent("nope"), "inventory/history-event-field-required");
  throwsCode(() => buildHistoryEvent(baseInput("sale")), "inventory/history-event-type-invalid");
  throwsCode(() => buildHistoryEvent(baseInput("purchase", { category: "unknown" })), "inventory/history-event-field-invalid");
  throwsCode(() => buildHistoryEvent(baseInput("purchase", { unit: "l" })), "inventory/history-event-field-invalid");
  throwsCode(() => buildHistoryEvent(baseInput("purchase", { actorName: "   " })), "inventory/history-event-field-required");
  throwsCode(() => buildHistoryEvent(baseInput("purchase", { itemLabel: "" })), "inventory/history-event-field-required");
  throwsCode(
    () => buildHistoryEvent(baseInput("purchase", { itemLabel: "a".repeat(401) })),
    "inventory/history-event-field-too-long"
  );
  throwsCode(
    () => buildHistoryEvent(baseInput("purchase", { itemId: "a".repeat(1501) })),
    "inventory/history-event-field-too-long"
  );
  throwsCode(
    () => buildHistoryEvent(baseInput("purchase", { actorName: "a".repeat(121) })),
    "inventory/history-event-field-too-long"
  );
});

test("buildHistoryEvent requires occurredAt", () => {
  const input = baseInput("purchase", { quantityAdded: 1, unitCost: 1 });
  delete input.occurredAt;
  throwsCode(() => buildHistoryEvent(input), "inventory/history-event-field-required");

  const nullInput = baseInput("purchase", { occurredAt: null, quantityAdded: 1, unitCost: 1 });
  throwsCode(() => buildHistoryEvent(nullInput), "inventory/history-event-field-required");
});

test("buildHistoryEvent produces a purchase event with exact keys and math", () => {
  const event = buildHistoryEvent(baseInput("purchase", { quantityAdded: 1.25, unitCost: 10.25 }));

  assert.deepEqual(sortedKeys(event), [
    ...BASE_KEYS,
    "after",
    "movementTotal",
    "quantityAdded",
    "unitCost"
  ].sort());
  assert.equal(event.type, "purchase");
  assert.equal(event.quantityAdded, 1.25);
  assert.equal(event.unitCost, 10.25);
  assert.equal(event.movementTotal, 12.81);
  assert.equal(event.after, 1.25);
});

test("buildHistoryEvent purchase enforces positive quantity and cost rules", () => {
  throwsCode(
    () => buildHistoryEvent(baseInput("purchase", { quantityAdded: 0, unitCost: 1 })),
    "inventory/history-event-number-out-of-range"
  );
  throwsCode(
    () => buildHistoryEvent(baseInput("purchase", { quantityAdded: -1, unitCost: 1 })),
    "inventory/history-event-number-out-of-range"
  );
  throwsCode(
    () => buildHistoryEvent(baseInput("purchase", { quantityAdded: 1, unitCost: -1 })),
    "inventory/history-event-number-out-of-range"
  );
  throwsCode(
    () => buildHistoryEvent(baseInput("purchase", { quantityAdded: 1, unitCost: 1.234 })),
    "inventory/history-event-number-invalid"
  );
  throwsCode(
    () => buildHistoryEvent(baseInput("purchase", { quantityAdded: 1_000_000_001, unitCost: 1 })),
    "inventory/history-event-number-out-of-range"
  );
  throwsCode(
    () => buildHistoryEvent(baseInput("purchase", { quantityAdded: 1_000_000_000, unitCost: 2 })),
    "inventory/history-event-number-out-of-range"
  );
});

test("buildHistoryEvent produces a restock event with exact keys and math", () => {
  const event = buildHistoryEvent(baseInput("restock", {
    before: 5,
    quantityAdded: 1.25,
    unitCost: 10.25
  }));

  assert.deepEqual(sortedKeys(event), [
    ...BASE_KEYS,
    "before",
    "quantityAdded",
    "after",
    "unitCost",
    "movementTotal"
  ].sort());
  assert.equal(event.before, 5);
  assert.equal(event.quantityAdded, 1.25);
  assert.equal(event.after, 6.25);
  assert.equal(event.unitCost, 10.25);
  assert.equal(event.movementTotal, 12.81);
});

test("buildHistoryEvent restock rejects invalid before/after bounds", () => {
  throwsCode(
    () => buildHistoryEvent(baseInput("restock", { before: -1, quantityAdded: 1, unitCost: 1 })),
    "inventory/history-event-number-out-of-range"
  );
  throwsCode(
    () => buildHistoryEvent(baseInput("restock", {
      before: 1_000_000_000,
      quantityAdded: 1,
      unitCost: 1
    })),
    "inventory/history-event-number-out-of-range"
  );
});

test("buildHistoryEvent produces a dispense event with exact keys and math", () => {
  const event = buildHistoryEvent(baseInput("dispense", {
    before: 5,
    quantityDispensed: 1.25
  }));

  assert.deepEqual(sortedKeys(event), [
    ...BASE_KEYS,
    "before",
    "quantityDispensed",
    "after"
  ].sort());
  assert.equal(event.before, 5);
  assert.equal(event.quantityDispensed, 1.25);
  assert.equal(event.after, 3.75);
});

test("buildHistoryEvent dispense rejects over-dispense and non-positive amounts", () => {
  throwsCode(
    () => buildHistoryEvent(baseInput("dispense", { before: 5, quantityDispensed: 6 })),
    "inventory/history-event-number-out-of-range"
  );
  throwsCode(
    () => buildHistoryEvent(baseInput("dispense", { before: 5, quantityDispensed: 0 })),
    "inventory/history-event-number-out-of-range"
  );
  throwsCode(
    () => buildHistoryEvent(baseInput("dispense", { before: 5, quantityDispensed: -1 })),
    "inventory/history-event-number-out-of-range"
  );
});

test("buildHistoryEvent produces an edit event with 4-key before/after maps", () => {
  const event = buildHistoryEvent(baseInput("edit", {
    before: { quantity: 5, cost: 10.25, minimumQuantity: 0, unit: "kg" },
    after: { quantity: 6, cost: 10.25, minimumQuantity: 1, unit: "kg" },
    reason: "  correction  "
  }));

  assert.deepEqual(sortedKeys(event), [
    ...BASE_KEYS,
    "before",
    "after",
    "reason"
  ].sort());
  assert.deepEqual(sortedKeys(event.before), ["quantity", "cost", "minimumQuantity", "unit"].sort());
  assert.deepEqual(sortedKeys(event.after), ["quantity", "cost", "minimumQuantity", "unit"].sort());
  assert.deepEqual(event.before, { quantity: 5, cost: 10.25, minimumQuantity: 0, unit: "kg" });
  assert.deepEqual(event.after, { quantity: 6, cost: 10.25, minimumQuantity: 1, unit: "kg" });
  assert.equal(event.reason, "correction");
  assert.equal(event.unit, "kg");
});

test("buildHistoryEvent edit rejects no-op edits", () => {
  const map = { quantity: 5, cost: 10.25, minimumQuantity: 0, unit: "kg" };
  throwsCode(
    () => buildHistoryEvent(baseInput("edit", { before: map, after: { ...map }, reason: "same" })),
    "inventory/history-event-field-invalid"
  );
});

test("buildHistoryEvent edit rejects missing/invalid reason and maps", () => {
  const before = { quantity: 5, cost: 10.25, minimumQuantity: 0, unit: "kg" };
  const after = { quantity: 6, cost: 10.25, minimumQuantity: 1, unit: "kg" };

  throwsCode(
    () => buildHistoryEvent(baseInput("edit", { before, after })),
    "inventory/history-event-field-invalid"
  );
  throwsCode(
    () => buildHistoryEvent(baseInput("edit", { before, after, reason: "a".repeat(501) })),
    "inventory/history-event-field-invalid"
  );
  throwsCode(
    () => buildHistoryEvent(baseInput("edit", { before: null, after, reason: "x" })),
    "inventory/history-event-field-invalid"
  );
  throwsCode(
    () => buildHistoryEvent(baseInput("edit", {
      before: { quantity: 5, cost: 10.25, minimumQuantity: 0, unit: "l" },
      after,
      reason: "x"
    })),
    "inventory/history-event-field-invalid"
  );
  throwsCode(
    () => buildHistoryEvent(baseInput("edit", {
      before: { quantity: 5, cost: 1.234, minimumQuantity: 0, unit: "kg" },
      after,
      reason: "x"
    })),
    "inventory/history-event-number-invalid"
  );
  throwsCode(
    () => buildHistoryEvent(baseInput("edit", {
      before: { quantity: -1, cost: 10.25, minimumQuantity: 0, unit: "kg" },
      after,
      reason: "x"
    })),
    "inventory/history-event-number-out-of-range"
  );
});

test("buildHistoryEvent produces a stocktake event with signed delta", () => {
  const decrease = buildHistoryEvent(baseInput("stocktake", {
    before: 5,
    after: 3.5,
    reason: "count",
    stocktakeSessionId: "sess-1"
  }));

  assert.deepEqual(sortedKeys(decrease), [
    ...BASE_KEYS,
    "before",
    "after",
    "delta",
    "reason",
    "stocktakeSessionId"
  ].sort());
  assert.equal(decrease.before, 5);
  assert.equal(decrease.after, 3.5);
  assert.equal(decrease.delta, -1.5);
  assert.equal(decrease.reason, "count");
  assert.equal(decrease.stocktakeSessionId, "sess-1");

  const increase = buildHistoryEvent(baseInput("stocktake", {
    before: 3.5,
    after: 5,
    reason: "count",
    stocktakeSessionId: "sess-2"
  }));
  assert.equal(increase.delta, 1.5);
});

test("buildHistoryEvent stocktake rejects no-op, missing session and bad reason", () => {
  const valid = (overrides) => baseInput("stocktake", {
    before: 5,
    after: 3.5,
    reason: "count",
    stocktakeSessionId: "sess-1",
    ...overrides
  });

  throwsCode(() => buildHistoryEvent(valid({ after: 5 })), "inventory/history-event-field-invalid");
  throwsCode(
    () => buildHistoryEvent(valid({ stocktakeSessionId: "" })),
    "inventory/history-event-field-required"
  );
  throwsCode(
    () => buildHistoryEvent(valid({ stocktakeSessionId: "a".repeat(81) })),
    "inventory/history-event-field-too-long"
  );
  throwsCode(() => buildHistoryEvent(valid({ reason: "  " })), "inventory/history-event-field-invalid");
  throwsCode(() => buildHistoryEvent(valid({ after: -1 })), "inventory/history-event-number-out-of-range");
});

test("buildHistoryEvent produces a delete event with a bounded 7-key snapshot", () => {
  const event = buildHistoryEvent(baseInput("delete", {
    reason: "spoiled",
    itemSnapshot: {
      category: "seeds",
      itemId: "tomato::roma",
      itemLabel: "Tomato \u2014 Roma",
      unit: "kg",
      quantity: 4,
      cost: 10.25
    }
  }));

  assert.deepEqual(sortedKeys(event), [
    ...BASE_KEYS,
    "deletedQuantity",
    "unitCost",
    "reason",
    "itemSnapshot"
  ].sort());
  assert.deepEqual(sortedKeys(event.itemSnapshot), [
    "category",
    "itemId",
    "itemLabel",
    "unit",
    "quantity",
    "cost",
    "reason"
  ].sort());
  assert.equal(event.itemSnapshot.reason, "spoiled");
  assert.equal(event.deletedQuantity, 4);
  assert.equal(event.unitCost, 10.25);
  assert.equal(event.reason, "spoiled");
});

test("buildHistoryEvent delete accepts explicit deletedQuantity and unitCost", () => {
  const event = buildHistoryEvent(baseInput("delete", {
    reason: "spoiled",
    deletedQuantity: 4,
    unitCost: 10.25,
    itemSnapshot: {
      category: "seeds",
      itemId: "tomato::roma",
      itemLabel: "Tomato \u2014 Roma",
      unit: "kg",
      quantity: 4,
      cost: 10.25
    }
  }));

  assert.equal(event.deletedQuantity, 4);
  assert.equal(event.unitCost, 10.25);
});

test("buildHistoryEvent delete rejects mismatched snapshot fields", () => {
  const snapshot = {
    category: "seeds",
    itemId: "tomato::roma",
    itemLabel: "Tomato \u2014 Roma",
    unit: "kg",
    quantity: 4,
    cost: 10.25
  };

  throwsCode(
    () => buildHistoryEvent(baseInput("delete", { reason: "x", deletedQuantity: 3, itemSnapshot: snapshot })),
    "inventory/history-event-field-invalid"
  );
  throwsCode(
    () => buildHistoryEvent(baseInput("delete", { reason: "x", unitCost: 9, itemSnapshot: snapshot })),
    "inventory/history-event-field-invalid"
  );
  throwsCode(
    () => buildHistoryEvent(baseInput("delete", {
      reason: "x",
      itemSnapshot: { ...snapshot, category: "pesticides" }
    })),
    "inventory/history-event-field-invalid"
  );
  throwsCode(
    () => buildHistoryEvent(baseInput("delete", {
      reason: "x",
      itemSnapshot: { ...snapshot, itemId: "other::id" }
    })),
    "inventory/history-event-field-invalid"
  );
  throwsCode(
    () => buildHistoryEvent(baseInput("delete", {
      reason: "x",
      itemSnapshot: { ...snapshot, unit: "l" }
    })),
    "inventory/history-event-field-invalid"
  );
});

test("buildHistoryEvent delete rejects malformed snapshots and payloads", () => {
  const snapshot = {
    category: "seeds",
    itemId: "tomato::roma",
    itemLabel: "Tomato \u2014 Roma",
    unit: "kg",
    quantity: 4,
    cost: 10.25
  };

  throwsCode(
    () => buildHistoryEvent(baseInput("delete", { reason: "x", itemSnapshot: null })),
    "inventory/history-event-field-invalid"
  );
  throwsCode(
    () => buildHistoryEvent(baseInput("delete", { reason: "x", itemSnapshot: [] })),
    "inventory/history-event-field-invalid"
  );
  throwsCode(
    () => buildHistoryEvent(baseInput("delete", {
      reason: "x",
      itemSnapshot: { ...snapshot, quantity: undefined }
    })),
    "inventory/history-event-number-invalid"
  );
  throwsCode(
    () => buildHistoryEvent(baseInput("delete", {
      reason: "x",
      itemSnapshot: { ...snapshot, quantity: -1 }
    })),
    "inventory/history-event-number-out-of-range"
  );
  throwsCode(
    () => buildHistoryEvent(baseInput("delete", { itemSnapshot: snapshot })),
    "inventory/history-event-field-invalid"
  );
});

test("every produced event key is an allowed history field", () => {
  const allowed = new Set(HISTORY_EVENT_ALLOWED_FIELDS);
  const events = [
    buildHistoryEvent(baseInput("purchase", { quantityAdded: 1, unitCost: 1 })),
    buildHistoryEvent(baseInput("restock", { before: 1, quantityAdded: 1, unitCost: 1 })),
    buildHistoryEvent(baseInput("dispense", { before: 2, quantityDispensed: 1 })),
    buildHistoryEvent(baseInput("edit", {
      before: { quantity: 1, cost: 1, minimumQuantity: 0, unit: "kg" },
      after: { quantity: 2, cost: 1, minimumQuantity: 0, unit: "kg" },
      reason: "x"
    })),
    buildHistoryEvent(baseInput("stocktake", {
      before: 1,
      after: 2,
      reason: "x",
      stocktakeSessionId: "s"
    })),
    buildHistoryEvent(baseInput("delete", {
      reason: "x",
      itemSnapshot: {
        category: "seeds",
        itemId: "tomato::roma",
        itemLabel: "Tomato \u2014 Roma",
        unit: "kg",
        quantity: 1,
        cost: 1
      }
    }))
  ];

  for (const event of events) {
    for (const key of Object.keys(event)) {
      assert.equal(allowed.has(key), true, `unexpected event key ${key}`);
    }
  }
});
