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
import { createItem, restockItem } from "../src/services/inventoryService.js";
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
  "inventory restock: uses the stored minimum and writes one restock event",
  { skip: NOT_RUN ? "NOT RUN: TEST_AUTH_EMAIL/TEST_AUTH_PASSWORD are not set" : false },
  async (t) => {
    t.after(closeTestClient);

    const client = await signInTestAccount();
    assert.ok(client?.user?.uid, "expected a signed-in root test account");

    const stamp = Date.now();
    const suffix = Math.random().toString(36).slice(2, 10);

    const identityA = {
      type: `zz_test_${stamp}`,
      strain: `zz_test_strain_${suffix}`,
    };
    const itemIdA = await createItem({
      category: "seeds",
      identity: identityA,
      unit: "kg",
      quantity: 5,
      cost: 0,
      minimumQuantity: 5,
    });
    const itemRefA = doc(db, "seeds", itemIdA);
    console.log(`[inventory-restock] item A path: seeds/${itemIdA}`);

    const itemBeforeA = (await getDoc(itemRefA)).data();

    await restockItem({
      category: "seeds",
      itemId: itemIdA,
      quantityToAdd: 3,
      unitCost: 2.5,
    });

    const itemAfterA = (await getDoc(itemRefA)).data();
    assert.equal(itemAfterA.quantity, 8);
    assert.equal(itemAfterA.cost, 2.5);
    assert.equal(itemAfterA.minimumQuantity, 5);
    assert.equal(itemAfterA.unit, "kg");
    assert.equal(itemAfterA.lastOp, "restock");
    assert.equal(typeof itemAfterA.lastEventId, "string");
    assert.ok(itemAfterA.lastEventId);
    assert.ok(Array.isArray(itemAfterA.previousDates));
    assert.equal(itemAfterA.previousDates.length, 1);
    assert.equal(
      itemAfterA.previousDates[0].toMillis(),
      itemBeforeA.updatedAt.toMillis(),
      "expected previousDates to receive the old updatedAt"
    );

    const eventsA = await eventsFor(itemIdA);
    const restockDocsA = eventsA.docs.filter((eventDoc) => eventDoc.data().type === "restock");
    assert.equal(restockDocsA.length, 1, "expected exactly one restock event for item A");

    const restockDocA = restockDocsA[0];
    console.log(
      `[inventory-restock] restock A event path: inventoryHistory/seeds/events/${restockDocA.id}`
    );
    assert.equal(restockDocA.id, itemAfterA.lastEventId);

    const restockA = restockDocA.data();
    assert.equal(restockA.category, "seeds");
    assert.equal(restockA.itemId, itemIdA);
    assert.equal(restockA.type, "restock");
    assert.equal(restockA.before, 5);
    assert.equal(restockA.quantityAdded, 3);
    assert.equal(restockA.unitCost, 2.5);
    assert.equal(restockA.movementTotal, 7.5);
    assert.equal(restockA.after, 8);
    assert.equal(restockA.actorUid, client.user.uid);
    assert.equal(typeof restockA.actorName, "string");
    assert.ok(restockA.actorName);
    assert.ok(restockA.occurredAt && typeof restockA.occurredAt.toMillis === "function");

    const identityB = {
      type: `zz_test_${stamp}_b`,
      strain: `zz_test_strain_${suffix}_b`,
    };
    const itemIdB = await createItem({
      category: "seeds",
      identity: identityB,
      unit: "kg",
      quantity: 6,
      cost: 0,
      minimumQuantity: 5,
    });
    const itemRefB = doc(db, "seeds", itemIdB);
    console.log(`[inventory-restock] item B path: seeds/${itemIdB}`);

    const itemBeforeB = (await getDoc(itemRefB)).data();
    const eventsBeforeB = await eventsFor(itemIdB);
    assert.equal(eventsBeforeB.size, 1, "expected only the opening purchase event for item B");
    console.log(
      `[inventory-restock] purchase B event path: inventoryHistory/seeds/events/${eventsBeforeB.docs[0].id}`
    );

    await assert.rejects(
      () => restockItem({
        category: "seeds",
        itemId: itemIdB,
        quantityToAdd: 3,
        unitCost: 2.5,
      }),
      (error) => {
        assert.equal(error?.code, "inventory/restock-above-minimum");
        assert.equal(error?.details?.currentBalance, 6);
        return true;
      },
      "expected a restock above the stored minimum to be rejected"
    );

    const itemAfterB = (await getDoc(itemRefB)).data();
    assert.equal(itemAfterB.quantity, 6);
    assert.equal(itemAfterB.cost, itemBeforeB.cost);
    assert.equal(itemAfterB.minimumQuantity, itemBeforeB.minimumQuantity);
    assert.equal(itemAfterB.lastOp, itemBeforeB.lastOp);
    assert.equal(itemAfterB.lastEventId, itemBeforeB.lastEventId);
    assert.equal(itemAfterB.previousDates.length, 0);
    assert.equal(itemAfterB.updatedAt.toMillis(), itemBeforeB.updatedAt.toMillis());

    const eventsAfterB = await eventsFor(itemIdB);
    assert.equal(eventsAfterB.size, 1, "expected no restock event for item B");
    assert.equal(
      eventsAfterB.docs.filter((eventDoc) => eventDoc.data().type === "restock").length,
      0
    );

    await assert.rejects(
      () => restockItem({
        category: "seeds",
        itemId: itemIdB,
        quantityToAdd: 0,
        unitCost: 2.5,
      }),
      (error) => error?.code === "inventory/invalid-quantity",
      "expected quantityToAdd 0 to be rejected"
    );

    await assert.rejects(
      () => restockItem({
        category: "seeds",
        itemId: itemIdB,
        quantityToAdd: 3,
      }),
      (error) => error?.code === "inventory/invalid-cost",
      "expected a missing unitCost to be rejected"
    );

    await assert.rejects(
      () => restockItem({
        category: "seeds",
        itemId: itemIdB,
        quantityToAdd: "3",
        unitCost: 2.5,
      }),
      (error) => error?.code === "inventory/invalid-quantity",
      "expected a numeric string quantityToAdd to be rejected"
    );

    await assert.rejects(
      () => restockItem({
        category: "seeds",
        itemId: itemIdB,
        quantityToAdd: 3,
        unitCost: "2.5",
      }),
      (error) => error?.code === "inventory/invalid-cost",
      "expected a numeric string unitCost to be rejected"
    );

    const itemAfterValidation = (await getDoc(itemRefB)).data();
    assert.equal(itemAfterValidation.quantity, itemBeforeB.quantity);
    assert.equal(itemAfterValidation.cost, itemBeforeB.cost);
    assert.equal(itemAfterValidation.lastEventId, itemBeforeB.lastEventId);
    assert.equal(itemAfterValidation.previousDates.length, 0);
    assert.equal(itemAfterValidation.updatedAt.toMillis(), itemBeforeB.updatedAt.toMillis());

    const eventsAfterValidation = await eventsFor(itemIdB);
    assert.equal(eventsAfterValidation.size, 1, "expected rejected input to write nothing");
  }
);
