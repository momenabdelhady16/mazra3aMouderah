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
import { createItem, editItemField } from "../src/services/inventoryService.js";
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

async function createLoggedItem(tag, input) {
  const itemId = await createItem(input);
  console.log(`[inventory-edit] ${tag} item path: ${itemPath(input.category, itemId)}`);

  const item = await readItem(input.category, itemId);
  assert.equal(typeof item.lastEventId, "string");
  assert.ok(item.lastEventId);
  console.log(
    `[inventory-edit] ${tag} opening purchase event path: ${eventPath(input.category, item.lastEventId)}`
  );

  return { itemId, item };
}

test(
  "inventory edit: single-field edits and the unit restriction",
  { skip: NOT_RUN ? "NOT RUN: TEST_AUTH_EMAIL/TEST_AUTH_PASSWORD are not set" : false },
  async (t) => {
    t.after(closeTestClient);

    const client = await signInTestAccount();
    assert.ok(client?.user?.uid, "expected a signed-in root test account");

    const stamp = Date.now();
    const suffix = Math.random().toString(36).slice(2, 10);

    async function expectRejected({ category, itemId, field, value, code }) {
      const itemBefore = await readItem(category, itemId);
      const eventsBefore = await readEvents(category, itemId);

      await assert.rejects(
        () => editItemField({ category, itemId, field, value }),
        (error) => {
          assert.equal(error?.code, code);
          return true;
        },
        `expected editing ${String(field)} to be rejected with ${code}`
      );

      const itemAfter = await readItem(category, itemId);
      const eventsAfter = await readEvents(category, itemId);

      assert.deepEqual(
        dataFields(itemAfter),
        dataFields(itemBefore),
        `expected a rejected ${String(field)} edit to leave data fields unchanged`
      );
      assert.equal(itemAfter.lastEventId, itemBefore.lastEventId);
      assert.equal(itemAfter.lastOp, itemBefore.lastOp);
      assert.equal(itemAfter.updatedAt.toMillis(), itemBefore.updatedAt.toMillis());
      assert.equal(itemAfter.previousDates.length, itemBefore.previousDates.length);
      assert.equal(eventsAfter.size, eventsBefore.size);
    }

    const seeds = await createLoggedItem("seeds", {
      category: "seeds",
      identity: {
        type: `zz_test_${stamp}`,
        strain: `zz_test_strain_${suffix}`,
      },
      unit: "kg",
      quantity: 5,
      cost: 1,
      minimumQuantity: 0,
    });

    assert.equal(seeds.item.quantity, 5);
    assert.equal(seeds.item.cost, 1);
    assert.equal(seeds.item.minimumQuantity, 0);

    const seedsEventsBeforeEdit = await readEvents("seeds", seeds.itemId);
    assert.equal(seedsEventsBeforeEdit.size, 1);

    await editItemField({
      category: "seeds",
      itemId: seeds.itemId,
      field: "cost",
      value: 2,
    });

    const seedsAfterEdit = await readItem("seeds", seeds.itemId);
    const seedsEventsAfterEdit = await readEvents("seeds", seeds.itemId);

    assert.equal(seedsEventsAfterEdit.size, seedsEventsBeforeEdit.size + 1);
    assert.equal(seedsAfterEdit.cost, 2);
    assert.equal(seedsAfterEdit.lastOp, "edit");
    assert.equal(seedsAfterEdit.previousDates.length, 1);
    assert.equal(
      seedsAfterEdit.previousDates[0].toMillis(),
      seeds.item.updatedAt.toMillis()
    );

    const seedsBeforeData = dataFields(seeds.item);
    const seedsAfterData = dataFields(seedsAfterEdit);
    assert.deepEqual(
      Object.keys(seedsAfterData).sort(),
      Object.keys(seedsBeforeData).sort()
    );
    for (const key of Object.keys(seedsBeforeData)) {
      if (key === "cost") continue;
      assert.deepEqual(
        seedsAfterData[key],
        seedsBeforeData[key],
        `expected ${key} to stay unchanged by the cost edit`
      );
    }

    const seedsEditDocs = seedsEventsAfterEdit.docs.filter(
      (eventDoc) => eventDoc.data().type === "edit"
    );
    assert.equal(seedsEditDocs.length, 1);
    assert.equal(seedsEditDocs[0].id, seedsAfterEdit.lastEventId);
    console.log(
      `[inventory-edit] seeds edit event path: ${eventPath("seeds", seedsEditDocs[0].id)}`
    );

    const seedsEditEvent = seedsEditDocs[0].data();
    assert.equal(seedsEditEvent.category, "seeds");
    assert.equal(seedsEditEvent.itemId, seeds.itemId);
    assert.equal(seedsEditEvent.type, "edit");
    assert.equal(seedsEditEvent.field, "cost");
    assert.equal(seedsEditEvent.oldValue, 1);
    assert.equal(seedsEditEvent.newValue, 2);
    assert.equal(seedsEditEvent.actorUid, client.user.uid);
    assert.equal(typeof seedsEditEvent.actorName, "string");
    assert.ok(seedsEditEvent.actorName);
    assert.ok(
      seedsEditEvent.occurredAt
        && typeof seedsEditEvent.occurredAt.toMillis === "function"
    );

    await expectRejected({
      category: "seeds",
      itemId: seeds.itemId,
      field: "quantity",
      value: 6,
      code: "inventory/field-not-editable",
    });

    await expectRejected({
      category: "seeds",
      itemId: seeds.itemId,
      field: "minimumQuantity",
      value: -1,
      code: "inventory/invalid-minimum-quantity",
    });

    await expectRejected({
      category: "seeds",
      itemId: seeds.itemId,
      field: "minimumQuantity",
      value: "abc",
      code: "inventory/invalid-minimum-quantity",
    });

    await expectRejected({
      category: "seeds",
      itemId: seeds.itemId,
      field: "cost",
      value: 2,
      code: "inventory/no-change",
    });

    const medicineOne = await createLoggedItem("medicines (balance 1)", {
      category: "medicines",
      identity: {
        tradeName: `zz_test_${stamp}`,
        activeIngredient: `zz_test_active_${suffix}`,
        concentration: `zz_test_concentration_a_${suffix}`,
      },
      unit: "g",
      quantity: 1,
      cost: 0,
      minimumQuantity: 0,
    });

    const medicineOneEventsBefore = await readEvents("medicines", medicineOne.itemId);
    assert.equal(medicineOneEventsBefore.size, 1);
    assert.equal(medicineOne.item.quantity, 1);
    assert.equal(medicineOne.item.unit, "g");

    await assert.rejects(
      () => editItemField({
        category: "medicines",
        itemId: medicineOne.itemId,
        field: "unit",
        value: "pack",
      }),
      (error) => {
        assert.equal(error?.code, "inventory/unit-change-requires-zero-balance");
        assert.equal(error?.details?.currentBalance, 1);
        return true;
      },
      "expected a unit change on a non-zero balance to be rejected"
    );

    const medicineOneAfter = await readItem("medicines", medicineOne.itemId);
    const medicineOneEventsAfter = await readEvents("medicines", medicineOne.itemId);

    assert.deepEqual(dataFields(medicineOneAfter), dataFields(medicineOne.item));
    assert.equal(medicineOneAfter.lastEventId, medicineOne.item.lastEventId);
    assert.equal(medicineOneAfter.lastOp, medicineOne.item.lastOp);
    assert.equal(
      medicineOneAfter.updatedAt.toMillis(),
      medicineOne.item.updatedAt.toMillis()
    );
    assert.equal(
      medicineOneAfter.previousDates.length,
      medicineOne.item.previousDates.length
    );
    assert.equal(medicineOneEventsAfter.size, medicineOneEventsBefore.size);

    await expectRejected({
      category: "medicines",
      itemId: medicineOne.itemId,
      field: "tradeName",
      value: `zz_test_other_${stamp}`,
      code: "inventory/field-not-editable",
    });

    const medicineTwo = await createLoggedItem("medicines (balance 0)", {
      category: "medicines",
      identity: {
        tradeName: `zz_test_${stamp}`,
        activeIngredient: `zz_test_active_${suffix}`,
        concentration: `zz_test_concentration_b_${suffix}`,
      },
      unit: "g",
      quantity: 0,
      cost: 0,
      minimumQuantity: 0,
    });

    const medicineTwoEventsBefore = await readEvents("medicines", medicineTwo.itemId);
    assert.equal(medicineTwoEventsBefore.size, 1);
    assert.equal(medicineTwo.item.quantity, 0);
    assert.equal(medicineTwo.item.unit, "g");

    await editItemField({
      category: "medicines",
      itemId: medicineTwo.itemId,
      field: "unit",
      value: "pack",
    });

    const medicineTwoAfter = await readItem("medicines", medicineTwo.itemId);
    const medicineTwoEventsAfter = await readEvents("medicines", medicineTwo.itemId);

    assert.equal(medicineTwoAfter.unit, "pack");
    assert.equal(medicineTwoAfter.quantity, 0);
    assert.equal(medicineTwoAfter.cost, medicineTwo.item.cost);
    assert.equal(medicineTwoAfter.minimumQuantity, medicineTwo.item.minimumQuantity);
    assert.equal(medicineTwoAfter.lastOp, "edit");
    assert.equal(medicineTwoAfter.previousDates.length, 1);
    assert.equal(
      medicineTwoAfter.previousDates[0].toMillis(),
      medicineTwo.item.updatedAt.toMillis()
    );
    assert.equal(medicineTwoEventsAfter.size, medicineTwoEventsBefore.size + 1);

    const medicineTwoEditDocs = medicineTwoEventsAfter.docs.filter(
      (eventDoc) => eventDoc.data().type === "edit"
    );
    assert.equal(medicineTwoEditDocs.length, 1);
    assert.equal(medicineTwoEditDocs[0].id, medicineTwoAfter.lastEventId);
    console.log(
      `[inventory-edit] medicines edit event path: ${eventPath("medicines", medicineTwoEditDocs[0].id)}`
    );

    const medicineTwoEditEvent = medicineTwoEditDocs[0].data();
    assert.equal(medicineTwoEditEvent.category, "medicines");
    assert.equal(medicineTwoEditEvent.itemId, medicineTwo.itemId);
    assert.equal(medicineTwoEditEvent.type, "edit");
    assert.equal(medicineTwoEditEvent.field, "unit");
    assert.equal(medicineTwoEditEvent.oldValue, "g");
    assert.equal(medicineTwoEditEvent.newValue, "pack");
    assert.equal(medicineTwoEditEvent.actorUid, client.user.uid);
    assert.equal(typeof medicineTwoEditEvent.actorName, "string");
    assert.ok(medicineTwoEditEvent.actorName);
    assert.ok(
      medicineTwoEditEvent.occurredAt
        && typeof medicineTwoEditEvent.occurredAt.toMillis === "function"
    );

    assert.equal((await readEvents("seeds", seeds.itemId)).size, 2);
    assert.equal((await readEvents("medicines", medicineOne.itemId)).size, 1);
    assert.equal((await readEvents("medicines", medicineTwo.itemId)).size, 2);

    console.log("[inventory-edit] status: PASS");
  }
);
