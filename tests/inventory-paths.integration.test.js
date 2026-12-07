import test from "node:test";
import assert from "node:assert/strict";
import { collection, doc, serverTimestamp, writeBatch } from "firebase/firestore";
import { listInventoryItems } from "../src/services/inventoryService.js";
import {
  closeTestClient,
  db,
  hasTestCredentials,
  signInTestAccount,
} from "./helpers/test-client.js";

const NOT_RUN = !hasTestCredentials();

function toActorName(user) {
  const displayName = String(user?.displayName ?? "").trim();
  const email = String(user?.email ?? "").trim();
  return (displayName || email).slice(0, 120);
}

test(
  "inventory read paths: listInventoryItems reads the direct seeds collection",
  { skip: NOT_RUN ? "NOT RUN: TEST_AUTH_EMAIL/TEST_AUTH_PASSWORD are not set" : false },
  async (t) => {
    t.after(closeTestClient);

    const client = await signInTestAccount();
    assert.ok(client?.user?.uid, "expected a signed-in root test account");

    const uid = client.user.uid;
    const actorName = toActorName(client.user);
    assert.ok(actorName, "expected the root test account to have a display name or email");

    const stamp = Date.now();
    const type = `zz_test_${stamp}`;
    const strain = `zz_test_strain_${Math.random().toString(36).slice(2, 10)}`;
    const itemId = `${type}::${strain}`;

    const itemRef = doc(db, "seeds", itemId);
    const eventRef = doc(collection(db, "inventoryHistory", "seeds", "events"));

    const batch = writeBatch(db);
    batch.set(itemRef, {
      type,
      strain,
      quantity: 1,
      unit: "kg",
      cost: 0,
      minimumQuantity: 0,
      searchText: `${type} ${strain}`,
      updatedAt: serverTimestamp(),
      previousDates: [],
      lastEventId: eventRef.id,
    });
    batch.set(eventRef, {
      category: "seeds",
      itemId,
      type: "purchase",
      actorUid: uid,
      actorName,
      occurredAt: serverTimestamp(),
      quantityAdded: 1,
      unitCost: 0,
      movementTotal: 0,
      after: 1,
    });

    await batch.commit();

    console.log(`[inventory-paths] item path: seeds/${itemId}`);
    console.log(`[inventory-paths] event path: inventoryHistory/seeds/events/${eventRef.id}`);

    const items = await listInventoryItems();
    const createdItem = items.find((item) => item.id === itemId && item.categoryId === "seeds");

    assert.ok(createdItem, "expected listInventoryItems to return the created seeds item");
    assert.equal(createdItem.id, itemId);
    assert.equal(createdItem.categoryId, "seeds");
    assert.equal(createdItem.lastEventId, eventRef.id);
    assert.equal(createdItem.type, type);
    assert.equal(createdItem.strain, strain);
    assert.equal(createdItem.quantity, 1);
    assert.equal(createdItem.unit, "kg");
    assert.equal(createdItem.cost, 0);
    assert.equal(createdItem.minimumQuantity, 0);
  }
);
