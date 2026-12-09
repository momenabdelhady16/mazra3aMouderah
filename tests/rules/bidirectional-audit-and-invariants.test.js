import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails
} from "@firebase/rules-unit-testing";
import {
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
  serverTimestamp,
  Timestamp
} from "firebase/firestore";

const PROJECT_ID = "demo-mazra3a";
const RULES = readFileSync(new URL("../../firestore.rules", import.meta.url), "utf8");

const ROOT_UID = "audit-root";
const ROOT_NAME = "Root Admin";
const ITEM_ID = "tomato::roma";
const PEST_ITEM_ID = "audit::pesticide";
const LABEL = "Tomato \u2014 Roma";
const PEST_LABEL = "Fungicide \u2014 Copper";
const SEED_TS = Timestamp.fromMillis(1_700_000_000_000);
const PREV_EVENT_ID = "audit-prev-event";

let testEnv;
let eventCounter = 0;

function nextEventId() {
  eventCounter += 1;
  const suffix = eventCounter.toString(36).padStart(8, "0").slice(-8);
  return `20260202T020202Z_${suffix}`;
}

before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { rules: RULES }
  });
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), "users", ROOT_UID), {
      displayName: ROOT_NAME,
      email: "root@example.com",
      disabled: false,
      isRoot: true,
      permissions: []
    });
  });
});

after(async () => {
  if (testEnv) await testEnv.cleanup();
});

function db() {
  return testEnv.authenticatedContext(ROOT_UID).firestore();
}

async function seedItem(data, category = "seeds", itemId = ITEM_ID) {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), category, itemId), data);
  });
}

async function seedEvent(eventId, data, category = "seeds") {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), "inventoryHistory", category, "events", eventId), data);
  });
}

function itemData(overrides = {}) {
  return {
    type: "Tomato",
    strain: "Roma",
    groupKey: "tomato",
    sortKey: "roma",
    searchText: "tomato roma",
    quantity: 5,
    unit: "kg",
    cost: 10.25,
    minimumQuantity: 10,
    updatedAt: SEED_TS,
    lastEventId: PREV_EVENT_ID,
    ...overrides
  };
}

function createBatch(database, options = {}) {
  const {
    itemId = ITEM_ID,
    eventId = nextEventId(),
    quantity = 1.25,
    cost = 10.25,
    movementTotal = 12.81,
    actorUid = ROOT_UID,
    actorName = ROOT_NAME
  } = options;

  const batch = writeBatch(database);
  batch.set(doc(database, "seeds", itemId), {
    type: "Tomato",
    strain: "Roma",
    groupKey: "tomato",
    sortKey: "roma",
    searchText: "tomato roma",
    quantity,
    unit: "kg",
    cost,
    minimumQuantity: 0,
    updatedAt: serverTimestamp(),
    lastEventId: eventId
  });
  batch.set(doc(database, "inventoryHistory", "seeds", "events", eventId), {
    category: "seeds",
    itemId,
    itemLabel: LABEL,
    unit: "kg",
    type: "purchase",
    actorUid,
    actorName,
    occurredAt: serverTimestamp(),
    quantityAdded: quantity,
    unitCost: cost,
    movementTotal,
    after: quantity
  });
  return batch;
}

function restockBatch(database, options = {}) {
  const {
    itemId = ITEM_ID,
    eventId = nextEventId(),
    before = 5,
    quantityAdded = 1.25,
    after = 6.25,
    unitCost = 10.25,
    movementTotal = 12.81
  } = options;

  const batch = writeBatch(database);
  batch.update(doc(database, "seeds", itemId), {
    quantity: after,
    cost: unitCost,
    updatedAt: serverTimestamp(),
    lastOp: "restock",
    lastEventId: eventId
  });
  batch.set(doc(database, "inventoryHistory", "seeds", "events", eventId), {
    category: "seeds",
    itemId,
    itemLabel: LABEL,
    unit: "kg",
    type: "restock",
    actorUid: ROOT_UID,
    actorName: ROOT_NAME,
    occurredAt: serverTimestamp(),
    before,
    quantityAdded,
    after,
    unitCost,
    movementTotal
  });
  return batch;
}

function dispenseBatch(database, options = {}) {
  const {
    itemId = ITEM_ID,
    eventId = nextEventId(),
    before = 5,
    quantityDispensed = 2,
    after = 3
  } = options;

  const batch = writeBatch(database);
  batch.update(doc(database, "seeds", itemId), {
    quantity: after,
    updatedAt: serverTimestamp(),
    lastOp: "dispense",
    lastEventId: eventId
  });
  batch.set(doc(database, "inventoryHistory", "seeds", "events", eventId), {
    category: "seeds",
    itemId,
    itemLabel: LABEL,
    unit: "kg",
    type: "dispense",
    actorUid: ROOT_UID,
    actorName: ROOT_NAME,
    occurredAt: serverTimestamp(),
    before,
    quantityDispensed,
    after
  });
  return batch;
}

function editBatch(database, options = {}) {
  const {
    itemId = ITEM_ID,
    eventId = nextEventId(),
    before = { quantity: 5, cost: 10.25, minimumQuantity: 0, unit: "kg" },
    after = { quantity: 6, cost: 10.25, minimumQuantity: 0, unit: "kg" },
    eventBefore = before,
    eventAfter = after,
    reason = "correction",
    touchUpdatedAt = false
  } = options;

  const update = {
    quantity: after.quantity,
    cost: after.cost,
    minimumQuantity: after.minimumQuantity,
    unit: after.unit,
    lastOp: "edit",
    lastEventId: eventId
  };
  if (touchUpdatedAt) {
    update.updatedAt = Timestamp.fromMillis(SEED_TS.toMillis() + 1000);
  }

  const batch = writeBatch(database);
  batch.update(doc(database, "seeds", itemId), update);
  batch.set(doc(database, "inventoryHistory", "seeds", "events", eventId), {
    category: "seeds",
    itemId,
    itemLabel: LABEL,
    unit: after.unit,
    type: "edit",
    actorUid: ROOT_UID,
    actorName: ROOT_NAME,
    occurredAt: serverTimestamp(),
    before: eventBefore,
    after: eventAfter,
    reason
  });
  return batch;
}

function stocktakeBatch(database, options = {}) {
  const {
    category = "seeds",
    itemId = ITEM_ID,
    itemLabel = LABEL,
    eventId = nextEventId(),
    before = 5,
    after = 3.5,
    delta = -1.5,
    reason = "count",
    stocktakeSessionId = "session-1",
    itemUpdates = {}
  } = options;

  const unit = itemUpdates.unit ?? "kg";
  const batch = writeBatch(database);
  batch.update(doc(database, category, itemId), {
    quantity: after,
    updatedAt: serverTimestamp(),
    lastOp: "stocktake",
    lastEventId: eventId,
    ...itemUpdates
  });
  batch.set(doc(database, "inventoryHistory", category, "events", eventId), {
    category,
    itemId,
    itemLabel,
    unit,
    type: "stocktake",
    actorUid: ROOT_UID,
    actorName: ROOT_NAME,
    occurredAt: serverTimestamp(),
    before,
    after,
    delta,
    reason,
    stocktakeSessionId
  });
  return batch;
}

function deleteBatch(database, options = {}) {
  const {
    category = "seeds",
    itemId = ITEM_ID,
    itemLabel = LABEL,
    unit = "kg",
    lastEventId = PREV_EVENT_ID,
    eventId = `del_${lastEventId}`,
    quantity = 4,
    cost = 10.25,
    reason = "spoiled",
    itemSnapshot
  } = options;

  const snapshot = itemSnapshot ?? {
    category,
    itemId,
    itemLabel,
    unit,
    quantity,
    cost,
    reason
  };

  const batch = writeBatch(database);
  batch.delete(doc(database, category, itemId));
  batch.set(doc(database, "inventoryHistory", category, "events", eventId), {
    category,
    itemId,
    itemLabel,
    unit,
    type: "delete",
    actorUid: ROOT_UID,
    actorName: ROOT_NAME,
    occurredAt: serverTimestamp(),
    deletedQuantity: quantity,
    unitCost: cost,
    reason,
    itemSnapshot: snapshot
  });
  return batch;
}

test("actorName spoofing is denied", async () => {
  await assertFails(createBatch(db(), {
    itemId: "audit::spoof-name",
    actorName: "Mallory"
  }).commit());
});

test("actorUid spoofing is denied", async () => {
  await assertFails(createBatch(db(), {
    itemId: "audit::spoof-uid",
    actorUid: "audit-impostor"
  }).commit());
});

test("standalone history event creation is denied for all six types", async () => {
  const database = db();
  const eventId = nextEventId();

  const cases = [
    ["purchase", { quantityAdded: 1, unitCost: 1, movementTotal: 1, after: 1 }],
    ["restock", { before: 0, quantityAdded: 1, after: 1, unitCost: 1, movementTotal: 1 }],
    ["dispense", { before: 1, quantityDispensed: 1, after: 0 }],
    ["edit", {
      before: { quantity: 1, cost: 1, minimumQuantity: 0, unit: "kg" },
      after: { quantity: 2, cost: 1, minimumQuantity: 0, unit: "kg" },
      reason: "x"
    }],
    ["stocktake", {
      before: 1,
      after: 2,
      delta: 1,
      reason: "x",
      stocktakeSessionId: "session"
    }],
    ["delete", {
      deletedQuantity: 1,
      unitCost: 1,
      reason: "x",
      itemSnapshot: {
        category: "seeds",
        itemId: ITEM_ID,
        itemLabel: LABEL,
        unit: "kg",
        quantity: 1,
        cost: 1,
        reason: "x"
      }
    }]
  ];

  for (const [type, payload] of cases) {
    const id = type === "delete" ? `del_${eventId}` : eventId;
    const batch = writeBatch(database);
    batch.set(doc(database, "inventoryHistory", "seeds", "events", id), {
      category: "seeds",
      itemId: ITEM_ID,
      itemLabel: LABEL,
      unit: "kg",
      type,
      actorUid: ROOT_UID,
      actorName: ROOT_NAME,
      occurredAt: serverTimestamp(),
      ...payload
    });
    await assertFails(batch.commit());
  }
});

test("uncoupled item create is denied", async () => {
  const database = db();
  await assertFails(setDoc(doc(database, "seeds", "audit::uncoupled-create"), {
    type: "Tomato",
    strain: "Roma",
    groupKey: "tomato",
    sortKey: "roma",
    searchText: "tomato roma",
    quantity: 1,
    unit: "kg",
    cost: 10,
    minimumQuantity: 0,
    updatedAt: serverTimestamp(),
    lastEventId: nextEventId()
  }));
});

test("uncoupled restock, dispense, edit and stocktake updates are denied", async () => {
  const database = db();
  await seedItem(itemData({ quantity: 5, minimumQuantity: 10 }));
  const eventId = nextEventId();

  await assertFails(updateDoc(doc(database, "seeds", ITEM_ID), {
    quantity: 6,
    cost: 10.25,
    updatedAt: serverTimestamp(),
    lastOp: "restock",
    lastEventId: eventId
  }));

  await assertFails(updateDoc(doc(database, "seeds", ITEM_ID), {
    quantity: 3,
    updatedAt: serverTimestamp(),
    lastOp: "dispense",
    lastEventId: eventId
  }));

  await assertFails(updateDoc(doc(database, "seeds", ITEM_ID), {
    quantity: 6,
    cost: 10.25,
    minimumQuantity: 0,
    unit: "kg",
    lastOp: "edit",
    lastEventId: eventId
  }));

  await assertFails(updateDoc(doc(database, "seeds", ITEM_ID), {
    quantity: 3.5,
    updatedAt: serverTimestamp(),
    lastOp: "stocktake",
    lastEventId: eventId
  }));
});

test("uncoupled item delete is denied", async () => {
  const lastEventId = nextEventId();
  await seedItem(itemData({ quantity: 4, cost: 10.25, lastEventId }));
  await assertFails(deleteDoc(doc(db(), "seeds", ITEM_ID)));
});

test("history events cannot be updated or deleted even by isRoot", async () => {
  const eventId = nextEventId();
  await seedEvent(eventId, {
    category: "seeds",
    itemId: ITEM_ID,
    itemLabel: LABEL,
    unit: "kg",
    type: "purchase",
    actorUid: ROOT_UID,
    actorName: ROOT_NAME,
    occurredAt: SEED_TS
  });

  const database = db();
  await assertFails(updateDoc(doc(database, "inventoryHistory", "seeds", "events", eventId), {
    reason: "tamper"
  }));
  await assertFails(deleteDoc(doc(database, "inventoryHistory", "seeds", "events", eventId)));
});

test("purchase movementTotal tolerance accepts 12.81 and rejects 12.80", async () => {
  const database = db();
  await assertSucceeds(createBatch(database, {
    itemId: "audit::purchase-ok",
    movementTotal: 12.81
  }).commit());
  await assertFails(createBatch(database, {
    itemId: "audit::purchase-bad",
    movementTotal: 12.80
  }).commit());
});

test("restock movementTotal tolerance accepts 12.81 and rejects 12.80", async () => {
  const database = db();
  await seedItem(itemData({ quantity: 5, minimumQuantity: 10, lastEventId: PREV_EVENT_ID }));

  await assertSucceeds(restockBatch(database, { movementTotal: 12.81 }).commit());
  await assertFails(restockBatch(database, {
    before: 6.25,
    after: 7.5,
    quantityAdded: 1.25,
    movementTotal: 12.80
  }).commit());
});

test("restock above minimum quantity is denied", async () => {
  const database = db();
  await seedItem(itemData({ quantity: 5, minimumQuantity: 0, lastEventId: PREV_EVENT_ID }));
  await assertFails(restockBatch(database).commit());
});

test("edit succeeds with unchanged updatedAt and 4-key before/after maps", async () => {
  const database = db();
  await seedItem(itemData({
    quantity: 5,
    cost: 10.25,
    minimumQuantity: 0,
    updatedAt: SEED_TS,
    lastEventId: PREV_EVENT_ID
  }));

  await assertSucceeds(editBatch(database).commit());
});

test("edit that touches updatedAt is denied", async () => {
  const database = db();
  await seedItem(itemData({
    quantity: 5,
    cost: 10.25,
    minimumQuantity: 0,
    updatedAt: SEED_TS,
    lastEventId: PREV_EVENT_ID
  }));

  await assertFails(editBatch(database, { touchUpdatedAt: true }).commit());
});

test("no-op edit is denied", async () => {
  const database = db();
  await seedItem(itemData({
    quantity: 5,
    cost: 10.25,
    minimumQuantity: 0,
    updatedAt: SEED_TS,
    lastEventId: PREV_EVENT_ID
  }));

  const same = { quantity: 5, cost: 10.25, minimumQuantity: 0, unit: "kg" };
  await assertFails(editBatch(database, {
    before: same,
    after: same,
    eventBefore: same,
    eventAfter: same
  }).commit());
});

test("edit requires a non-empty reason", async () => {
  const database = db();
  await seedItem(itemData({
    quantity: 5,
    cost: 10.25,
    minimumQuantity: 0,
    updatedAt: SEED_TS,
    lastEventId: PREV_EVENT_ID
  }));

  await assertFails(editBatch(database, { reason: "   " }).commit());
});

test("edit requires exact 4-key before/after maps", async () => {
  const database = db();
  await seedItem(itemData({
    quantity: 5,
    cost: 10.25,
    minimumQuantity: 0,
    updatedAt: SEED_TS,
    lastEventId: PREV_EVENT_ID
  }));

  await assertFails(editBatch(database, {
    eventBefore: { quantity: 5, cost: 10.25, minimumQuantity: 0, unit: "kg", extra: true }
  }).commit());

  await assertFails(editBatch(database, {
    eventBefore: { quantity: 5, cost: 10.25, unit: "kg" }
  }).commit());

  await assertFails(editBatch(database, {
    eventAfter: { quantity: 6, cost: 10.25, minimumQuantity: 0, unit: "kg", extra: true }
  }).commit());
});

test("stocktake succeeds with a signed delta and valid session", async () => {
  const database = db();
  await seedItem(itemData({
    quantity: 5,
    cost: 10.25,
    minimumQuantity: 0,
    updatedAt: SEED_TS,
    lastEventId: PREV_EVENT_ID
  }));

  await assertSucceeds(stocktakeBatch(database).commit());
});

test("stocktake rejects changing unit even to another allowed unit", async () => {
  const database = db();
  await seedItem({
    specialty: "Fungicide",
    activeIngredient: "Copper",
    groupKey: "fungicide",
    sortKey: "copper",
    searchText: "fungicide copper",
    quantity: 5,
    unit: "kg",
    cost: 10,
    minimumQuantity: 0,
    updatedAt: SEED_TS,
    lastEventId: PREV_EVENT_ID
  }, "pesticides", PEST_ITEM_ID);

  await assertFails(stocktakeBatch(database, {
    category: "pesticides",
    itemId: PEST_ITEM_ID,
    itemLabel: PEST_LABEL,
    after: 3,
    delta: -2,
    itemUpdates: { unit: "l" }
  }).commit());
});

test("stocktake rejects changing cost", async () => {
  const database = db();
  await seedItem(itemData({
    quantity: 5,
    cost: 10.25,
    minimumQuantity: 0,
    updatedAt: SEED_TS,
    lastEventId: PREV_EVENT_ID
  }));

  await assertFails(stocktakeBatch(database, {
    itemUpdates: { cost: 9.99 }
  }).commit());
});

test("stocktake rejects changing minimumQuantity", async () => {
  const database = db();
  await seedItem(itemData({
    quantity: 5,
    cost: 10.25,
    minimumQuantity: 0,
    updatedAt: SEED_TS,
    lastEventId: PREV_EVENT_ID
  }));

  await assertFails(stocktakeBatch(database, {
    itemUpdates: { minimumQuantity: 1 }
  }).commit());
});

test("stocktake rejects an invalid delta", async () => {
  const database = db();
  await seedItem(itemData({
    quantity: 5,
    cost: 10.25,
    minimumQuantity: 0,
    updatedAt: SEED_TS,
    lastEventId: PREV_EVENT_ID
  }));

  await assertFails(stocktakeBatch(database, { delta: -1.4 }).commit());
});

test("stocktake requires a non-empty stocktakeSessionId", async () => {
  const database = db();
  await seedItem(itemData({
    quantity: 5,
    cost: 10.25,
    minimumQuantity: 0,
    updatedAt: SEED_TS,
    lastEventId: PREV_EVENT_ID
  }));

  await assertFails(stocktakeBatch(database, {
    stocktakeSessionId: "   "
  }).commit());
});

test("delete succeeds with deterministic del_ event id and 7-key snapshot", async () => {
  const lastEventId = nextEventId();
  await seedItem(itemData({ quantity: 4, cost: 10.25, lastEventId }));

  await assertSucceeds(deleteBatch(db(), { lastEventId }).commit());
});

test("delete with a non-deterministic event id is denied", async () => {
  const lastEventId = nextEventId();
  await seedItem(itemData({ quantity: 4, cost: 10.25, lastEventId }));

  await assertFails(deleteBatch(db(), {
    lastEventId,
    eventId: `del_wrong_${lastEventId}`
  }).commit());
});

test("delete snapshot must have exactly the seven bounded keys", async () => {
  const baseSnapshot = {
    category: "seeds",
    itemId: ITEM_ID,
    itemLabel: LABEL,
    unit: "kg",
    quantity: 4,
    cost: 10.25,
    reason: "spoiled"
  };

  const missingCost = { ...baseSnapshot };
  delete missingCost.cost;

  const withExtra = { ...baseSnapshot, extra: true };

  for (const itemSnapshot of [missingCost, withExtra]) {
    const lastEventId = nextEventId();
    await seedItem(itemData({ quantity: 4, cost: 10.25, lastEventId }));
    await assertFails(deleteBatch(db(), { lastEventId, itemSnapshot }).commit());
  }
});

test("delete snapshot must match the item and event", async () => {
  const baseSnapshot = {
    category: "seeds",
    itemId: ITEM_ID,
    itemLabel: LABEL,
    unit: "kg",
    quantity: 4,
    cost: 10.25,
    reason: "spoiled"
  };

  const mismatches = [
    { ...baseSnapshot, category: "pesticides" },
    { ...baseSnapshot, itemId: "audit::other" },
    { ...baseSnapshot, unit: "l" },
    { ...baseSnapshot, quantity: 5 },
    { ...baseSnapshot, cost: 9.99 },
    { ...baseSnapshot, reason: "different" }
  ];

  for (const itemSnapshot of mismatches) {
    const lastEventId = nextEventId();
    await seedItem(itemData({ quantity: 4, cost: 10.25, lastEventId }));
    await assertFails(deleteBatch(db(), { lastEventId, itemSnapshot }).commit());
  }
});
