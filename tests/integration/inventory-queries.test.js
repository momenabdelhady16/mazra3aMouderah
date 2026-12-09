import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import {
  adminSetDocument,
  closeTestClient,
  createTestAuthUser
} from "../helpers/test-client.js";
import {
  getAllCategoryAvailableCounts,
  getCategoryGroups,
  getGroupItems,
  getGroupOutOfStockCount,
  getItemHistory,
  getUserActivity,
  searchAll,
  searchCategory,
  searchGroup
} from "../../src/services/inventoryQueries.js";
import {
  getUserProfile,
  listUsersForReports
} from "../../src/services/userService.js";
import { inventoryCategoryIds } from "../../src/models/inventoryModel.js";
import {
  escapeLikePattern,
  normalizeText
} from "../../src/models/inventoryValidation.js";

const runSuffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const ROOT_PASSWORD = "Integration123!";
const QUERIES_CATEGORY = "fertilizers";
const HISTORY_CATEGORY = "agricultural_supplies";
const GROUP_LABEL = "Nitrogen Fixers";
const GROUP_KEY = normalizeText(GROUP_LABEL);

const PIPELINE_SKIP =
  "Enterprise Pipelines are LIVE_VERIFY_REQUIRED (PROJECT_SPECS.md §10 #2); "
  + "the local standard-edition emulator rejects ExecutePipeline with "
  + "\"ExecutePipeline requires the Database Edition to be `enterprise`\".";

const ids = {
  availA: `qa-${runSuffix}-avail-a`,
  availB: `qa-${runSuffix}-avail-b`,
  tieA: `qa-${runSuffix}-tie-a`,
  tieB: `qa-${runSuffix}-tie-b`,
  zeroA: `qa-${runSuffix}-zero-a`,
  zeroB: `qa-${runSuffix}-zero-b`,
  zeroOnly: `qa-${runSuffix}-zero-only`,
  historyItem: `qa-${runSuffix}-history-item`,
  historyOther: `qa-${runSuffix}-history-other`,
  event1: `qa-${runSuffix}-evt-1`,
  event2: `qa-${runSuffix}-evt-2`,
  event3: `qa-${runSuffix}-evt-3`,
  otherEvent: `qa-${runSuffix}-evt-other`
};

let rootUser = null;

function seedFertilizerItem({
  id,
  groupKey = GROUP_KEY,
  sortKey,
  quantity,
  searchText
}) {
  return adminSetDocument(`${QUERIES_CATEGORY}/${id}`, {
    specialty: GROUP_LABEL,
    activeIngredient: `Ingredient ${id}`,
    groupKey,
    sortKey,
    searchText,
    quantity,
    unit: "kg",
    cost: 10,
    minimumQuantity: 0,
    updatedAt: new Date("2026-01-01T00:00:00.000Z"),
    lastEventId: `seed-event-${id}`
  });
}

function seedHistoryEvent({
  id,
  itemId,
  actorUid,
  actorName,
  occurredAt
}) {
  return adminSetDocument(
    `inventoryHistory/${HISTORY_CATEGORY}/events/${id}`,
    {
      category: HISTORY_CATEGORY,
      itemId,
      itemLabel: `History ${itemId}`,
      unit: "kg",
      type: "dispense",
      actorUid,
      actorName,
      occurredAt,
      before: 10,
      quantityDispensed: 1,
      after: 9
    }
  );
}

before(async () => {
  rootUser = await createTestAuthUser({
    email: `queries-root-${runSuffix}@example.test`,
    password: ROOT_PASSWORD,
    displayName: `Queries Root ${runSuffix}`,
    isRoot: true,
    permissions: ["read", "reports", "read", "not-a-permission"]
  });

  await Promise.all([
    seedFertilizerItem({
      id: ids.availA,
      sortKey: "alpha",
      quantity: 5,
      searchText: `zqxfert-${runSuffix} alpha magnesium 50% wp`
    }),
    seedFertilizerItem({
      id: ids.availB,
      sortKey: "bravo",
      quantity: 2,
      searchText: `zqxfert-${runSuffix} bravo calcium`
    }),
    seedFertilizerItem({
      id: ids.tieA,
      sortKey: "tie",
      quantity: 1,
      searchText: `zqxfert-${runSuffix} tie potassium`
    }),
    seedFertilizerItem({
      id: ids.tieB,
      sortKey: "tie",
      quantity: 3,
      searchText: `zqxfert-${runSuffix} tie sulfur`
    }),
    seedFertilizerItem({
      id: ids.zeroA,
      sortKey: "aleph",
      quantity: 0,
      searchText: `zqxfert-${runSuffix} zero empty`
    }),
    seedFertilizerItem({
      id: ids.zeroB,
      sortKey: "zulu",
      quantity: 0,
      searchText: `zqxfert-${runSuffix} zero depleted`
    }),
    seedFertilizerItem({
      id: ids.zeroOnly,
      groupKey: "empty only group",
      sortKey: "alpha",
      quantity: 0,
      searchText: `zqxfert-${runSuffix} empty only group`
    })
  ]);

  await Promise.all([
    seedHistoryEvent({
      id: ids.event1,
      itemId: ids.historyItem,
      actorUid: rootUser.uid,
      actorName: rootUser.displayName,
      occurredAt: new Date("2026-01-01T00:00:00.000Z")
    }),
    seedHistoryEvent({
      id: ids.event2,
      itemId: ids.historyItem,
      actorUid: rootUser.uid,
      actorName: rootUser.displayName,
      occurredAt: new Date("2026-01-02T00:00:00.000Z")
    }),
    seedHistoryEvent({
      id: ids.event3,
      itemId: ids.historyItem,
      actorUid: rootUser.uid,
      actorName: rootUser.displayName,
      occurredAt: new Date("2026-01-03T00:00:00.000Z")
    }),
    seedHistoryEvent({
      id: ids.otherEvent,
      itemId: ids.historyOther,
      actorUid: "other-actor-uid",
      actorName: "Other Actor",
      occurredAt: new Date("2026-01-04T00:00:00.000Z")
    })
  ]);
});

after(async () => {
  await closeTestClient();
});

test("getUserProfile maps the live profile and fails closed for invalid input", async () => {
  const profile = await getUserProfile(rootUser.uid);
  assert.equal(profile.uid, rootUser.uid);
  assert.equal(profile.displayName, rootUser.displayName);
  assert.equal(profile.email, rootUser.email);
  assert.equal(profile.disabled, false);
  assert.equal(profile.isRoot, true);
  assert.deepEqual(profile.permissions, ["read", "reports"]);

  assert.equal(await getUserProfile(`missing-${runSuffix}`), null);

  let invalidUidError = null;
  try {
    await getUserProfile("   ");
  } catch (error) {
    invalidUidError = error;
  }
  assert.ok(invalidUidError);
  assert.equal(invalidUidError.code, "inventory/user-uid-required");
});

test("listUsersForReports returns mapped users sorted by displayName", async () => {
  const users = await listUsersForReports();
  assert.ok(users.length >= 1);

  const self = users.find(user => user.uid === rootUser.uid);
  assert.ok(self, "expected the signed-in root user in the report user list");
  assert.deepEqual(self.permissions, ["read", "reports"]);

  for (let index = 1; index < users.length; index += 1) {
    const previous = users[index - 1].displayName;
    const current = users[index].displayName;
    assert.ok(
      previous.localeCompare(current, "en") <= 0,
      `users out of order: ${previous} then ${current}`
    );
  }
});

test("getAllCategoryAvailableCounts returns all seven categories and exact available totals", async () => {
  const counts = await getAllCategoryAvailableCounts();

  assert.deepEqual(
    Object.keys(counts).sort(),
    [...inventoryCategoryIds].sort()
  );
  for (const category of inventoryCategoryIds) {
    assert.equal(Number.isInteger(counts[category]), true);
    assert.ok(counts[category] >= 0);
  }

  assert.equal(counts[QUERIES_CATEGORY], 4);
});

test("getGroupItems returns available items ordered by sortKey then documentId with cursor pagination", async () => {
  const firstPage = await getGroupItems({
    category: QUERIES_CATEGORY,
    groupValue: GROUP_LABEL,
    stockFilter: "available",
    pageSize: 2
  });

  assert.deepEqual(
    firstPage.items.map(item => item.id),
    [ids.availA, ids.availB]
  );
  assert.deepEqual(
    firstPage.items.map(item => item.sortKey),
    ["alpha", "bravo"]
  );
  assert.equal(firstPage.items[0].categoryId, QUERIES_CATEGORY);
  assert.equal(firstPage.items[0].quantity, 5);
  assert.equal(firstPage.hasMore, true);
  assert.ok(firstPage.nextCursor);

  const secondPage = await getGroupItems({
    category: QUERIES_CATEGORY,
    groupValue: GROUP_LABEL,
    stockFilter: "available",
    pageSize: 2,
    cursor: firstPage.nextCursor
  });

  assert.deepEqual(
    secondPage.items.map(item => item.id),
    [ids.tieA, ids.tieB]
  );
  assert.deepEqual(
    secondPage.items.map(item => item.sortKey),
    ["tie", "tie"]
  );
  assert.ok(ids.tieA < ids.tieB);
  assert.equal(secondPage.hasMore, true);

  const thirdPage = await getGroupItems({
    category: QUERIES_CATEGORY,
    groupValue: GROUP_LABEL,
    stockFilter: "available",
    pageSize: 2,
    cursor: secondPage.nextCursor
  });
  assert.equal(thirdPage.items.length, 0);
  assert.equal(thirdPage.hasMore, false);
});

test("getGroupItems returns out-of-stock items ordered by sortKey then documentId", async () => {
  const result = await getGroupItems({
    category: QUERIES_CATEGORY,
    groupValue: GROUP_LABEL,
    stockFilter: "outOfStock",
    pageSize: 10
  });

  assert.deepEqual(
    result.items.map(item => item.id),
    [ids.zeroA, ids.zeroB]
  );
  assert.deepEqual(
    result.items.map(item => item.quantity),
    [0, 0]
  );
  assert.equal(result.hasMore, false);
});

test("getGroupOutOfStockCount counts zero-quantity rows for the group", async () => {
  const count = await getGroupOutOfStockCount({
    category: QUERIES_CATEGORY,
    groupValue: GROUP_LABEL
  });
  assert.equal(count, 2);

  const emptyOnlyCount = await getGroupOutOfStockCount({
    category: QUERIES_CATEGORY,
    groupValue: "Empty Only Group"
  });
  assert.equal(emptyOnlyCount, 1);

  let missingGroupError = null;
  try {
    await getGroupOutOfStockCount({
      category: QUERIES_CATEGORY,
      groupValue: "   "
    });
  } catch (error) {
    missingGroupError = error;
  }
  assert.ok(missingGroupError);
  assert.equal(missingGroupError.code, "inventory/group-value-required");
});

test("getUserActivity queries collectionGroup events by actorUid in reverse chronological order", async () => {
  const firstPage = await getUserActivity({
    actorUid: rootUser.uid,
    limitCount: 2
  });

  assert.deepEqual(
    firstPage.events.map(event => event.id),
    [ids.event3, ids.event2]
  );
  for (const event of firstPage.events) {
    assert.equal(event.actorUid, rootUser.uid);
  }
  assert.equal(firstPage.hasMore, true);
  assert.ok(firstPage.nextCursor);

  const secondPage = await getUserActivity({
    actorUid: rootUser.uid,
    limitCount: 2,
    cursor: firstPage.nextCursor
  });

  assert.deepEqual(
    secondPage.events.map(event => event.id),
    [ids.event1]
  );
  assert.equal(secondPage.hasMore, false);
});

test("getItemHistory returns one item's events in reverse chronological order", async () => {
  const firstPage = await getItemHistory({
    category: HISTORY_CATEGORY,
    itemId: ids.historyItem,
    limitCount: 2
  });

  assert.deepEqual(
    firstPage.events.map(event => event.id),
    [ids.event3, ids.event2]
  );
  for (const event of firstPage.events) {
    assert.equal(event.itemId, ids.historyItem);
  }
  assert.equal(firstPage.hasMore, true);

  const secondPage = await getItemHistory({
    category: HISTORY_CATEGORY,
    itemId: ids.historyItem,
    limitCount: 2,
    cursor: firstPage.nextCursor
  });

  assert.deepEqual(
    secondPage.events.map(event => event.id),
    [ids.event1]
  );
  assert.equal(secondPage.hasMore, false);
});

test("search helpers perform zero pipeline calls for queries shorter than two normalized characters", async () => {
  assert.deepEqual(
    await searchCategory({ category: QUERIES_CATEGORY, rawQuery: "a" }),
    []
  );
  assert.deepEqual(
    await searchCategory({ category: QUERIES_CATEGORY, rawQuery: "  a  " }),
    []
  );
  assert.deepEqual(
    await searchCategory({ category: QUERIES_CATEGORY, rawQuery: "" }),
    []
  );
  assert.deepEqual(
    await searchGroup({
      category: QUERIES_CATEGORY,
      groupValue: GROUP_LABEL,
      rawQuery: "x"
    }),
    []
  );
  assert.deepEqual(await searchAll({ rawQuery: "x" }), {
    results: {},
    failedCategories: []
  });
});

test("escapeLikePattern escapes LIKE wildcards literally", () => {
  assert.equal(escapeLikePattern("50%"), "50\\%");
  assert.equal(escapeLikePattern("npk_20"), "npk\\_20");
  assert.equal(escapeLikePattern("a\\b"), "a\\\\b");
});

test("getCategoryGroups aggregates all groups including zero-stock groups", {
  skip: PIPELINE_SKIP
}, async () => {
  const groups = await getCategoryGroups(QUERIES_CATEGORY);
  assert.ok(groups.length >= 2);
});

test("searchCategory matches normalized substrings including out-of-stock rows", {
  skip: PIPELINE_SKIP
}, async () => {
  const results = await searchCategory({
    category: QUERIES_CATEGORY,
    rawQuery: `zqxfert-${runSuffix}`
  });
  assert.equal(results.length, 7);
});

test("searchGroup scopes the same search to a normalized group key", {
  skip: PIPELINE_SKIP
}, async () => {
  const results = await searchGroup({
    category: QUERIES_CATEGORY,
    groupValue: GROUP_LABEL,
    rawQuery: `zqxfert-${runSuffix}`
  });
  assert.equal(results.length, 6);
});

test("searchAll fans out across categories and reports failed categories", {
  skip: PIPELINE_SKIP
}, async () => {
  const { results, failedCategories } = await searchAll({
    rawQuery: `zqxfert-${runSuffix}`,
    limitPerCategory: 25
  });
  assert.deepEqual(failedCategories, []);
  assert.equal(results[QUERIES_CATEGORY].length, 7);
});

test("search pipelines treat % and _ literally", {
  skip: PIPELINE_SKIP
}, async () => {
  const percentResults = await searchCategory({
    category: QUERIES_CATEGORY,
    rawQuery: "50%"
  });
  assert.deepEqual(percentResults.map(item => item.id), [ids.availA]);

  const underscoreResults = await searchCategory({
    category: QUERIES_CATEGORY,
    rawQuery: "npk_"
  });
  assert.equal(underscoreResults.length, 0);
});
