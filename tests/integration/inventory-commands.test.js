import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { doc, getDoc } from "firebase/firestore";
import {
  adminGetDocument,
  closeTestClient,
  createTestAuthUser,
  db
} from "../helpers/test-client.js";
import {
  createItem,
  deleteItem,
  dispenseItem,
  editItem,
  restockItem
} from "../../src/services/inventoryCommands.js";

const runSuffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const ROOT_PASSWORD = "Integration123!";
const EVENT_ID_PATTERN = /^[0-9]{8}T[0-9]{6}Z_[a-z0-9]{8}$/;

let rootUser = null;
let itemCounter = 0;

function nextType(label) {
  itemCounter += 1;
  return `it-cmd-${runSuffix}-${itemCounter}-${label}`;
}

async function createSeedItem(label, overrides = {}) {
  const identity = {
    type: nextType(label),
    strain: "Alpha"
  };
  const created = await createItem({
    category: "seeds",
    identity,
    unit: "kg",
    quantity: 5,
    cost: 10,
    minimumQuantity: 2,
    ...overrides
  });
  const snapshot = await getDoc(doc(db, "seeds", created.itemId));
  return { ...created, identity, item: snapshot.data() };
}

async function createMedicineItem(label, overrides = {}) {
  const identity = {
    tradeName: nextType(label),
    activeIngredient: "Paracetamol",
    concentration: "500mg"
  };
  const created = await createItem({
    category: "medicines",
    identity,
    unit: "g",
    quantity: 10,
    cost: 2,
    minimumQuantity: 3,
    ...overrides
  });
  const snapshot = await getDoc(doc(db, "medicines", created.itemId));
  return { ...created, identity, item: snapshot.data() };
}

async function expectError(promise, code) {
  let caught = null;
  try {
    await promise;
  } catch (error) {
    caught = error;
  }
  assert.ok(caught, `expected rejection with ${code}`);
  assert.equal(caught.code, code, caught.stack ?? String(caught));
  return caught;
}

before(async () => {
  rootUser = await createTestAuthUser({
    email: `cmd-root-${runSuffix}@example.test`,
    password: ROOT_PASSWORD,
    displayName: `Commands Root ${runSuffix}`,
    isRoot: true,
    permissions: []
  });
});

after(async () => {
  await closeTestClient();
});

test("createItem writes a coupled item and purchase event end to end", async () => {
  const identity = { type: nextType("create"), strain: "Golden" };

  const result = await createItem({
    category: "seeds",
    identity,
    unit: "kg",
    quantity: 5,
    cost: 10,
    minimumQuantity: 2
  });

  assert.equal(result.status, "created");
  assert.equal(result.groupValue, identity.type);
  assert.match(result.itemId, /::/);

  const item = (await getDoc(doc(db, "seeds", result.itemId))).data();
  assert.equal(item.type, identity.type);
  assert.equal(item.strain, identity.strain);
  assert.equal(item.quantity, 5);
  assert.equal(item.cost, 10);
  assert.equal(item.minimumQuantity, 2);
  assert.equal(item.unit, "kg");
  assert.equal(item.groupKey, identity.type.toLowerCase());
  assert.equal(item.sortKey, "golden");
  assert.equal(item.searchText, `${identity.type.toLowerCase()} golden`);
  assert.match(item.lastEventId, EVENT_ID_PATTERN);
  assert.equal(item.lastOp, undefined);
  assert.equal(typeof item.updatedAt.toMillis, "function");

  const event = (
    await getDoc(
      doc(db, "inventoryHistory", "seeds", "events", item.lastEventId)
    )
  ).data();
  assert.equal(event.type, "purchase");
  assert.equal(event.category, "seeds");
  assert.equal(event.itemId, result.itemId);
  assert.equal(event.itemLabel, `${identity.type} — ${identity.strain}`);
  assert.equal(event.unit, "kg");
  assert.equal(event.actorUid, rootUser.uid);
  assert.equal(event.actorName, rootUser.displayName);
  assert.equal(event.quantityAdded, 5);
  assert.equal(event.unitCost, 10);
  assert.equal(event.movementTotal, 50);
  assert.equal(event.after, 5);
  assert.equal(typeof event.occurredAt.toMillis, "function");
});

test("createItem rejects duplicates with inventory/item-already-exists details", async () => {
  const identity = { type: nextType("duplicate"), strain: "Red" };
  const input = {
    category: "seeds",
    identity,
    unit: "kg",
    quantity: 4,
    cost: 6,
    minimumQuantity: 1
  };

  const first = await createItem(input);
  const error = await expectError(
    createItem({ ...input, quantity: 9 }),
    "inventory/item-already-exists"
  );

  assert.equal(error.details.existingItem.id, first.itemId);
  assert.equal(error.details.existingItem.categoryId, "seeds");
  assert.equal(error.details.existingItem.quantity, 4);
  assert.equal(error.details.existingItem.cost, 6);
});

test("restockItem passes at or below minimum and rejects above minimum", async () => {
  const atMinimum = await createSeedItem("restock-at-min", {
    quantity: 2,
    minimumQuantity: 2
  });
  const restocked = await restockItem({
    category: "seeds",
    itemId: atMinimum.itemId,
    quantityToAdd: 1.25,
    unitCost: 10.25,
    expectedLastEventId: atMinimum.item.lastEventId
  });

  assert.equal(restocked.status, "restocked");
  assert.equal(restocked.quantity, 3.25);

  const afterAtMinimum = (
    await getDoc(doc(db, "seeds", atMinimum.itemId))
  ).data();
  assert.equal(afterAtMinimum.quantity, 3.25);
  assert.equal(afterAtMinimum.cost, 10.25);
  assert.equal(afterAtMinimum.lastOp, "restock");

  const restockEvent = (
    await getDoc(
      doc(
        db,
        "inventoryHistory",
        "seeds",
        "events",
        afterAtMinimum.lastEventId
      )
    )
  ).data();
  assert.equal(restockEvent.type, "restock");
  assert.equal(restockEvent.before, 2);
  assert.equal(restockEvent.quantityAdded, 1.25);
  assert.equal(restockEvent.movementTotal, 12.81);

  const belowMinimum = await createSeedItem("restock-below-min", {
    quantity: 1,
    minimumQuantity: 2
  });
  const belowResult = await restockItem({
    category: "seeds",
    itemId: belowMinimum.itemId,
    quantityToAdd: 1,
    unitCost: 5,
    expectedLastEventId: belowMinimum.item.lastEventId
  });
  assert.equal(belowResult.quantity, 2);

  const aboveMinimum = await createSeedItem("restock-above-min", {
    quantity: 5,
    minimumQuantity: 2
  });
  await expectError(
    restockItem({
      category: "seeds",
      itemId: aboveMinimum.itemId,
      quantityToAdd: 1,
      unitCost: 5,
      expectedLastEventId: aboveMinimum.item.lastEventId
    }),
    "inventory/restock-above-minimum"
  );

  const unchanged = (await getDoc(doc(db, "seeds", aboveMinimum.itemId))).data();
  assert.equal(unchanged.quantity, 5);
  assert.equal(unchanged.lastEventId, aboveMinimum.item.lastEventId);
});

test("dispenseItem and Dispense All cross zero exactly", async () => {
  const created = await createSeedItem("dispense-zero", {
    quantity: 0.3,
    cost: 2,
    minimumQuantity: 0
  });

  const partial = await dispenseItem({
    category: "seeds",
    itemId: created.itemId,
    quantityToDispense: 0.1,
    expectedLastEventId: created.item.lastEventId
  });
  assert.equal(partial.status, "dispensed");
  assert.equal(partial.quantity, 0.2);

  const afterPartial = (
    await getDoc(doc(db, "seeds", created.itemId))
  ).data();

  const dispenseAll = await dispenseItem({
    category: "seeds",
    itemId: created.itemId,
    quantityToDispense: afterPartial.quantity,
    isDispenseAll: true,
    expectedLastEventId: afterPartial.lastEventId
  });
  assert.equal(dispenseAll.quantity, 0);

  const afterAll = (await getDoc(doc(db, "seeds", created.itemId))).data();
  assert.equal(afterAll.quantity, 0);
  assert.equal(afterAll.lastOp, "dispense");

  const dispenseAllEvent = (
    await getDoc(
      doc(db, "inventoryHistory", "seeds", "events", afterAll.lastEventId)
    )
  ).data();
  assert.equal(dispenseAllEvent.type, "dispense");
  assert.equal(dispenseAllEvent.before, 0.2);
  assert.equal(dispenseAllEvent.quantityDispensed, 0.2);
  assert.equal(dispenseAllEvent.after, 0);
});

test("editItem updates multiple fields while preserving updatedAt exactly", async () => {
  const created = await createMedicineItem("edit-multi");
  const beforeUpdatedAt = created.item.updatedAt;
  assert.equal(typeof beforeUpdatedAt.isEqual, "function");

  const result = await editItem({
    category: "medicines",
    itemId: created.itemId,
    updates: {
      quantity: 12,
      cost: 1.25,
      minimumQuantity: 4,
      unit: "pack"
    },
    reason: "  Corrected packaging  ",
    expectedLastEventId: created.item.lastEventId
  });
  assert.equal(result.status, "edited");

  const item = (await getDoc(doc(db, "medicines", created.itemId))).data();
  assert.equal(item.quantity, 12);
  assert.equal(item.cost, 1.25);
  assert.equal(item.minimumQuantity, 4);
  assert.equal(item.unit, "pack");
  assert.equal(item.lastOp, "edit");
  assert.ok(item.updatedAt.isEqual(beforeUpdatedAt));

  const event = (
    await getDoc(
      doc(db, "inventoryHistory", "medicines", "events", item.lastEventId)
    )
  ).data();
  assert.equal(event.type, "edit");
  assert.equal(event.unit, "pack");
  assert.deepEqual(event.before, {
    quantity: 10,
    cost: 2,
    minimumQuantity: 3,
    unit: "g"
  });
  assert.deepEqual(event.after, {
    quantity: 12,
    cost: 1.25,
    minimumQuantity: 4,
    unit: "pack"
  });
  assert.equal(event.reason, "Corrected packaging");
});

test("deleteItem writes a deterministic del_ event with a bounded seven-key snapshot", async () => {
  const created = await createSeedItem("delete-single", {
    quantity: 2.5,
    cost: 4,
    minimumQuantity: 1
  });
  const lastEventId = created.item.lastEventId;

  const result = await deleteItem({
    category: "seeds",
    itemId: created.itemId,
    reason: "Removed expired batch",
    expectedLastEventId: lastEventId
  });
  assert.equal(result.status, "deleted");

  assert.equal(await adminGetDocument(`seeds/${created.itemId}`), null);

  const event = await adminGetDocument(
    `inventoryHistory/seeds/events/del_${lastEventId}`
  );
  assert.ok(event, "expected deterministic delete event");
  assert.equal(event.type, "delete");
  assert.equal(event.category, "seeds");
  assert.equal(event.itemId, created.itemId);
  assert.equal(event.unit, "kg");
  assert.equal(event.deletedQuantity, 2.5);
  assert.equal(event.unitCost, 4);
  assert.equal(event.reason, "Removed expired batch");
  assert.equal(event.actorUid, rootUser.uid);
  assert.equal(event.actorName, rootUser.displayName);
  assert.deepEqual(
    Object.keys(event.itemSnapshot).sort(),
    ["category", "cost", "itemId", "itemLabel", "quantity", "reason", "unit"]
  );
  assert.equal(event.itemSnapshot.category, "seeds");
  assert.equal(event.itemSnapshot.itemId, created.itemId);
  assert.equal(event.itemSnapshot.unit, "kg");
  assert.equal(event.itemSnapshot.quantity, 2.5);
  assert.equal(event.itemSnapshot.cost, 4);
  assert.equal(event.itemSnapshot.reason, "Removed expired batch");
});

test("stale expectedLastEventId rejects restock with inventory/concurrency-conflict", async () => {
  const created = await createSeedItem("stale-restock", {
    quantity: 1,
    minimumQuantity: 2
  });
  const staleId = created.item.lastEventId;

  const rotated = await restockItem({
    category: "seeds",
    itemId: created.itemId,
    quantityToAdd: 1,
    unitCost: 3,
    expectedLastEventId: staleId
  });
  assert.equal(rotated.quantity, 2);

  const error = await expectError(
    restockItem({
      category: "seeds",
      itemId: created.itemId,
      quantityToAdd: 1,
      unitCost: 3,
      expectedLastEventId: staleId
    }),
    "inventory/concurrency-conflict"
  );

  const liveItem = error.details.liveItem;
  assert.equal(liveItem.id, created.itemId);
  assert.equal(liveItem.categoryId, "seeds");
  assert.equal(liveItem.quantity, 2);
  assert.notEqual(liveItem.lastEventId, staleId);
});

test("stale expectedLastEventId rejects dispense with inventory/concurrency-conflict", async () => {
  const created = await createSeedItem("stale-dispense", {
    quantity: 5,
    minimumQuantity: 0
  });
  const staleId = created.item.lastEventId;

  const rotated = await dispenseItem({
    category: "seeds",
    itemId: created.itemId,
    quantityToDispense: 1,
    expectedLastEventId: staleId
  });
  assert.equal(rotated.quantity, 4);

  const error = await expectError(
    dispenseItem({
      category: "seeds",
      itemId: created.itemId,
      quantityToDispense: 1,
      expectedLastEventId: staleId
    }),
    "inventory/concurrency-conflict"
  );

  assert.equal(error.details.liveItem.id, created.itemId);
  assert.equal(error.details.liveItem.quantity, 4);
  assert.notEqual(error.details.liveItem.lastEventId, staleId);
});

test("stale expectedLastEventId rejects edit with inventory/concurrency-conflict", async () => {
  const created = await createSeedItem("stale-edit", {
    quantity: 5,
    minimumQuantity: 0
  });
  const staleId = created.item.lastEventId;

  const rotated = await editItem({
    category: "seeds",
    itemId: created.itemId,
    updates: {
      quantity: 6,
      cost: 11,
      minimumQuantity: 2,
      unit: "kg"
    },
    reason: "First correction",
    expectedLastEventId: staleId
  });
  assert.equal(rotated.status, "edited");

  const error = await expectError(
    editItem({
      category: "seeds",
      itemId: created.itemId,
      updates: {
        quantity: 7,
        cost: 12,
        minimumQuantity: 2,
        unit: "kg"
      },
      reason: "Second correction",
      expectedLastEventId: staleId
    }),
    "inventory/concurrency-conflict"
  );

  assert.equal(error.details.liveItem.id, created.itemId);
  assert.equal(error.details.liveItem.quantity, 6);
  assert.notEqual(error.details.liveItem.lastEventId, staleId);
});

test("stale expectedLastEventId rejects delete with inventory/concurrency-conflict", async () => {
  const created = await createSeedItem("stale-delete", {
    quantity: 5,
    minimumQuantity: 0
  });
  const staleId = created.item.lastEventId;

  const rotated = await dispenseItem({
    category: "seeds",
    itemId: created.itemId,
    quantityToDispense: 1,
    expectedLastEventId: staleId
  });
  assert.equal(rotated.quantity, 4);

  const error = await expectError(
    deleteItem({
      category: "seeds",
      itemId: created.itemId,
      reason: "Stale delete attempt",
      expectedLastEventId: staleId
    }),
    "inventory/concurrency-conflict"
  );

  assert.equal(error.details.liveItem.id, created.itemId);
  assert.equal(error.details.liveItem.quantity, 4);
  assert.notEqual(error.details.liveItem.lastEventId, staleId);

  const stillThere = await adminGetDocument(`seeds/${created.itemId}`);
  assert.equal(stillThere.quantity, 4);
});
