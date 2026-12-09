import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import {
  adminSetDocument,
  closeTestClient,
  createTestAuthUser,
  signInTestUser
} from "../helpers/test-client.js";
import { resolveReportDateRange } from "../../src/models/reportDateRange.js";
import {
  MAX_EXPORT_ROWS,
  getReportEventsPage,
  getReportExportRows,
  getReportSummaryKpis
} from "../../src/services/inventoryQueries.js";

const runSuffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const PASSWORD = "Reports123!";
const PIPELINE_SKIP =
  "Enterprise Pipelines are LIVE_VERIFY_REQUIRED (PROJECT_SPECS.md §10 #2); "
  + "the local standard-edition emulator rejects ExecutePipeline with "
  + "\"ExecutePipeline requires the Database Edition to be `enterprise`\".";

// Isolated historical window in 2021-05 (Africa/Cairo DST = UTC+3 in 2025; use 2025-05 for live Egypt DST)
// Use 2025-05-01 Cairo midnight = 2025-04-30T21:00:00.000Z .. 2025-05-31T21:00:00.000Z
// Use a unique historical DST month (2024-05) so sibling integration test suites never collide with timestamps.
const MAY_2024 = resolveReportDateRange({ preset: "month", month: "2024-05" });

let reportsUser = null;
let actorA = null;
let actorB = null;
let seededIds = null;

function seedEvent(category, id, payload) {
  return adminSetDocument(`inventoryHistory/${category}/events/${id}`, {
    category,
    itemId: `rpt-${runSuffix}-${id}`,
    itemLabel: `Report Item ${id}`,
    unit: "kg",
    ...payload
  });
}

async function expectError(promise, code) {
  let caught = null;
  try {
    await promise;
  } catch (error) {
    caught = error;
  }
  assert.ok(caught, `expected rejection with ${code}`);
  assert.equal(caught.code, code, caught.stack ?? String(caught));
  return caught;
}

before(async () => {
  reportsUser = await createTestAuthUser({
    email: `rpt-admin-${runSuffix}@example.test`,
    password: PASSWORD,
    displayName: `Reports Admin ${runSuffix}`,
    isRoot: false,
    permissions: ["read", "reports", "viewCost"]
  });
  actorA = await createTestAuthUser({
    email: `rpt-a-${runSuffix}@example.test`,
    password: PASSWORD,
    displayName: `Actor A ${runSuffix}`,
    isRoot: false,
    permissions: ["read"]
  });
  actorB = await createTestAuthUser({
    email: `rpt-b-${runSuffix}@example.test`,
    password: PASSWORD,
    displayName: `Actor B ${runSuffix}`,
    isRoot: false,
    permissions: ["read"]
  });

  seededIds = {
    beforeStart: `rpt-${runSuffix}-before`,
    atStart: `rpt-${runSuffix}-e1-purchase`,
    e2Restock: `rpt-${runSuffix}-e2-restock`,
    e3Dispense: `rpt-${runSuffix}-e3-dispense`,
    e4Edit: `rpt-${runSuffix}-e4-edit`,
    e5Stocktake: `rpt-${runSuffix}-e5-stocktake`,
    e6Delete: `rpt-${runSuffix}-e6-delete`,
    atEndExclusive: `rpt-${runSuffix}-after`
  };

  // Egypt DST in May 2024 is UTC+3:
  // Start inclusive: 2024-04-30T21:00:00.000Z (2024-05-01 00:00:00 Cairo)
  // End exclusive:   2024-05-31T21:00:00.000Z (2024-06-01 00:00:00 Cairo)
  await Promise.all([
    seedEvent("seeds", seededIds.beforeStart, {
      type: "purchase",
      actorUid: actorA.uid,
      actorName: actorA.displayName,
      occurredAt: new Date("2024-04-30T20:59:59.000Z"),
      quantityAdded: 10,
      unitCost: 5,
      movementTotal: 50
    }),
    seedEvent("seeds", seededIds.atStart, {
      type: "purchase",
      actorUid: actorA.uid,
      actorName: actorA.displayName,
      occurredAt: new Date("2024-04-30T21:00:00.000Z"),
      quantityAdded: 10,
      unitCost: 12,
      movementTotal: 120
    }),
    seedEvent("seeds", seededIds.e2Restock, {
      type: "restock",
      actorUid: actorB.uid,
      actorName: actorB.displayName,
      occurredAt: new Date("2024-05-05T10:00:00.000Z"),
      before: 1,
      quantityAdded: 5,
      after: 6,
      unitCost: 10,
      movementTotal: 50
    }),
    seedEvent("medicines", seededIds.e3Dispense, {
      unit: "g",
      type: "dispense",
      actorUid: actorA.uid,
      actorName: actorA.displayName,
      occurredAt: new Date("2024-05-10T10:00:00.000Z"),
      before: 10,
      quantityDispensed: 4,
      after: 6
    }),
    seedEvent("medicines", seededIds.e4Edit, {
      unit: "g",
      type: "edit",
      actorUid: actorB.uid,
      actorName: actorB.displayName,
      occurredAt: new Date("2024-05-15T10:00:00.000Z"),
      reason: "Correction",
      before: { quantity: 6, cost: 2, minimumQuantity: 1, unit: "g" },
      after: { quantity: 7, cost: 2, minimumQuantity: 1, unit: "g" }
    }),
    seedEvent("fertilizers", seededIds.e5Stocktake, {
      unit: "l",
      type: "stocktake",
      actorUid: actorA.uid,
      actorName: actorA.displayName,
      occurredAt: new Date("2024-05-20T10:00:00.000Z"),
      before: 20,
      after: 18,
      delta: -2,
      reason: "Shelf audit",
      stocktakeSessionId: `stk_${runSuffix}`
    }),
    seedEvent("seeds", seededIds.e6Delete, {
      type: "delete",
      actorUid: actorA.uid,
      actorName: actorA.displayName,
      occurredAt: new Date("2024-05-31T20:59:59.000Z"),
      reason: "Obsolete",
      deletedQuantity: 2,
      unitCost: 12,
      itemSnapshot: {
        category: "seeds",
        itemId: `rpt-${runSuffix}-${seededIds.e6Delete}`,
        itemLabel: "Deleted Seed",
        unit: "kg",
        quantity: 2,
        cost: 12,
        minimumQuantity: 1
      }
    }),
    seedEvent("seeds", seededIds.atEndExclusive, {
      type: "purchase",
      actorUid: actorA.uid,
      actorName: actorA.displayName,
      occurredAt: new Date("2024-05-31T21:00:00.000Z"),
      quantityAdded: 3,
      unitCost: 10,
      movementTotal: 30
    })
  ]);

  await signInTestUser(reportsUser.email, reportsUser.password);
});

after(async () => {
  await closeTestClient();
});

test("getReportEventsPage respects DST half-open bounds, occurredAt DESC ordering, and all 8 filter subsets", async () => {
  // 1. {} — no category, type, or actorUid filters (Index #30)
  const all = await getReportEventsPage({ dateRange: MAY_2024 });
  assert.deepEqual(
    all.events.map(e => e.id),
    [
      seededIds.e6Delete,
      seededIds.e5Stocktake,
      seededIds.e4Edit,
      seededIds.e3Dispense,
      seededIds.e2Restock,
      seededIds.atStart
    ]
  );

  // Selecting all 6 types normalizes to "All Operations"
  const allSix = await getReportEventsPage({
    dateRange: MAY_2024,
    types: ["purchase", "restock", "dispense", "edit", "stocktake", "delete"]
  });
  assert.deepEqual(allSix.events.map(e => e.id), all.events.map(e => e.id));

  // 2. { category } (Index #31)
  const byCategory = await getReportEventsPage({
    dateRange: MAY_2024,
    category: "seeds"
  });
  assert.deepEqual(byCategory.events.map(e => e.id), [
    seededIds.e6Delete,
    seededIds.e2Restock,
    seededIds.atStart
  ]);

  // 3a. { types } single == (Index #32)
  const bySingleType = await getReportEventsPage({
    dateRange: MAY_2024,
    types: ["dispense"]
  });
  assert.deepEqual(bySingleType.events.map(e => e.id), [seededIds.e3Dispense]);

  // 3b. { types } multi-select `in` (Index #32)
  const byMultiType = await getReportEventsPage({
    dateRange: MAY_2024,
    types: ["purchase", "restock"]
  });
  assert.deepEqual(byMultiType.events.map(e => e.id), [
    seededIds.e2Restock,
    seededIds.atStart
  ]);

  // 4. { actorUid } (Index #33)
  const byActor = await getReportEventsPage({
    dateRange: MAY_2024,
    actorUid: actorB.uid
  });
  assert.deepEqual(byActor.events.map(e => e.id), [
    seededIds.e4Edit,
    seededIds.e2Restock
  ]);

  // 5. { category, types } (Index #34)
  const byCatType = await getReportEventsPage({
    dateRange: MAY_2024,
    category: "seeds",
    types: ["purchase", "restock"]
  });
  assert.deepEqual(byCatType.events.map(e => e.id), [
    seededIds.e2Restock,
    seededIds.atStart
  ]);

  // 6. { category, actorUid } (Index #35)
  const byCatActor = await getReportEventsPage({
    dateRange: MAY_2024,
    category: "seeds",
    actorUid: actorA.uid
  });
  assert.deepEqual(byCatActor.events.map(e => e.id), [
    seededIds.e6Delete,
    seededIds.atStart
  ]);

  // 7. { types, actorUid } (Index #36)
  const byTypeActor = await getReportEventsPage({
    dateRange: MAY_2024,
    types: ["purchase", "dispense", "stocktake"],
    actorUid: actorA.uid
  });
  assert.deepEqual(byTypeActor.events.map(e => e.id), [
    seededIds.e5Stocktake,
    seededIds.e3Dispense,
    seededIds.atStart
  ]);

  // 8. { category, types, actorUid } (Index #37)
  const byAllThree = await getReportEventsPage({
    dateRange: MAY_2024,
    category: "seeds",
    types: ["purchase", "delete"],
    actorUid: actorA.uid
  });
  assert.deepEqual(byAllThree.events.map(e => e.id), [
    seededIds.e6Delete,
    seededIds.atStart
  ]);
});

test("getReportEventsPage paginates with cursor and getReportExportRows enforces maxRows truncation flag", async () => {
  const page1 = await getReportEventsPage({ dateRange: MAY_2024, limitCount: 2 });
  assert.equal(page1.events.length, 2);
  assert.equal(page1.hasMore, true);
  assert.ok(page1.nextCursor);

  const page2 = await getReportEventsPage({
    dateRange: MAY_2024,
    limitCount: 2,
    cursor: page1.nextCursor
  });
  assert.equal(page2.events.length, 2);
  assert.equal(page2.hasMore, true);

  const page3 = await getReportEventsPage({
    dateRange: MAY_2024,
    limitCount: 5,
    cursor: page2.nextCursor
  });
  assert.equal(page3.events.length, 2);
  assert.equal(page3.hasMore, false);

  assert.equal(MAX_EXPORT_ROWS, 2000);

  const truncatedExport = await getReportExportRows({
    dateRange: MAY_2024,
    maxRows: 4
  });
  assert.equal(truncatedExport.rows.length, 4);
  assert.equal(truncatedExport.truncated, true);
  assert.equal(truncatedExport.limit, 4);

  const fullExport = await getReportExportRows({
    dateRange: MAY_2024,
    maxRows: 10
  });
  assert.equal(fullExport.rows.length, 6);
  assert.equal(fullExport.truncated, false);
  assert.equal(fullExport.limit, 10);
});

test("report queries validate filter inputs upfront and enforce reports RBAC via firestore.rules", async () => {
  await expectError(
    getReportEventsPage({ startDate: new Date("2024-06-01Z"), endExclusiveDate: new Date("2024-05-01Z") }),
    "inventory/invalid-date-range"
  );
  await expectError(
    getReportEventsPage({ dateRange: MAY_2024, category: "unknown_cat" }),
    "inventory/type-not-found"
  );
  await expectError(
    getReportEventsPage({ dateRange: MAY_2024, types: ["not_a_type"] }),
    "inventory/invalid-event-type"
  );
  await expectError(
    getReportEventsPage({ dateRange: MAY_2024, limitCount: 0 }),
    "inventory/invalid-limit"
  );
  await expectError(
    getReportSummaryKpis({ dateRange: MAY_2024, types: ["bad"] }),
    "inventory/invalid-event-type"
  );
  await expectError(
    getReportExportRows({ dateRange: MAY_2024, maxRows: 0 }),
    "inventory/invalid-limit"
  );

  // Regular read-only user without `reports` permission cannot query all events
  await signInTestUser(actorA.email, actorA.password);
  await expectError(
    getReportEventsPage({ dateRange: MAY_2024 }),
    "permission-denied"
  );

  // Restore reports user
  await signInTestUser(reportsUser.email, reportsUser.password);
});

test(
  "getReportSummaryKpis aggregates totalMovements, purchase+restock Spend EGP, and per-unit totals",
  { skip: PIPELINE_SKIP },
  async () => {
    const kpis = await getReportSummaryKpis({ dateRange: MAY_2024 });
    assert.equal(kpis.totalMovements, 6);
    assert.equal(kpis.totalSpendEgp, 170);
  }
);
