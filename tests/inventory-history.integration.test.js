import test from "node:test";
import assert from "node:assert/strict";
import {
  collection,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";
import { buildHistoryEvent } from "../src/models/inventoryHistoryModel.js";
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
  "inventory history: writes and reads back one purchase event",
  {
    skip: NOT_RUN
      ? "NOT RUN: TEST_AUTH_EMAIL/TEST_AUTH_PASSWORD are not set"
      : false,
  },
  async (t) => {
    t.after(closeTestClient);

    const client = await signInTestAccount();
    assert.ok(client?.user?.uid, "expected a signed-in root test account");

    const uid = client.user.uid;
    const actorName = toActorName(client.user);
    assert.ok(actorName, "expected the root test account to have a display name or email");

    const stamp = Date.now();
    const itemId = `zz_test_${stamp}`;
    const eventRef = doc(collection(db, "inventoryHistory", "seeds", "events"));

    const event = buildHistoryEvent({
      type: "purchase",
      category: "seeds",
      itemId,
      actorUid: uid,
      actorName,
      occurredAt: serverTimestamp(),
      quantityAdded: 2,
      unitCost: 1.5,
    });

    await setDoc(eventRef, event);

    console.log(`[inventory-history] itemId: ${itemId}`);
    console.log(`[inventory-history] event path: inventoryHistory/seeds/events/${eventRef.id}`);

    const snapshot = await getDoc(
      doc(db, "inventoryHistory", "seeds", "events", eventRef.id)
    );

    assert.ok(snapshot.exists(), "expected the event document to be readable from the same path");

    const data = snapshot.data();
    assert.equal(data.category, "seeds");
    assert.equal(data.itemId, itemId);
    assert.equal(data.type, "purchase");
    assert.equal(data.actorUid, uid);
    assert.equal(data.actorName, actorName);
    assert.equal(data.quantityAdded, 2);
    assert.equal(data.unitCost, 1.5);
    assert.equal(data.movementTotal, 3);
    assert.equal(data.after, 2);
    assert.ok(data.occurredAt, "expected occurredAt to be stored");
    assert.equal(typeof data.occurredAt.toMillis, "function");
    assert.ok(data.occurredAt.toMillis() > 0);
  }
);
