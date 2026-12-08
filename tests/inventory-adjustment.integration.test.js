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
import { adjustItemQuantity, createItem } from "../src/services/inventoryService.js";
import {
  closeTestClient,
  db,
  hasTestCredentials,
  signInTestAccount,
} from "./helpers/test-client.js";

const NOT_RUN = !hasTestCredentials();

const BOOKKEEPING_FIELDS = ["updatedAt", "previousDates", "lastOp", "lastEventId"];

function itemPath(category, itemId) {
  return `${category}/${itemId}`;
}

function eventPath(category, eventId) {
  return `inventoryHistory/${category}/events/${eventId}`;
}

async function readItem(category, itemId) {
  const snapshot = await getDoc(doc(db, category, itemId));
  assert.ok(
    snapshot.exists(),
    `expected item ${itemPath(category, itemId)} to exist`
  );
  return snapshot.data();
}

function readEvents(category, itemId) {
  return getDocs(
    query(
      collection(db, "inventoryHistory", category, "events"),
      where("itemId", "==", itemId)
    )
  );
}

function dataFields(item) {
  return Object.fromEntries(
    Object.entries(item).filter(([key]) => !BOOKKEEPING_FIELDS.includes(key))
  );
}

test(
  "inventory adjustment: corrects the balance and records the difference with a reason",
  { skip: NOT_RUN ? "NOT RUN: TEST_AUTH_EMAIL/TEST_AUTH_PASSWORD are not set" : false },
  async (t) => {
    t.after(closeTestClient);

    const client = await signInTestAccount();
    assert.ok(client?.user?.uid, "expected a signed-in root test account");

    const stamp = Date.now();
    const suffix = Math.random().toString(36).slice(2, 10);

    const itemId = await createItem({
      category: "seeds",
      identity: {
        type: `zz_test_${stamp}`,
        strain: `zz_test_strain_${suffix}`,
      },
      unit: "kg",
      quantity: 10,
      cost: 1,
      minimumQuantity: 2,
    });

    console.log(`[inventory-adjustment] item path: ${itemPath("seeds", itemId)}`);

    const original = await readItem("seeds", itemId);
    assert.equal(original.quantity, 10);
    assert.equal(original.cost, 1);
    assert.equal(original.minimumQuantity, 2);
    assert.equal(typeof original.lastEventId, "string");
    assert.ok(original.lastEventId);

    const purchaseDoc = await getDoc(
      doc(db, "inventoryHistory", "seeds", "events", original.lastEventId)
    );
    assert.ok(purchaseDoc.exists(), "expected the opening purchase event to exist");
    assert.equal(purchaseDoc.data().type, "purchase");
    console.log(
      `[inventory-adjustment] opening purchase event path: ${eventPath("seeds", original.lastEventId)}`
    );

    const eventsBefore = await readEvents("seeds", itemId);
    assert.equal(eventsBefore.size, 1, "expected only the opening purchase event");

    const firstReason = "count correction";
    await adjustItemQuantity({
      category: "seeds",
      itemId,
      newQuantity: 8,
      reason: firstReason,
    });

    const afterFirst = await readItem("seeds", itemId);
    assert.equal(afterFirst.quantity, 8);
    assert.equal(afterFirst.lastOp, "adjust");
    assert.equal(typeof afterFirst.lastEventId, "string");
    assert.ok(afterFirst.lastEventId);
    assert.ok(Array.isArray(afterFirst.previousDates));
    assert.equal(afterFirst.previousDates.length, 1);
    assert.equal(
      afterFirst.previousDates[0].toMillis(),
      original.updatedAt.toMillis(),
      "expected previousDates to contain the original updatedAt"
    );

    const originalData = dataFields(original);
    const afterFirstData = dataFields(afterFirst);
    assert.deepEqual(
      Object.keys(afterFirstData).sort(),
      Object.keys(originalData).sort()
    );
    for (const key of Object.keys(originalData)) {
      if (key === "quantity") continue;
      assert.deepEqual(
        afterFirstData[key],
        originalData[key],
        `expected ${key} to stay unchanged by the adjustment`
      );
    }

    const eventsAfterFirst = await readEvents("seeds", itemId);
    assert.equal(eventsAfterFirst.size, 2);
    const firstAdjustDocs = eventsAfterFirst.docs.filter(
      (eventDoc) => eventDoc.data().type === "adjustment"
    );
    assert.equal(firstAdjustDocs.length, 1, "expected exactly one adjustment event");
    assert.equal(firstAdjustDocs[0].id, afterFirst.lastEventId);

    const firstAdjustDoc = firstAdjustDocs[0];
    console.log(
      `[inventory-adjustment] first adjustment event path: ${eventPath("seeds", firstAdjustDoc.id)}`
    );

    const firstEvent = firstAdjustDoc.data();
    assert.equal(firstEvent.category, "seeds");
    assert.equal(firstEvent.itemId, itemId);
    assert.equal(firstEvent.type, "adjustment");
    assert.equal(firstEvent.before, 10);
    assert.equal(firstEvent.after, 8);
    assert.equal(firstEvent.delta, -2);
    assert.equal(firstEvent.reason, firstReason);
    assert.equal(firstEvent.actorUid, client.user.uid);
    assert.equal(typeof firstEvent.actorName, "string");
    assert.ok(firstEvent.actorName);
    assert.ok(
      firstEvent.occurredAt && typeof firstEvent.occurredAt.toMillis === "function"
    );

    const secondReason = "second count correction";
    await adjustItemQuantity({
      category: "seeds",
      itemId,
      newQuantity: 9,
      reason: secondReason,
    });

    const afterSecond = await readItem("seeds", itemId);
    assert.equal(afterSecond.quantity, 9);
    assert.equal(afterSecond.lastOp, "adjust");
    assert.equal(afterSecond.previousDates.length, 2);
    assert.equal(
      afterSecond.previousDates[0].toMillis(),
      original.updatedAt.toMillis()
    );
    assert.equal(
      afterSecond.previousDates[1].toMillis(),
      afterFirst.updatedAt.toMillis(),
      "expected previousDates to append the old timestamp"
    );

    const eventsAfterSecond = await readEvents("seeds", itemId);
    assert.equal(eventsAfterSecond.size, 3);
    const secondAdjustDoc = eventsAfterSecond.docs.find(
      (eventDoc) => eventDoc.id === afterSecond.lastEventId
    );
    assert.ok(secondAdjustDoc, "expected the second adjustment event to exist");
    assert.equal(secondAdjustDoc.data().type, "adjustment");
    console.log(
      `[inventory-adjustment] second adjustment event path: ${eventPath("seeds", secondAdjustDoc.id)}`
    );

    const secondEvent = secondAdjustDoc.data();
    assert.equal(secondEvent.category, "seeds");
    assert.equal(secondEvent.itemId, itemId);
    assert.equal(secondEvent.type, "adjustment");
    assert.equal(secondEvent.before, 8);
    assert.equal(secondEvent.after, 9);
    assert.equal(secondEvent.delta, 1);
    assert.equal(secondEvent.reason, secondReason);
    assert.equal(secondEvent.actorUid, client.user.uid);
    assert.equal(typeof secondEvent.actorName, "string");
    assert.ok(secondEvent.actorName);
    assert.ok(
      secondEvent.occurredAt && typeof secondEvent.occurredAt.toMillis === "function"
    );

    const itemBeforeReject = await readItem("seeds", itemId);
    const eventsBeforeReject = await readEvents("seeds", itemId);

    await assert.rejects(
      () => adjustItemQuantity({ category: "seeds", itemId, newQuantity: 7 }),
      (error) => error?.code === "inventory/invalid-reason",
      "expected a missing reason to be rejected"
    );

    await assert.rejects(
      () => adjustItemQuantity({
        category: "seeds",
        itemId,
        newQuantity: 7,
        reason: "   ",
      }),
      (error) => error?.code === "inventory/invalid-reason",
      "expected a blank reason to be rejected"
    );

    await assert.rejects(
      () => adjustItemQuantity({
        category: "seeds",
        itemId,
        newQuantity: 9,
        reason: "unchanged quantity",
      }),
      (error) => error?.code === "inventory/no-change",
      "expected an unchanged quantity to be rejected"
    );

    const itemAfterReject = await readItem("seeds", itemId);
    assert.deepEqual(dataFields(itemAfterReject), dataFields(itemBeforeReject));
    assert.equal(itemAfterReject.lastEventId, itemBeforeReject.lastEventId);
    assert.equal(itemAfterReject.lastOp, itemBeforeReject.lastOp);
    assert.equal(
      itemAfterReject.updatedAt.toMillis(),
      itemBeforeReject.updatedAt.toMillis()
    );
    assert.equal(
      itemAfterReject.previousDates.length,
      itemBeforeReject.previousDates.length
    );

    const eventsAfterReject = await readEvents("seeds", itemId);
    assert.equal(
      eventsAfterReject.size,
      eventsBeforeReject.size,
      "expected rejected input to write nothing"
    );

    console.log("[inventory-adjustment] status: PASS");
  }
);
