import test from "node:test";
import assert from "node:assert/strict";
import { doc, getDoc } from "firebase/firestore";
import { createItem, getCategoryHistory } from "../src/services/inventoryService.js";
import {
  closeTestClient,
  db,
  hasTestCredentials,
  signInTestAccount,
} from "./helpers/test-client.js";

const NOT_RUN = !hasTestCredentials();
const PAGE_SIZE = 100;
const MAX_PAGES = 20;

function occurredAtMillis(event) {
  return event.occurredAt && typeof event.occurredAt.toMillis === "function"
    ? event.occurredAt.toMillis()
    : null;
}

test(
  "inventory history query: follows seeds cursor pages and excludes fertilizers",
  { skip: NOT_RUN ? "NOT RUN: TEST_AUTH_EMAIL/TEST_AUTH_PASSWORD are not set" : false },
  async (t) => {
    t.after(closeTestClient);

    const client = await signInTestAccount();
    assert.ok(client?.user?.uid, "expected a signed-in root test account");

    const stamp = Date.now();
    const suffix = Math.random().toString(36).slice(2, 10);

    const seedsIdentity = {
      type: `zz_test_${stamp}`,
      strain: `zz_test_strain_${suffix}`,
    };
    const seedsItemId = await createItem({
      category: "seeds",
      identity: seedsIdentity,
      unit: "kg",
      quantity: 1,
      cost: 0,
      minimumQuantity: 0,
    });

    const seedsItemSnapshot = await getDoc(doc(db, "seeds", seedsItemId));
    assert.ok(seedsItemSnapshot.exists(), "expected the seeds item document to exist");
    const seedsEventId = seedsItemSnapshot.data().lastEventId;
    assert.equal(typeof seedsEventId, "string", "expected a seeds lastEventId");
    assert.ok(seedsEventId, "expected a non-empty seeds lastEventId");

    console.log(`[inventory-history-query] seeds item path: seeds/${seedsItemId}`);
    console.log(
      `[inventory-history-query] seeds opening purchase event path: `
      + `inventoryHistory/seeds/events/${seedsEventId}`
    );

    const fertilizerIdentity = {
      specialty: `zz_test_${stamp}`,
      activeIngredient: `zz_test_ingredient_${suffix}`,
    };
    const fertilizerItemId = await createItem({
      category: "fertilizers",
      identity: fertilizerIdentity,
      unit: "kg",
      quantity: 2,
      cost: 1.5,
      minimumQuantity: 0,
    });

    const fertilizerItemSnapshot = await getDoc(doc(db, "fertilizers", fertilizerItemId));
    assert.ok(
      fertilizerItemSnapshot.exists(),
      "expected the fertilizers item document to exist"
    );
    const fertilizerEventId = fertilizerItemSnapshot.data().lastEventId;
    assert.equal(
      typeof fertilizerEventId,
      "string",
      "expected a fertilizers lastEventId"
    );
    assert.ok(fertilizerEventId, "expected a non-empty fertilizers lastEventId");

    console.log(
      `[inventory-history-query] fertilizers item path: fertilizers/${fertilizerItemId}`
    );
    console.log(
      `[inventory-history-query] fertilizers opening purchase event path: `
      + `inventoryHistory/fertilizers/events/${fertilizerEventId}`
    );

    let cursor = null;
    let pages = 0;
    let foundSeedsEvent = false;
    let previousMillis = -Infinity;
    const returnedEventIds = new Set();

    while (pages < MAX_PAGES) {
      const page = await getCategoryHistory({
        category: "seeds",
        pageSize: PAGE_SIZE,
        cursor,
      });
      pages += 1;

      for (const event of page.events) {
        assert.equal(
          event.category,
          "seeds",
          `expected only seeds events, got ${event.id} with category ${event.category}`
        );
        assert.notEqual(
          event.id,
          fertilizerEventId,
          "expected the fertilizers event to stay out of the seeds history"
        );
        returnedEventIds.add(event.id);

        const millis = occurredAtMillis(event);
        assert.equal(
          typeof millis,
          "number",
          `expected occurredAt on event ${event.id}`
        );
        assert.ok(
          millis >= previousMillis,
          `expected occurredAt to never decrease at event ${event.id}`
        );
        previousMillis = millis;

        if (event.id === seedsEventId) {
          assert.equal(
            event.itemId,
            seedsItemId,
            "expected the seeds event to belong to this run's seeds item"
          );
          foundSeedsEvent = true;
        }
      }

      if (foundSeedsEvent) break;

      cursor = page.nextCursor;
      if (!cursor) break;
    }

    assert.ok(
      foundSeedsEvent,
      `expected to find inventoryHistory/seeds/events/${seedsEventId} `
      + `within ${MAX_PAGES} pages of ${PAGE_SIZE}`
    );
    assert.equal(
      returnedEventIds.has(fertilizerEventId),
      false,
      "expected the fertilizers event id to never be returned by the seeds query"
    );
  }
);
