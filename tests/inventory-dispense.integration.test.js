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
import { createItem, dispenseItem } from "../src/services/inventoryService.js";
import {
  closeTestClient,
  db,
  hasTestCredentials,
  signInTestAccount,
} from "./helpers/test-client.js";

const NOT_RUN = !hasTestCredentials();

function eventsFor(itemId) {
  return getDocs(
    query(
      collection(db, "inventoryHistory", "seeds", "events"),
      where("itemId", "==", itemId)
    )
  );
}

test(
  "inventory dispense: reduces stock and writes one dispense event",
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
      quantity: 8,
      cost: 0,
      minimumQuantity: 0,
    });

    const itemRef = doc(db, "seeds", itemId);
    console.log(`[inventory-dispense] item path: seeds/${itemId}`);

    const itemBefore = (await getDoc(itemRef)).data();
    assert.ok(itemBefore, "expected the created item to exist");
    assert.equal(itemBefore.quantity, 8);
    assert.equal(typeof itemBefore.lastEventId, "string");
    assert.ok(itemBefore.lastEventId);

    const purchasePath = `inventoryHistory/seeds/events/${itemBefore.lastEventId}`;
    const purchaseDoc = await getDoc(
      doc(db, "inventoryHistory", "seeds", "events", itemBefore.lastEventId)
    );
    assert.ok(purchaseDoc.exists(), "expected the opening purchase event to exist");
    assert.equal(purchaseDoc.data().type, "purchase");
    console.log(`[inventory-dispense] opening purchase event path: ${purchasePath}`);

    const eventsBefore = await eventsFor(itemId);
    assert.equal(eventsBefore.size, 1, "expected only the opening purchase event");

    await dispenseItem({
      category: "seeds",
      itemId,
      quantityToDispense: 3,
    });

    const itemAfter = (await getDoc(itemRef)).data();
    assert.equal(itemAfter.quantity, 5);
    assert.equal(itemAfter.lastOp, "dispense");
    assert.equal(typeof itemAfter.lastEventId, "string");
    assert.ok(itemAfter.lastEventId);
    assert.ok(Array.isArray(itemAfter.previousDates));
    assert.equal(itemAfter.previousDates.length, 1);
    assert.equal(
      itemAfter.previousDates[0].toMillis(),
      itemBefore.updatedAt.toMillis(),
      "expected previousDates to contain exactly the old updatedAt"
    );

    for (const fieldName of [
      "type",
      "strain",
      "unit",
      "cost",
      "minimumQuantity",
      "searchText",
    ]) {
      assert.deepEqual(
        itemAfter[fieldName],
        itemBefore[fieldName],
        `expected ${fieldName} to stay unchanged`
      );
    }

    const eventsAfter = await eventsFor(itemId);
    const dispenseDocs = eventsAfter.docs.filter(
      (eventDoc) => eventDoc.data().type === "dispense"
    );
    assert.equal(dispenseDocs.length, 1, "expected exactly one dispense event");
    assert.equal(dispenseDocs[0].id, itemAfter.lastEventId);

    const dispenseDoc = dispenseDocs[0];
    console.log(
      `[inventory-dispense] dispense event path: inventoryHistory/seeds/events/${dispenseDoc.id}`
    );

    const dispenseEvent = dispenseDoc.data();
    assert.equal(dispenseEvent.category, "seeds");
    assert.equal(dispenseEvent.itemId, itemId);
    assert.equal(dispenseEvent.type, "dispense");
    assert.equal(dispenseEvent.before, 8);
    assert.equal(dispenseEvent.after, 5);
    assert.equal(dispenseEvent.quantityDispensed, 3);
    assert.equal(dispenseEvent.actorUid, client.user.uid);
    assert.equal(typeof dispenseEvent.actorName, "string");
    assert.ok(dispenseEvent.actorName);
    assert.ok(
      dispenseEvent.occurredAt && typeof dispenseEvent.occurredAt.toMillis === "function"
    );

    const eventCountAfterDispense = eventsAfter.size;
    assert.equal(eventCountAfterDispense, 2);

    await assert.rejects(
      () => dispenseItem({
        category: "seeds",
        itemId,
        quantityToDispense: 6,
      }),
      (error) => {
        assert.equal(error?.code, "inventory/insufficient-stock");
        assert.equal(error?.details?.available, 5);
        assert.equal(error?.details?.requested, 6);
        return true;
      },
      "expected dispensing more than the balance to be rejected"
    );

    const itemAfterInsufficient = (await getDoc(itemRef)).data();
    assert.equal(itemAfterInsufficient.quantity, 5);
    assert.equal(itemAfterInsufficient.lastEventId, itemAfter.lastEventId);
    assert.equal(
      itemAfterInsufficient.updatedAt.toMillis(),
      itemAfter.updatedAt.toMillis()
    );
    assert.equal(itemAfterInsufficient.previousDates.length, 1);

    const eventsAfterInsufficient = await eventsFor(itemId);
    assert.equal(
      eventsAfterInsufficient.size,
      eventCountAfterDispense,
      "expected no new event for an insufficient-stock request"
    );

    await assert.rejects(
      () => dispenseItem({
        category: "seeds",
        itemId,
        quantityToDispense: 0,
      }),
      (error) => error?.code === "inventory/invalid-quantity",
      "expected dispensing 0 to be rejected"
    );

    const itemAfterZero = (await getDoc(itemRef)).data();
    assert.equal(itemAfterZero.quantity, 5);
    assert.equal(itemAfterZero.lastEventId, itemAfter.lastEventId);
    assert.equal(itemAfterZero.updatedAt.toMillis(), itemAfter.updatedAt.toMillis());
    assert.equal(itemAfterZero.previousDates.length, 1);

    const eventsAfterZero = await eventsFor(itemId);
    assert.equal(
      eventsAfterZero.size,
      eventCountAfterDispense,
      "expected no new event for a rejected zero dispense"
    );

    console.log("[inventory-dispense] status: PASS");
  }
);
