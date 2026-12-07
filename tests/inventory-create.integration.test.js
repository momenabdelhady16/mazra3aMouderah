import test from "node:test";
import assert from "node:assert/strict";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
} from "firebase/firestore";
import { createItem } from "../src/services/inventoryService.js";
import {
  closeTestClient,
  db,
  hasTestCredentials,
  signInTestAccount,
} from "./helpers/test-client.js";

const NOT_RUN = !hasTestCredentials();

const ITEM_FIELDS = [
  "cost",
  "lastEventId",
  "minimumQuantity",
  "previousDates",
  "quantity",
  "searchText",
  "strain",
  "type",
  "unit",
  "updatedAt",
];

test(
  "inventory create: writes the item and one purchase event, then rejects a duplicate identity",
  { skip: NOT_RUN ? "NOT RUN: TEST_AUTH_EMAIL/TEST_AUTH_PASSWORD are not set" : false },
  async (t) => {
    t.after(closeTestClient);

    const client = await signInTestAccount();
    assert.ok(client?.user?.uid, "expected a signed-in root test account");

    const stamp = Date.now();
    const identity = {
      type: `zz_test_${stamp}`,
      strain: `zz_test_strain_${Math.random().toString(36).slice(2, 10)}`,
    };
    const input = {
      category: "seeds",
      identity,
      unit: "kg",
      quantity: 0,
      cost: 0,
      minimumQuantity: 5,
    };

    const itemId = await createItem(input);
    const itemRef = doc(db, "seeds", itemId);
    const eventQuery = query(
      collection(db, "inventoryHistory", "seeds", "events"),
      where("itemId", "==", itemId)
    );

    console.log(`[inventory-create] item path: seeds/${itemId}`);

    const itemSnapshot = await getDoc(itemRef);
    assert.ok(itemSnapshot.exists(), "expected the created item document to exist");
    const item = itemSnapshot.data();

    assert.deepEqual(Object.keys(item).sort(), ITEM_FIELDS);

    assert.equal(item.type, identity.type);
    assert.equal(item.strain, identity.strain);
    assert.equal(item.quantity, 0);
    assert.equal(item.unit, "kg");
    assert.equal(item.cost, 0);
    assert.equal(item.minimumQuantity, 5);
    assert.equal(typeof item.minimumQuantity, "number");
    assert.ok(Array.isArray(item.previousDates));
    assert.deepEqual(item.previousDates, []);
    assert.equal(typeof item.lastEventId, "string");
    assert.ok(item.lastEventId);
    assert.equal(typeof item.searchText, "string");
    assert.ok(item.updatedAt && typeof item.updatedAt.toMillis === "function");

    assert.equal(item.id, undefined);
    assert.equal(item.name, undefined);
    assert.equal(item.categoryId, undefined);
    assert.equal(item.ownerUid, undefined);
    assert.equal(item.createdAt, undefined);

    const eventsSnapshot = await getDocs(eventQuery);
    assert.equal(eventsSnapshot.size, 1, "expected exactly one purchase event for the item");

    const eventDoc = eventsSnapshot.docs[0];
    const event = eventDoc.data();

    console.log(
      `[inventory-create] event path: inventoryHistory/seeds/events/${eventDoc.id}`
    );

    assert.equal(eventDoc.id, item.lastEventId);
    assert.equal(event.category, "seeds");
    assert.equal(event.itemId, itemId);
    assert.equal(event.type, "purchase");
    assert.equal(event.quantityAdded, 0);
    assert.equal(event.unitCost, 0);
    assert.equal(event.movementTotal, 0);
    assert.equal(event.after, 0);
    assert.equal(event.actorUid, client.user.uid);
    assert.equal(typeof event.actorName, "string");
    assert.ok(event.actorName);
    assert.ok(event.occurredAt && typeof event.occurredAt.toMillis === "function");

    await assert.rejects(
      () => createItem(input),
      (error) => error?.code === "inventory/item-already-exists",
      "expected the duplicate identity to be rejected"
    );

    const eventsAfterRetry = await getDocs(eventQuery);
    assert.equal(
      eventsAfterRetry.size,
      1,
      "expected no extra event for the item after the duplicate attempt"
    );

    const itemAfterRetry = await getDoc(itemRef);
    assert.ok(itemAfterRetry.exists());
    assert.equal(itemAfterRetry.data().lastEventId, item.lastEventId);
    assert.equal(
      itemAfterRetry.data().updatedAt.toMillis(),
      item.updatedAt.toMillis(),
      "expected the rejected duplicate to leave the item unchanged"
    );
  }
);
