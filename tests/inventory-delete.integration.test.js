import test from "node:test";
import assert from "node:assert/strict";
import { doc, getDoc } from "firebase/firestore";
import {
  DELETE_BATCH_SIZE,
  chunkDeleteItems,
  createItem,
  deleteItems,
} from "../src/services/inventoryService.js";
import { buildDeleteEventId } from "../src/models/inventoryHistoryModel.js";
import {
  closeTestClient,
  db,
  hasTestCredentials,
  signInTestAccount,
} from "./helpers/test-client.js";

const NOT_RUN = !hasTestCredentials();

function itemPath(category, itemId) {
  return `${category}/${itemId}`;
}

function eventPath(category, eventId) {
  return `inventoryHistory/${category}/events/${eventId}`;
}

test("inventory delete: splits a 25-id list into batches of at most 20", () => {
  const itemIds = Array.from({ length: 25 }, (_, index) => `zz_test_${index}`);
  const batches = chunkDeleteItems(itemIds, DELETE_BATCH_SIZE);

  assert.deepEqual(batches.map((batch) => batch.length), [20, 5]);
  assert.ok(batches.every((batch) => batch.length <= DELETE_BATCH_SIZE));

  assert.deepEqual(
    chunkDeleteItems(itemIds).map((batch) => batch.length),
    [20, 5],
    "expected the default batch size to stay at 20"
  );
  assert.deepEqual(
    chunkDeleteItems(itemIds, 1).map((batch) => batch.length),
    Array.from({ length: 25 }, () => 1),
    "expected the smallest valid batch size to chunk every item"
  );

  const invalidBatchSizes = [0, -1, -20, 1.5, 20.5, 21, NaN, Infinity, null, "20"];
  for (const batchSize of invalidBatchSizes) {
    assert.throws(
      () => chunkDeleteItems(itemIds, batchSize),
      (error) => error?.code === "inventory/invalid-batch-size",
      `expected batchSize ${String(batchSize)} to be rejected`
    );
  }
});

test(
  "inventory delete: removes items and writes one snapshot event per item",
  { skip: NOT_RUN ? "NOT RUN: TEST_AUTH_EMAIL/TEST_AUTH_PASSWORD are not set" : false },
  async (t) => {
    t.after(closeTestClient);

    const client = await signInTestAccount();
    assert.ok(client?.user?.uid, "expected a signed-in root test account");

    const category = "seeds";
    const stamp = Date.now();
    const suffix = Math.random().toString(36).slice(2, 10);

    const inputs = [
      {
        category,
        identity: {
          type: `zz_test_${stamp}`,
          strain: `zz_test_strain_a_${suffix}`,
        },
        unit: "kg",
        quantity: 3,
        cost: 1.5,
        minimumQuantity: 1,
      },
      {
        category,
        identity: {
          type: `zz_test_${stamp}`,
          strain: `zz_test_strain_b_${suffix}`,
        },
        unit: "kg",
        quantity: 4,
        cost: 2,
        minimumQuantity: 2,
      },
    ];

    const records = [];

    for (const input of inputs) {
      const itemId = await createItem(input);
      console.log(`[inventory-delete] item path: ${itemPath(category, itemId)}`);

      const itemSnapshot = await getDoc(doc(db, category, itemId));
      assert.ok(itemSnapshot.exists(), "expected the created item to exist");
      const item = itemSnapshot.data();

      console.log(
        `[inventory-delete] opening purchase event path: ${eventPath(category, item.lastEventId)}`
      );
      const purchaseSnapshot = await getDoc(
        doc(db, "inventoryHistory", category, "events", item.lastEventId)
      );
      assert.ok(purchaseSnapshot.exists(), "expected the opening purchase event to exist");
      assert.equal(purchaseSnapshot.data().type, "purchase");

      const deleteEventId = buildDeleteEventId(
        itemId,
        item.updatedAt.seconds,
        item.updatedAt.nanoseconds
      );
      records.push({ itemId, item, deleteEventId });
    }

    const missingId = `zz_test_missing_${stamp}`;

    await assert.rejects(
      () => deleteItems({ category, itemIds: [records[0].itemId, missingId] }),
      (error) => error?.code === "inventory/item-not-found",
      "expected a list containing a non-existent id to be rejected"
    );

    for (const { itemId, item, deleteEventId } of records) {
      const itemAfterReject = await getDoc(doc(db, category, itemId));
      assert.ok(itemAfterReject.exists(), "expected the rejected list to delete nothing");
      assert.equal(itemAfterReject.data().lastEventId, item.lastEventId);

      const deleteAfterReject = await getDoc(
        doc(db, "inventoryHistory", category, "events", deleteEventId)
      );
      assert.equal(
        deleteAfterReject.exists(),
        false,
        "expected the rejected list to write no delete event"
      );
    }

    const result = await deleteItems({
      category,
      itemIds: records.map(({ itemId }) => itemId),
    });

    assert.deepEqual(
      result.deletedItemIds.sort(),
      records.map(({ itemId }) => itemId).sort()
    );

    for (const { itemId, item, deleteEventId } of records) {
      const itemAfterDelete = await getDoc(doc(db, category, itemId));
      assert.equal(itemAfterDelete.exists(), false, "expected the item document to be gone");

      console.log(
        `[inventory-delete] delete event path: ${eventPath(category, deleteEventId)}`
      );
      const deleteSnapshot = await getDoc(
        doc(db, "inventoryHistory", category, "events", deleteEventId)
      );
      assert.ok(deleteSnapshot.exists(), "expected the delete event to remain");

      const event = deleteSnapshot.data();
      assert.equal(deleteSnapshot.id, deleteEventId);
      assert.equal(
        deleteEventId,
        `del_${item.updatedAt.seconds}_${item.updatedAt.nanoseconds}_${itemId}`
      );
      assert.equal(event.category, category);
      assert.equal(event.itemId, itemId);
      assert.equal(event.type, "delete");
      assert.equal(event.actorUid, client.user.uid);
      assert.equal(typeof event.actorName, "string");
      assert.ok(event.actorName);
      assert.ok(
        event.occurredAt && typeof event.occurredAt.toMillis === "function"
      );

      assert.deepEqual(
        Object.keys(event.itemSnapshot).sort(),
        Object.keys(item).sort(),
        "expected the event snapshot to hold the full item document as read"
      );
      assert.equal(event.itemSnapshot.type, item.type);
      assert.equal(event.itemSnapshot.strain, item.strain);
      assert.equal(event.itemSnapshot.quantity, item.quantity);
      assert.equal(event.itemSnapshot.unit, item.unit);
      assert.equal(event.itemSnapshot.cost, item.cost);
      assert.equal(event.itemSnapshot.minimumQuantity, item.minimumQuantity);
      assert.equal(event.itemSnapshot.searchText, item.searchText);
      assert.equal(event.itemSnapshot.lastEventId, item.lastEventId);
      assert.equal(event.itemSnapshot.previousDates.length, item.previousDates.length);
      assert.equal(
        event.itemSnapshot.updatedAt.toMillis(),
        item.updatedAt.toMillis()
      );
    }

    console.log("[inventory-delete] status: PASS");
  }
);
