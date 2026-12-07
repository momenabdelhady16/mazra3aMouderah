import test from "node:test";
import assert from "node:assert/strict";
import {
  buildDeleteEventId,
  buildHistoryEvent,
} from "../src/models/inventoryHistoryModel.js";

const ALLOWED_FIELDS = new Set([
  "category",
  "itemId",
  "type",
  "actorUid",
  "actorName",
  "occurredAt",
  "before",
  "after",
  "quantityAdded",
  "quantityDispensed",
  "unitCost",
  "movementTotal",
  "delta",
  "reason",
  "field",
  "oldValue",
  "newValue",
  "itemSnapshot",
]);

const occurredAt = { __testOccurredAt: true };

function baseInput(type, overrides = {}) {
  return {
    type,
    category: "seeds",
    itemId: "item-1",
    actorUid: "uid-1",
    actorName: "Root Admin",
    occurredAt,
    ...overrides,
  };
}

function assertAllowedKeys(event) {
  for (const key of Object.keys(event)) {
    assert.ok(ALLOWED_FIELDS.has(key), `unexpected event key: ${key}`);
  }
}

function assertRejects(fn, message) {
  assert.throws(
    fn,
    (error) => error instanceof Error
      && String(error.code ?? error.message).startsWith("inventory/"),
    message
  );
}

test("restock derives movementTotal and after with all common fields", () => {
  const event = buildHistoryEvent(
    baseInput("restock", { before: 5, quantityAdded: 2, unitCost: 3 })
  );

  assert.deepEqual(event, {
    category: "seeds",
    itemId: "item-1",
    type: "restock",
    actorUid: "uid-1",
    actorName: "Root Admin",
    occurredAt,
    before: 5,
    quantityAdded: 2,
    unitCost: 3,
    movementTotal: 6,
    after: 7,
  });
  assertAllowedKeys(event);
});

test("purchase derives movementTotal and after from quantityAdded", () => {
  const event = buildHistoryEvent(
    baseInput("purchase", { quantityAdded: 4, unitCost: 2.5 })
  );

  assert.equal(event.type, "purchase");
  assert.equal(event.quantityAdded, 4);
  assert.equal(event.unitCost, 2.5);
  assert.equal(event.movementTotal, 10);
  assert.equal(event.after, 4);
  assert.equal(event.before, undefined);
  assertAllowedKeys(event);
});

test("purchase accepts quantityAdded 0", () => {
  const event = buildHistoryEvent(
    baseInput("purchase", { quantityAdded: 0, unitCost: 2.5 })
  );

  assert.equal(event.quantityAdded, 0);
  assert.equal(event.unitCost, 2.5);
  assert.equal(event.movementTotal, 0);
  assert.equal(event.after, 0);
  assertAllowedKeys(event);
});

test("dispense derives after from before and quantityDispensed", () => {
  const event = buildHistoryEvent(
    baseInput("dispense", { before: 8, quantityDispensed: 3 })
  );

  assert.equal(event.type, "dispense");
  assert.equal(event.before, 8);
  assert.equal(event.quantityDispensed, 3);
  assert.equal(event.after, 5);
  assert.equal(event.movementTotal, undefined);
  assertAllowedKeys(event);
});

test("adjustment derives a negative delta and keeps the reason", () => {
  const event = buildHistoryEvent(
    baseInput("adjustment", { before: 10, after: 8, reason: "count correction" })
  );

  assert.equal(event.type, "adjustment");
  assert.equal(event.before, 10);
  assert.equal(event.after, 8);
  assert.equal(event.delta, -2);
  assert.equal(event.reason, "count correction");
  assertAllowedKeys(event);
});

test("edit keeps field, oldValue and newValue", () => {
  const event = buildHistoryEvent(
    baseInput("edit", { field: "cost", oldValue: 1, newValue: 2 })
  );

  assert.equal(event.type, "edit");
  assert.equal(event.field, "cost");
  assert.equal(event.oldValue, 1);
  assert.equal(event.newValue, 2);
  assert.equal(event.before, undefined);
  assert.equal(event.after, undefined);
  assertAllowedKeys(event);
});

test("delete keeps the item snapshot", () => {
  const itemSnapshot = { type: "zz_test", strain: "zz_test_strain", quantity: 1 };
  const event = buildHistoryEvent(baseInput("delete", { itemSnapshot }));

  assert.equal(event.type, "delete");
  assert.deepEqual(event.itemSnapshot, itemSnapshot);
  assertAllowedKeys(event);
});

test("every event type includes the common contract fields", () => {
  const inputs = [
    baseInput("purchase", { quantityAdded: 1, unitCost: 1 }),
    baseInput("restock", { before: 1, quantityAdded: 1, unitCost: 1 }),
    baseInput("dispense", { before: 2, quantityDispensed: 1 }),
    baseInput("adjustment", { before: 2, after: 1, reason: "recount" }),
    baseInput("edit", { field: "unit", oldValue: "kg", newValue: "l" }),
    baseInput("delete", { itemSnapshot: { quantity: 1 } }),
  ];

  for (const input of inputs) {
    const event = buildHistoryEvent(input);
    assert.equal(event.category, "seeds");
    assert.equal(event.itemId, "item-1");
    assert.equal(event.type, input.type);
    assert.equal(event.actorUid, "uid-1");
    assert.equal(event.actorName, "Root Admin");
    assert.equal(event.occurredAt, occurredAt);
    assertAllowedKeys(event);
  }
});

test("buildDeleteEventId returns del_<seconds>_<nanos>_<itemId>", () => {
  assert.equal(
    buildDeleteEventId("abc", 1700000000, 123456789),
    "del_1700000000_123456789_abc"
  );
});

test("rejects invalid actorName values", () => {
  assertRejects(() =>
    buildHistoryEvent(baseInput("purchase", { quantityAdded: 1, unitCost: 1, actorName: undefined }))
  );
  assertRejects(() =>
    buildHistoryEvent(baseInput("purchase", { quantityAdded: 1, unitCost: 1, actorName: "" }))
  );
  assertRejects(() =>
    buildHistoryEvent(baseInput("purchase", { quantityAdded: 1, unitCost: 1, actorName: "   " }))
  );
  assertRejects(() =>
    buildHistoryEvent(
      baseInput("purchase", { quantityAdded: 1, unitCost: 1, actorName: "a".repeat(121) })
    )
  );
});

test("rejects missing or invalid common fields", () => {
  assertRejects(() =>
    buildHistoryEvent(baseInput("purchase", { quantityAdded: 1, unitCost: 1, category: undefined }))
  );
  assertRejects(() =>
    buildHistoryEvent(baseInput("purchase", { quantityAdded: 1, unitCost: 1, itemId: "" }))
  );
  assertRejects(() =>
    buildHistoryEvent(baseInput("purchase", { quantityAdded: 1, unitCost: 1, itemId: "a".repeat(1501) }))
  );
  assertRejects(() =>
    buildHistoryEvent(baseInput("purchase", { quantityAdded: 1, unitCost: 1, actorUid: undefined }))
  );
  assertRejects(() =>
    buildHistoryEvent(baseInput("purchase", { quantityAdded: 1, unitCost: 1, occurredAt: undefined }))
  );
  assertRejects(() =>
    buildHistoryEvent(baseInput("purchase", { quantityAdded: 1, unitCost: 1, occurredAt: null }))
  );
});

test("rejects negative, non-finite, out-of-range and non-numeric numbers", () => {
  assertRejects(() =>
    buildHistoryEvent(baseInput("restock", { before: -1, quantityAdded: 1, unitCost: 1 }))
  );
  assertRejects(() =>
    buildHistoryEvent(baseInput("restock", { before: 1, quantityAdded: -1, unitCost: 1 }))
  );
  assertRejects(() =>
    buildHistoryEvent(baseInput("restock", { before: 1, quantityAdded: 1, unitCost: -1 }))
  );
  assertRejects(() =>
    buildHistoryEvent(baseInput("purchase", { quantityAdded: -1, unitCost: 1 }))
  );
  assertRejects(() =>
    buildHistoryEvent(baseInput("purchase", { quantityAdded: 1, unitCost: 1_000_000_001 }))
  );
  assertRejects(() =>
    buildHistoryEvent(baseInput("purchase", { quantityAdded: 1, unitCost: Number.NaN }))
  );
  assertRejects(() =>
    buildHistoryEvent(baseInput("purchase", { quantityAdded: 1, unitCost: Number.POSITIVE_INFINITY }))
  );
  assertRejects(() =>
    buildHistoryEvent(baseInput("purchase", { quantityAdded: "1", unitCost: 1 }))
  );
  assertRejects(() =>
    buildHistoryEvent(baseInput("restock", { before: 1_000_000_000, quantityAdded: 1, unitCost: 1 }))
  );
  assertRejects(() =>
    buildHistoryEvent(baseInput("purchase", { quantityAdded: 1_000_000_000, unitCost: 2 }))
  );
});

test("restock rejects quantityAdded 0", () => {
  assertRejects(() =>
    buildHistoryEvent(baseInput("restock", { before: 5, quantityAdded: 0, unitCost: 3 }))
  );
});

test("dispense rejects quantityDispensed 0 and a negative balance", () => {
  assertRejects(() =>
    buildHistoryEvent(baseInput("dispense", { before: 5, quantityDispensed: 0 }))
  );
  assertRejects(() =>
    buildHistoryEvent(baseInput("dispense", { before: 1, quantityDispensed: 2 }))
  );
});

test("adjustment requires a non-empty reason of at most 500 characters", () => {
  assertRejects(() =>
    buildHistoryEvent(baseInput("adjustment", { before: 10, after: 8 }))
  );
  assertRejects(() =>
    buildHistoryEvent(baseInput("adjustment", { before: 10, after: 8, reason: "" }))
  );
  assertRejects(() =>
    buildHistoryEvent(baseInput("adjustment", { before: 10, after: 8, reason: "   " }))
  );
  assertRejects(() =>
    buildHistoryEvent(baseInput("adjustment", { before: 10, after: 8, reason: "a".repeat(501) }))
  );
});

test("edit requires field, oldValue and newValue", () => {
  assertRejects(() =>
    buildHistoryEvent(baseInput("edit", { field: "", oldValue: 1, newValue: 2 }))
  );
  assertRejects(() =>
    buildHistoryEvent(baseInput("edit", { field: "a".repeat(101), oldValue: 1, newValue: 2 }))
  );
  assertRejects(() =>
    buildHistoryEvent(baseInput("edit", { field: "cost", newValue: 2 }))
  );
  assertRejects(() =>
    buildHistoryEvent(baseInput("edit", { field: "cost", oldValue: 1 }))
  );
  assertRejects(() =>
    buildHistoryEvent(baseInput("edit", { field: "cost", oldValue: -1, newValue: 2 }))
  );
});

test("delete requires an item snapshot map", () => {
  assertRejects(() => buildHistoryEvent(baseInput("delete")));
  assertRejects(() => buildHistoryEvent(baseInput("delete", { itemSnapshot: null })));
  assertRejects(() => buildHistoryEvent(baseInput("delete", { itemSnapshot: [] })));
});

test("rejects unknown event types", () => {
  assertRejects(() =>
    buildHistoryEvent(baseInput("transfer", { quantityAdded: 1, unitCost: 1 }))
  );
  assertRejects(() => buildHistoryEvent(baseInput(undefined, { quantityAdded: 1, unitCost: 1 })));
});

test("buildDeleteEventId rejects empty ids and invalid timestamps", () => {
  assertRejects(() => buildDeleteEventId("", 1, 1));
  assertRejects(() => buildDeleteEventId("   ", 1, 1));
  assertRejects(() => buildDeleteEventId(undefined, 1, 1));
  assertRejects(() => buildDeleteEventId("abc", -1, 1));
  assertRejects(() => buildDeleteEventId("abc", 1, -1));
  assertRejects(() => buildDeleteEventId("abc", 1.5, 1));
  assertRejects(() => buildDeleteEventId("abc", 1, 0.5));
  assertRejects(() => buildDeleteEventId("abc", "1", 1));
  assertRejects(() => buildDeleteEventId("abc", Number.NaN, 1));
  assertRejects(() => buildDeleteEventId("abc", 1, Number.NaN));
});
