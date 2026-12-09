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
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  collectionGroup,
  query,
  where,
  getDocs,
  writeBatch,
  serverTimestamp,
  Timestamp
} from "firebase/firestore";

const PROJECT_ID = "demo-mazra3a";
const RULES = readFileSync(new URL("../../firestore.rules", import.meta.url), "utf8");

const ITEM_ID = "rbac::tomato";
const LABEL = "Tomato \u2014 Roma";
const SEED_TS = Timestamp.fromMillis(1_700_000_000_000);
const PREV_EVENT_ID = "rbac-prev-event";

let testEnv;
let eventCounter = 0;

function nextEventId() {
  eventCounter += 1;
  const suffix = eventCounter.toString(36).padStart(8, "0").slice(-8);
  return `20260101T010101Z_${suffix}`;
}

before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { rules: RULES }
  });
});

after(async () => {
  if (testEnv) await testEnv.cleanup();
});

function dbAs(uid) {
  return testEnv.authenticatedContext(uid).firestore();
}

function userData(overrides = {}) {
  return {
    displayName: "Alice",
    email: "alice@example.com",
    disabled: false,
    permissions: ["read"],
    ...overrides
  };
}

async function seedUser(uid, overrides = {}) {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), "users", uid), userData(overrides));
  });
}

async function seedItemAt(category, itemId, data) {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), category, itemId), data);
  });
}

async function seedEventAt(category, eventId, data) {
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

function newItemData({ quantity = 1, cost = 10, minimumQuantity = 0, lastEventId }) {
  return {
    type: "Tomato",
    strain: "Roma",
    groupKey: "tomato",
    sortKey: "roma",
    searchText: "tomato roma",
    quantity,
    unit: "kg",
    cost,
    minimumQuantity,
    updatedAt: serverTimestamp(),
    lastEventId
  };
}

function dispenseEvent(uid, displayName, overrides = {}) {
  return {
    category: "seeds",
    itemId: ITEM_ID,
    itemLabel: LABEL,
    unit: "kg",
    type: "dispense",
    actorUid: uid,
    actorName: displayName,
    occurredAt: serverTimestamp(),
    before: 5,
    quantityDispensed: 2,
    after: 3,
    ...overrides
  };
}

async function seedSeedItem(overrides = {}) {
  await seedItemAt("seeds", ITEM_ID, itemData(overrides));
}

test("unauthenticated clients cannot read inventory", async () => {
  await seedSeedItem();
  const db = testEnv.unauthenticatedContext().firestore();
  await assertFails(getDoc(doc(db, "seeds", ITEM_ID)));
});

test("missing /users/{uid} fails closed", async () => {
  await seedSeedItem();
  const db = dbAs("rbac-ghost");
  await assertFails(getDoc(doc(db, "seeds", ITEM_ID)));
});

test("disabled user fails closed", async () => {
  await seedUser("rbac-disabled", { disabled: true });
  await seedSeedItem();
  await assertFails(getDoc(doc(dbAs("rbac-disabled"), "seeds", ITEM_ID)));
});

test("empty displayName fails closed", async () => {
  await seedUser("rbac-empty-name", { displayName: "" });
  await seedSeedItem();
  await assertFails(getDoc(doc(dbAs("rbac-empty-name"), "seeds", ITEM_ID)));
});

test("whitespace-only displayName fails closed", async () => {
  await seedUser("rbac-ws-name", { displayName: "   " });
  await seedSeedItem();
  await assertFails(getDoc(doc(dbAs("rbac-ws-name"), "seeds", ITEM_ID)));
});

test("active user without 'read' fails closed", async () => {
  await seedUser("rbac-no-read", { permissions: ["dispense"] });
  await seedSeedItem();
  await assertFails(getDoc(doc(dbAs("rbac-no-read"), "seeds", ITEM_ID)));
});

test("user can read own profile and regular users cannot read others", async () => {
  await seedUser("rbac-self");
  await seedUser("rbac-other-profile", { displayName: "Bob" });

  await assertSucceeds(getDoc(doc(dbAs("rbac-self"), "users", "rbac-self")));
  await assertFails(getDoc(doc(dbAs("rbac-self"), "users", "rbac-other-profile")));
});

test("regular user cannot list /users", async () => {
  await seedUser("rbac-regular");
  await seedUser("rbac-other-list", { displayName: "Bob" });

  await assertFails(getDocs(collection(dbAs("rbac-regular"), "users")));
});

test("reports user can list /users", async () => {
  await seedUser("rbac-reports", { permissions: ["read", "reports"] });
  await seedUser("rbac-other-list2", { displayName: "Bob" });

  await assertSucceeds(getDocs(collection(dbAs("rbac-reports"), "users")));
});

test("isRoot can list /users", async () => {
  await seedUser("rbac-root", { isRoot: true, displayName: "Root" });
  await seedUser("rbac-other-list3", { displayName: "Bob" });

  await assertSucceeds(getDocs(collection(dbAs("rbac-root"), "users")));
});

test("client writes to /users are denied even for isRoot", async () => {
  await seedUser("rbac-root-write", { isRoot: true, displayName: "Root" });
  const db = dbAs("rbac-root-write");

  await assertFails(setDoc(doc(db, "users", "rbac-new-user"), userData({
    email: "new@example.com"
  })));
  await assertFails(updateDoc(doc(db, "users", "rbac-root-write"), {
    displayName: "Hacked"
  }));
  await assertFails(deleteDoc(doc(db, "users", "rbac-root-write")));
});

test("dispense-only user can dispense with a valid coupled event", async () => {
  await seedUser("rbac-dispenser", { displayName: "Disp", permissions: ["read", "dispense"] });
  await seedSeedItem({ quantity: 5, minimumQuantity: 0, lastEventId: PREV_EVENT_ID });

  const eventId = nextEventId();
  const db = dbAs("rbac-dispenser");
  const batch = writeBatch(db);
  batch.update(doc(db, "seeds", ITEM_ID), {
    quantity: 3,
    updatedAt: serverTimestamp(),
    lastOp: "dispense",
    lastEventId: eventId
  });
  batch.set(
    doc(db, "inventoryHistory", "seeds", "events", eventId),
    dispenseEvent("rbac-dispenser", "Disp")
  );

  await assertSucceeds(batch.commit());
});

test("dispense-only user is denied create", async () => {
  await seedUser("rbac-disp-create", { displayName: "Disp", permissions: ["read", "dispense"] });
  const eventId = nextEventId();
  const itemId = "rbac::create-denied";
  const db = dbAs("rbac-disp-create");
  const batch = writeBatch(db);
  batch.set(doc(db, "seeds", itemId), newItemData({ quantity: 1, cost: 10, lastEventId: eventId }));
  batch.set(doc(db, "inventoryHistory", "seeds", "events", eventId), {
    category: "seeds",
    itemId,
    itemLabel: LABEL,
    unit: "kg",
    type: "purchase",
    actorUid: "rbac-disp-create",
    actorName: "Disp",
    occurredAt: serverTimestamp(),
    quantityAdded: 1,
    unitCost: 10,
    movementTotal: 10,
    after: 1
  });

  await assertFails(batch.commit());
});

test("dispense-only user is denied restock", async () => {
  await seedUser("rbac-disp-restock", { displayName: "Disp", permissions: ["read", "dispense"] });
  await seedSeedItem({ quantity: 5, minimumQuantity: 10, lastEventId: PREV_EVENT_ID });

  const eventId = nextEventId();
  const db = dbAs("rbac-disp-restock");
  const batch = writeBatch(db);
  batch.update(doc(db, "seeds", ITEM_ID), {
    quantity: 6,
    cost: 10.25,
    updatedAt: serverTimestamp(),
    lastOp: "restock",
    lastEventId: eventId
  });
  batch.set(doc(db, "inventoryHistory", "seeds", "events", eventId), {
    category: "seeds",
    itemId: ITEM_ID,
    itemLabel: LABEL,
    unit: "kg",
    type: "restock",
    actorUid: "rbac-disp-restock",
    actorName: "Disp",
    occurredAt: serverTimestamp(),
    before: 5,
    quantityAdded: 1,
    after: 6,
    unitCost: 10.25,
    movementTotal: 10.25
  });

  await assertFails(batch.commit());
});

test("dispense-only user is denied edit", async () => {
  await seedUser("rbac-disp-edit", { displayName: "Disp", permissions: ["read", "dispense"] });
  await seedSeedItem({ quantity: 5, minimumQuantity: 0, lastEventId: PREV_EVENT_ID });

  const eventId = nextEventId();
  const db = dbAs("rbac-disp-edit");
  const batch = writeBatch(db);
  batch.update(doc(db, "seeds", ITEM_ID), {
    quantity: 6,
    cost: 10.25,
    minimumQuantity: 0,
    unit: "kg",
    lastOp: "edit",
    lastEventId: eventId
  });
  batch.set(doc(db, "inventoryHistory", "seeds", "events", eventId), {
    category: "seeds",
    itemId: ITEM_ID,
    itemLabel: LABEL,
    unit: "kg",
    type: "edit",
    actorUid: "rbac-disp-edit",
    actorName: "Disp",
    occurredAt: serverTimestamp(),
    before: { quantity: 5, cost: 10.25, minimumQuantity: 0, unit: "kg" },
    after: { quantity: 6, cost: 10.25, minimumQuantity: 0, unit: "kg" },
    reason: "correction"
  });

  await assertFails(batch.commit());
});

test("dispense-only user is denied stocktake (adjust)", async () => {
  await seedUser("rbac-disp-stocktake", { displayName: "Disp", permissions: ["read", "dispense"] });
  await seedSeedItem({ quantity: 5, minimumQuantity: 0, lastEventId: PREV_EVENT_ID });

  const eventId = nextEventId();
  const db = dbAs("rbac-disp-stocktake");
  const batch = writeBatch(db);
  batch.update(doc(db, "seeds", ITEM_ID), {
    quantity: 3.5,
    updatedAt: serverTimestamp(),
    lastOp: "stocktake",
    lastEventId: eventId
  });
  batch.set(doc(db, "inventoryHistory", "seeds", "events", eventId), {
    category: "seeds",
    itemId: ITEM_ID,
    itemLabel: LABEL,
    unit: "kg",
    type: "stocktake",
    actorUid: "rbac-disp-stocktake",
    actorName: "Disp",
    occurredAt: serverTimestamp(),
    before: 5,
    after: 3.5,
    delta: -1.5,
    reason: "count",
    stocktakeSessionId: "session-1"
  });

  await assertFails(batch.commit());
});

test("dispense-only user is denied delete", async () => {
  await seedUser("rbac-disp-delete", { displayName: "Disp", permissions: ["read", "dispense"] });
  await seedSeedItem({ quantity: 4, cost: 10.25, lastEventId: PREV_EVENT_ID });

  const db = dbAs("rbac-disp-delete");
  const batch = writeBatch(db);
  batch.delete(doc(db, "seeds", ITEM_ID));
  batch.set(doc(db, "inventoryHistory", "seeds", "events", `del_${PREV_EVENT_ID}`), {
    category: "seeds",
    itemId: ITEM_ID,
    itemLabel: LABEL,
    unit: "kg",
    type: "delete",
    actorUid: "rbac-disp-delete",
    actorName: "Disp",
    occurredAt: serverTimestamp(),
    deletedQuantity: 4,
    unitCost: 10.25,
    reason: "spoiled",
    itemSnapshot: {
      category: "seeds",
      itemId: ITEM_ID,
      itemLabel: LABEL,
      unit: "kg",
      quantity: 4,
      cost: 10.25,
      reason: "spoiled"
    }
  });

  await assertFails(batch.commit());
});

test("dispense-only user is denied listing /users", async () => {
  await seedUser("rbac-disp-list", { displayName: "Disp", permissions: ["read", "dispense"] });
  await assertFails(getDocs(collection(dbAs("rbac-disp-list"), "users")));
});

test("read-only user can query own events but not others or all events", async () => {
  await seedUser("rbac-reader", { displayName: "Reader" });
  const ownEventId = nextEventId();
  const otherEventId = nextEventId();
  await seedEventAt("seeds", ownEventId, {
    category: "seeds",
    itemId: ITEM_ID,
    itemLabel: LABEL,
    unit: "kg",
    type: "purchase",
    actorUid: "rbac-reader",
    actorName: "Reader",
    occurredAt: SEED_TS
  });
  await seedEventAt("seeds", otherEventId, {
    category: "seeds",
    itemId: ITEM_ID,
    itemLabel: LABEL,
    unit: "kg",
    type: "purchase",
    actorUid: "rbac-other-actor",
    actorName: "Other",
    occurredAt: SEED_TS
  });

  const db = dbAs("rbac-reader");
  await assertSucceeds(getDocs(query(collectionGroup(db, "events"), where("actorUid", "==", "rbac-reader"))));
  await assertFails(getDocs(query(collectionGroup(db, "events"), where("actorUid", "==", "rbac-other-actor"))));
  await assertFails(getDocs(query(collectionGroup(db, "events"))));
});

test("reports user can read all events via collection group", async () => {
  await seedUser("rbac-reports-events", { permissions: ["read", "reports"] });
  const firstEventId = nextEventId();
  const secondEventId = nextEventId();
  await seedEventAt("seeds", firstEventId, {
    category: "seeds",
    itemId: ITEM_ID,
    itemLabel: LABEL,
    unit: "kg",
    type: "purchase",
    actorUid: "rbac-actor-a",
    actorName: "A",
    occurredAt: SEED_TS
  });
  await seedEventAt("seeds", secondEventId, {
    category: "seeds",
    itemId: ITEM_ID,
    itemLabel: LABEL,
    unit: "kg",
    type: "purchase",
    actorUid: "rbac-actor-b",
    actorName: "B",
    occurredAt: SEED_TS
  });

  await assertSucceeds(getDocs(collectionGroup(dbAs("rbac-reports-events"), "events")));
});

test("isRoot can read all events via collection group", async () => {
  await seedUser("rbac-root-events", { isRoot: true, displayName: "Root" });
  const firstEventId = nextEventId();
  await seedEventAt("seeds", firstEventId, {
    category: "seeds",
    itemId: ITEM_ID,
    itemLabel: LABEL,
    unit: "kg",
    type: "purchase",
    actorUid: "rbac-actor-c",
    actorName: "C",
    occurredAt: SEED_TS
  });

  await assertSucceeds(getDocs(collectionGroup(dbAs("rbac-root-events"), "events")));
});
