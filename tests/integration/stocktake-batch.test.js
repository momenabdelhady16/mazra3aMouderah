import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { collection, doc, getDoc, getDocs, query, where } from "firebase/firestore";
import {
  closeTestClient,
  createTestAuthUser,
  db,
  signInTestUser
} from "../helpers/test-client.js";
import {
  createItem,
  dispenseItem,
  editItem,
  submitStocktakeBatch
} from "../../src/services/inventoryCommands.js";

const runSuffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const PASSWORD = "Stocktake123!";
const EVENT_ID_PATTERN = /^[0-9]{8}T[0-9]{6}Z_[a-z0-9]{8}$/;
const SESSION_ID_PATTERN = /^stk_[0-9]{8}T[0-9]{6}Z_[a-z0-9]{8}$/;

let rootUser = null;
let adjustUser = null;
let dispenseOnlyUser = null;
let counter = 0;

function nextName(prefix) {
  counter += 1;
  return `stk-${runSuffix}-${counter}-${prefix}`;
}

async function signInRoot() {
  await signInTestUser(rootUser.email, rootUser.password);
}

async function seedMedicine(label, overrides = {}) {
  await signInRoot();
  const identity = {
    tradeName: nextName(label),
    activeIngredient: "Amoxicillin",
    concentration: "250mg"
  };
  const created = await createItem({
    category: "medicines",
    identity,
    unit: "g",
    quantity: 10,
    cost: 4.5,
    minimumQuantity: 2,
    ...overrides
  });
  const snap = await getDoc(doc(db, "medicines", created.itemId));
  return { itemId: created.itemId, item: snap.data() };
}

async function seedSeedling(label, overrides = {}) {
  await signInRoot();
  const identity = {
    type: nextName(label),
    strain: "Hybrid"
  };
  const created = await createItem({
    category: "seedlings",
    identity,
    unit: "seedling",
    quantity: 10,
    cost: 3,
    minimumQuantity: 2,
    ...overrides
  });
  const snap = await getDoc(doc(db, "seedlings", created.itemId));
  return { itemId: created.itemId, item: snap.data() };
}

async function seedSeed(label, overrides = {}) {
  await signInRoot();
  const identity = {
    type: nextName(label),
    strain: "Spring"
  };
  const created = await createItem({
    category: "seeds",
    identity,
    unit: "kg",
    quantity: 5,
    cost: 12,
    minimumQuantity: 1,
    ...overrides
  });
  const snap = await getDoc(doc(db, "seeds", created.itemId));
  return { itemId: created.itemId, item: snap.data() };
}

async function getEventsForItem(category, itemId) {
  const snap = await getDocs(
    query(collection(db, "inventoryHistory", category, "events"), where("itemId", "==", itemId))
  );
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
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
    email: `stk-root-${runSuffix}@example.test`,
    password: PASSWORD,
    displayName: `Stocktake Root ${runSuffix}`,
    isRoot: true,
    permissions: []
  });
  adjustUser = await createTestAuthUser({
    email: `stk-adjust-${runSuffix}@example.test`,
    password: PASSWORD,
    displayName: `Stocktake Auditor ${runSuffix}`,
    isRoot: false,
    permissions: ["read", "adjust"]
  });
  dispenseOnlyUser = await createTestAuthUser({
    email: `stk-dispense-${runSuffix}@example.test`,
    password: PASSWORD,
    displayName: `Stocktake Dispenser ${runSuffix}`,
    isRoot: false,
    permissions: ["read", "dispense"]
  });
});

after(async () => {
  await closeTestClient();
});

test("submitStocktakeBatch commits multi-row signed deltas with shared stocktakeSessionId and skips unchanged rows", async () => {
  const itemUp = await seedMedicine("up", { unit: "g", quantity: 10.25, cost: 5, minimumQuantity: 2 });
  const itemZero = await seedMedicine("zero", { unit: "pack", quantity: 5, cost: 8, minimumQuantity: 1 });
  const itemSame = await seedMedicine("same", { unit: "l", quantity: 4.5, cost: 6, minimumQuantity: 1 });

  await signInTestUser(adjustUser.email, adjustUser.password);

  const result = await submitStocktakeBatch({
    category: "medicines",
    reason: "  Monthly   shelf audit  ",
    rows: [
      {
        itemId: itemUp.itemId,
        expectedLastEventId: itemUp.item.lastEventId,
        expectedQuantity: itemUp.item.quantity,
        expectedUnit: itemUp.item.unit,
        actualQuantity: 12.5
      },
      {
        itemId: itemZero.itemId,
        expectedLastEventId: itemZero.item.lastEventId,
        expectedQuantity: itemZero.item.quantity,
        expectedUnit: itemZero.item.unit,
        actualQuantity: 0,
        reason: "  Expired   packs removed  "
      },
      {
        itemId: itemSame.itemId,
        expectedLastEventId: itemSame.item.lastEventId,
        expectedQuantity: itemSame.item.quantity,
        expectedUnit: itemSame.item.unit,
        actualQuantity: 4.5
      }
    ]
  });

  assert.match(result.stocktakeSessionId, SESSION_ID_PATTERN);
  assert.equal(result.succeeded.length, 2);
  assert.equal(result.conflicts.length, 0);
  assert.equal(result.errors.length, 0);

  const byId = new Map(result.succeeded.map(entry => [entry.itemId, entry]));
  assert.equal(byId.get(itemUp.itemId).delta, 2.25);
  assert.equal(byId.get(itemZero.itemId).delta, -5);
  assert.match(byId.get(itemUp.itemId).eventId, EVENT_ID_PATTERN);
  assert.match(byId.get(itemZero.itemId).eventId, EVENT_ID_PATTERN);

  await signInRoot();

  const liveUp = (await getDoc(doc(db, "medicines", itemUp.itemId))).data();
  assert.equal(liveUp.quantity, 12.5);
  assert.equal(liveUp.unit, "g");
  assert.equal(liveUp.cost, 5);
  assert.equal(liveUp.minimumQuantity, 2);
  assert.equal(liveUp.lastOp, "stocktake");
  assert.equal(liveUp.lastEventId, byId.get(itemUp.itemId).eventId);
  assert.ok(liveUp.updatedAt.toMillis() >= itemUp.item.updatedAt.toMillis());

  const liveZero = (await getDoc(doc(db, "medicines", itemZero.itemId))).data();
  assert.equal(liveZero.quantity, 0);
  assert.equal(liveZero.unit, "pack");
  assert.equal(liveZero.lastOp, "stocktake");
  assert.equal(liveZero.lastEventId, byId.get(itemZero.itemId).eventId);

  const liveSame = (await getDoc(doc(db, "medicines", itemSame.itemId))).data();
  assert.equal(liveSame.quantity, 4.5);
  assert.equal(liveSame.lastEventId, itemSame.item.lastEventId);
  assert.equal(liveSame.lastOp, undefined);

  const upEvent = (
    await getDoc(doc(db, "inventoryHistory", "medicines", "events", liveUp.lastEventId))
  ).data();
  assert.equal(upEvent.type, "stocktake");
  assert.equal(upEvent.before, 10.25);
  assert.equal(upEvent.after, 12.5);
  assert.equal(upEvent.delta, 2.25);
  assert.equal(upEvent.reason, "Monthly shelf audit");
  assert.equal(upEvent.stocktakeSessionId, result.stocktakeSessionId);
  assert.equal(upEvent.actorUid, adjustUser.uid);
  assert.equal(upEvent.actorName, adjustUser.displayName);

  const zeroEvent = (
    await getDoc(doc(db, "inventoryHistory", "medicines", "events", liveZero.lastEventId))
  ).data();
  assert.equal(zeroEvent.type, "stocktake");
  assert.equal(zeroEvent.before, 5);
  assert.equal(zeroEvent.after, 0);
  assert.equal(zeroEvent.delta, -5);
  assert.equal(zeroEvent.reason, "Expired packs removed");
  assert.equal(zeroEvent.stocktakeSessionId, result.stocktakeSessionId);
});

test("submitStocktakeBatch executes >10 rows cleanly through bounded concurrency pool", async () => {
  const seeded = [];
  for (let i = 0; i < 14; i += 1) {
    seeded.push(await seedSeed(`pool-${i}`, { quantity: 10 }));
  }

  await signInTestUser(adjustUser.email, adjustUser.password);
  const result = await submitStocktakeBatch({
    category: "seeds",
    reason: "Pool stress test",
    rows: seeded.map((entry, idx) => ({
      itemId: entry.itemId,
      expectedLastEventId: entry.item.lastEventId,
      expectedQuantity: 10,
      expectedUnit: "kg",
      actualQuantity: 10 + idx + 1
    }))
  });

  assert.match(result.stocktakeSessionId, SESSION_ID_PATTERN);
  assert.equal(result.succeeded.length, 14);
  assert.equal(result.conflicts.length, 0);
  assert.equal(result.errors.length, 0);
});

test("submitStocktakeBatch rejects >100 changed rows with zero Firestore writes", async () => {
  const real = await seedSeed("cap-real", { quantity: 5 });

  const rows = [
    {
      itemId: real.itemId,
      expectedLastEventId: real.item.lastEventId,
      expectedQuantity: real.item.quantity,
      expectedUnit: real.item.unit,
      actualQuantity: 9
    },
    ...Array.from({ length: 100 }, (_, i) => ({
      itemId: `synthetic-${i}::strain`,
      expectedLastEventId: `20261209T000000Z_syn${String(i).padStart(5, "0")}`,
      expectedQuantity: 1,
      expectedUnit: "kg",
      actualQuantity: 2
    }))
  ];

  await expectError(
    submitStocktakeBatch({ category: "seeds", reason: "Over cap", rows }),
    "inventory/stocktake-batch-limit-exceeded"
  );

  const live = (await getDoc(doc(db, "seeds", real.itemId))).data();
  assert.equal(live.quantity, 5);
  assert.equal(live.lastEventId, real.item.lastEventId);
});

test("submitStocktakeBatch aborts upfront on any invalid row without writing valid sibling rows", async () => {
  const validItem = await seedSeedling("abort-valid", { quantity: 10 });
  const invalidItem = await seedSeedling("abort-invalid", { quantity: 10 });

  const error = await expectError(
    submitStocktakeBatch({
      category: "seedlings",
      reason: "Upfront abort check",
      rows: [
        {
          itemId: validItem.itemId,
          expectedLastEventId: validItem.item.lastEventId,
          expectedQuantity: 10,
          expectedUnit: "seedling",
          actualQuantity: 7
        },
        {
          itemId: invalidItem.itemId,
          expectedLastEventId: invalidItem.item.lastEventId,
          expectedQuantity: 10,
          expectedUnit: "seedling",
          actualQuantity: 6.5
        }
      ]
    }),
    "inventory/invalid-quantity"
  );

  assert.ok(error.details?.rowErrors?.some(e => e.itemId === invalidItem.itemId));

  const liveValid = (await getDoc(doc(db, "seedlings", validItem.itemId))).data();
  assert.equal(liveValid.quantity, 10);
  assert.equal(liveValid.lastEventId, validItem.item.lastEventId);

  const events = await getEventsForItem("seedlings", validItem.itemId);
  assert.equal(events.length, 1);
  assert.equal(events[0].type, "purchase");
});

test("submitStocktakeBatch rejects unit changes upfront with zero writes", async () => {
  const untouched = await seedMedicine("unit-sibling", { unit: "g", quantity: 10 });
  const tampered = await seedMedicine("unit-tamper", { unit: "g", quantity: 10 });

  await expectError(
    submitStocktakeBatch({
      category: "medicines",
      reason: "Unit tamper check",
      rows: [
        {
          itemId: untouched.itemId,
          expectedLastEventId: untouched.item.lastEventId,
          expectedQuantity: 10,
          expectedUnit: "g",
          actualQuantity: 8
        },
        {
          itemId: tampered.itemId,
          expectedLastEventId: tampered.item.lastEventId,
          expectedQuantity: 10,
          expectedUnit: "g",
          actualQuantity: 9,
          unit: "l"
        }
      ]
    }),
    "inventory/field-not-editable"
  );

  for (const seeded of [untouched, tampered]) {
    const live = (await getDoc(doc(db, "medicines", seeded.itemId))).data();
    assert.equal(live.quantity, 10);
    assert.equal(live.unit, "g");
    assert.equal(live.lastEventId, seeded.item.lastEventId);
    const events = await getEventsForItem("medicines", seeded.itemId);
    assert.equal(events.length, 1);
  }
});

test("submitStocktakeBatch isolates partial concurrency conflicts (lastEventId, quantity, unit) and missing items", async () => {
  const ok1 = await seedMedicine("iso-ok1", { unit: "g", quantity: 10 });
  const staleEvent = await seedMedicine("iso-stale-event", { unit: "g", quantity: 10 });
  const staleUnitEdit = await seedMedicine("iso-stale-unit-edit", { unit: "g", quantity: 10 });
  const wrongExpectedQty = await seedMedicine("iso-wrong-qty", { unit: "g", quantity: 10 });
  const wrongExpectedUnit = await seedMedicine("iso-wrong-unit", { unit: "g", quantity: 10 });
  const ok2 = await seedMedicine("iso-ok2", { unit: "g", quantity: 10 });

  await dispenseItem({
    category: "medicines",
    itemId: staleEvent.itemId,
    quantityToDispense: 3
  });
  await editItem({
    category: "medicines",
    itemId: staleUnitEdit.itemId,
    updates: {
      quantity: 10,
      cost: staleUnitEdit.item.cost,
      minimumQuantity: staleUnitEdit.item.minimumQuantity,
      unit: "l"
    },
    reason: "Fix unit before stocktake",
    expectedLastEventId: staleUnitEdit.item.lastEventId
  });

  await signInTestUser(adjustUser.email, adjustUser.password);

  const result = await submitStocktakeBatch({
    category: "medicines",
    reason: "Partial conflict isolation",
    rows: [
      {
        itemId: ok1.itemId,
        expectedLastEventId: ok1.item.lastEventId,
        expectedQuantity: 10,
        expectedUnit: "g",
        actualQuantity: 14
      },
      {
        itemId: staleEvent.itemId,
        expectedLastEventId: staleEvent.item.lastEventId,
        expectedQuantity: 10,
        expectedUnit: "g",
        actualQuantity: 8
      },
      {
        itemId: staleUnitEdit.itemId,
        expectedLastEventId: staleUnitEdit.item.lastEventId,
        expectedQuantity: 10,
        expectedUnit: "g",
        actualQuantity: 9
      },
      {
        itemId: wrongExpectedQty.itemId,
        expectedLastEventId: wrongExpectedQty.item.lastEventId,
        expectedQuantity: 9,
        expectedUnit: "g",
        actualQuantity: 12
      },
      {
        itemId: wrongExpectedUnit.itemId,
        expectedLastEventId: wrongExpectedUnit.item.lastEventId,
        expectedQuantity: 10,
        expectedUnit: "l",
        actualQuantity: 11
      },
      {
        itemId: `missing-${runSuffix}::none`,
        expectedLastEventId: "20261209T000000Z_missing1",
        expectedQuantity: 5,
        expectedUnit: "g",
        actualQuantity: 4
      },
      {
        itemId: ok2.itemId,
        expectedLastEventId: ok2.item.lastEventId,
        expectedQuantity: 10,
        expectedUnit: "g",
        actualQuantity: 6
      }
    ]
  });

  const succeededIds = result.succeeded.map(r => r.itemId).sort();
  assert.deepEqual(succeededIds, [ok1.itemId, ok2.itemId].sort());

  const conflictsById = new Map(result.conflicts.map(c => [c.itemId, c]));
  assert.equal(conflictsById.size, 4);
  assert.equal(conflictsById.get(staleEvent.itemId)?.code, "inventory/concurrency-conflict");
  assert.equal(conflictsById.get(staleEvent.itemId)?.liveItem?.quantity, 7);
  assert.equal(conflictsById.get(staleUnitEdit.itemId)?.code, "inventory/concurrency-conflict");
  assert.equal(conflictsById.get(staleUnitEdit.itemId)?.liveItem?.unit, "l");
  assert.equal(conflictsById.get(wrongExpectedQty.itemId)?.code, "inventory/concurrency-conflict");
  assert.equal(conflictsById.get(wrongExpectedQty.itemId)?.liveItem?.quantity, 10);
  assert.equal(conflictsById.get(wrongExpectedUnit.itemId)?.code, "inventory/concurrency-conflict");
  assert.equal(conflictsById.get(wrongExpectedUnit.itemId)?.liveItem?.unit, "g");

  assert.equal(result.errors.length, 1);
  assert.equal(result.errors[0].itemId, `missing-${runSuffix}::none`);
  assert.equal(result.errors[0].code, "inventory/item-not-found");

  await signInRoot();
  assert.equal((await getDoc(doc(db, "medicines", ok1.itemId))).data().quantity, 14);
  assert.equal((await getDoc(doc(db, "medicines", ok2.itemId))).data().quantity, 6);
  assert.equal((await getDoc(doc(db, "medicines", staleEvent.itemId))).data().quantity, 7);
  assert.equal((await getDoc(doc(db, "medicines", staleUnitEdit.itemId))).data().unit, "l");
  assert.equal((await getDoc(doc(db, "medicines", wrongExpectedQty.itemId))).data().quantity, 10);
  assert.equal((await getDoc(doc(db, "medicines", wrongExpectedUnit.itemId))).data().quantity, 10);
});

test("submitStocktakeBatch enforces adjust RBAC permission via firestore.rules", async () => {
  const item = await seedSeed("rbac-deny", { quantity: 10 });

  await signInTestUser(dispenseOnlyUser.email, dispenseOnlyUser.password);

  const result = await submitStocktakeBatch({
    category: "seeds",
    reason: "Unauthorized stocktake attempt",
    rows: [
      {
        itemId: item.itemId,
        expectedLastEventId: item.item.lastEventId,
        expectedQuantity: 10,
        expectedUnit: "kg",
        actualQuantity: 4
      }
    ]
  });

  assert.equal(result.succeeded.length, 0);
  assert.equal(result.conflicts.length, 0);
  assert.equal(result.errors.length, 1);
  assert.equal(result.errors[0].itemId, item.itemId);
  assert.equal(result.errors[0].code, "permission-denied");

  await signInRoot();
  const live = (await getDoc(doc(db, "seeds", item.itemId))).data();
  assert.equal(live.quantity, 10);
  assert.equal(live.lastEventId, item.item.lastEventId);
});
