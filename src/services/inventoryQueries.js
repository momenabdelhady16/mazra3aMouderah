import {
  Timestamp,
  collection,
  collectionGroup,
  documentId,
  getCountFromServer,
  getDocs,
  limit,
  orderBy,
  query,
  startAfter,
  where
} from "firebase/firestore";
import {
  and,
  ascending,
  conditional,
  constant,
  countAll,
  countIf,
  equal,
  equalAny,
  execute,
  field,
  first,
  greaterThan,
  greaterThanOrEqual,
  lessThan,
  like,
  sum
} from "firebase/firestore/pipelines";
import { db } from "./firebaseConfig.js";
import { HISTORY_EVENT_TYPES } from "../models/inventoryHistoryModel.js";
import {
  InventoryModelError,
  inventoryCategoryConfig,
  inventoryCategoryIds,
  mapInventoryItemDocument
} from "../models/inventoryModel.js";
import { escapeLikePattern, normalizeText } from "../models/inventoryValidation.js";

export const MAX_EXPORT_ROWS = 2000;
const MAX_REPORT_PAGE_SIZE = 500;

function resolveCategory(category) {
  const categoryId = typeof category === "string" ? category : category?.id;
  const schema = inventoryCategoryConfig[categoryId];
  if (!schema) throw new InventoryModelError("inventory/type-not-found");
  return schema;
}

function buildSearchPattern(rawQuery) {
  const normalized = normalizeText(rawQuery);
  if (normalized.length < 2) return null;
  return `%${escapeLikePattern(normalized)}%`;
}

function mapEventDocument(snapshot) {
  return { id: snapshot.id, ...snapshot.data() };
}

function buildHistoryPage(snapshot, pageSize) {
  return {
    events: snapshot.docs.map(mapEventDocument),
    nextCursor: snapshot.docs.at(-1) ?? null,
    hasMore: snapshot.size === pageSize
  };
}

export async function getAllCategoryAvailableCounts() {
  const entries = await Promise.all(
    inventoryCategoryIds.map(async category => {
      const snapshot = await getCountFromServer(
        query(collection(db, category), where("quantity", ">", 0))
      );
      return [category, snapshot.data().count];
    })
  );
  return Object.fromEntries(entries);
}

export async function getCategoryGroups(category) {
  const schema = resolveCategory(category);

  const pipeline = db
    .pipeline()
    .collection(schema.id)
    .aggregate({
      accumulators: [
        first(field(schema.groupField)).as("title"),
        countIf(greaterThan(field("quantity"), 0)).as("availableCount"),
        countAll().as("totalCount")
      ],
      groups: [field("groupKey").as("groupKey")]
    })
    .sort(ascending(field("groupKey")));

  const snapshot = await execute(pipeline);
  return snapshot.results.map(result => {
    const data = result.data();
    const totalCount = data.totalCount ?? 0;
    const availableCount = data.availableCount ?? 0;
    return {
      groupKey: data.groupKey,
      title: data.title,
      availableCount,
      totalCount,
      outOfStockCount: totalCount - availableCount
    };
  });
}

export async function getGroupItems({
  category,
  groupValue,
  stockFilter = "available",
  pageSize = 50,
  cursor = null
} = {}) {
  const schema = resolveCategory(category);
  const groupKey = normalizeText(groupValue);
  if (!groupKey) throw new InventoryModelError("inventory/group-value-required");
  if (stockFilter !== "available" && stockFilter !== "outOfStock") {
    throw new InventoryModelError("inventory/stock-filter-invalid");
  }

  const constraints = [
    where("groupKey", "==", groupKey),
    stockFilter === "outOfStock" ? where("quantity", "==", 0) : where("quantity", ">", 0),
    orderBy("sortKey", "asc")
  ];
  if (stockFilter === "available") constraints.push(orderBy("quantity", "asc"));
  constraints.push(orderBy(documentId(), "asc"));
  if (cursor) constraints.push(startAfter(cursor));
  constraints.push(limit(pageSize));

  const snapshot = await getDocs(query(collection(db, schema.id), ...constraints));
  return {
    items: snapshot.docs.map(itemDoc =>
      mapInventoryItemDocument(itemDoc.id, itemDoc.data(), schema.id)
    ),
    nextCursor: snapshot.docs.at(-1) ?? null,
    hasMore: snapshot.size === pageSize
  };
}

export async function getGroupOutOfStockCount({ category, groupValue } = {}) {
  const schema = resolveCategory(category);
  const groupKey = normalizeText(groupValue);
  if (!groupKey) throw new InventoryModelError("inventory/group-value-required");

  const snapshot = await getCountFromServer(
    query(
      collection(db, schema.id),
      where("groupKey", "==", groupKey),
      where("quantity", "==", 0)
    )
  );
  return snapshot.data().count;
}

export async function searchCategory({ category, rawQuery, limitCount = 50 } = {}) {
  const schema = resolveCategory(category);
  const pattern = buildSearchPattern(rawQuery);
  if (!pattern) return [];

  const pipeline = db
    .pipeline()
    .collection(schema.id)
    .where(like(field("searchText"), pattern))
    .sort(ascending(field("sortKey")), ascending(field("__name__")))
    .limit(limitCount);

  const snapshot = await execute(pipeline);
  return snapshot.results.map(result =>
    mapInventoryItemDocument(result.id, result.data(), schema.id)
  );
}

export async function searchGroup({
  category,
  groupValue,
  rawQuery,
  limitCount = 50
} = {}) {
  const schema = resolveCategory(category);
  const groupKey = normalizeText(groupValue);
  if (!groupKey) throw new InventoryModelError("inventory/group-value-required");
  const pattern = buildSearchPattern(rawQuery);
  if (!pattern) return [];

  const pipeline = db
    .pipeline()
    .collection(schema.id)
    .where(and(equal(field("groupKey"), groupKey), like(field("searchText"), pattern)))
    .sort(ascending(field("sortKey")), ascending(field("__name__")))
    .limit(limitCount);

  const snapshot = await execute(pipeline);
  return snapshot.results.map(result =>
    mapInventoryItemDocument(result.id, result.data(), schema.id)
  );
}

export async function searchAll({ rawQuery, limitPerCategory = 25 } = {}) {
  const normalized = normalizeText(rawQuery);
  if (normalized.length < 2) return { results: {}, failedCategories: [] };

  const settled = await Promise.allSettled(
    inventoryCategoryIds.map(category =>
      searchCategory({ category, rawQuery: normalized, limitCount: limitPerCategory })
    )
  );

  const results = {};
  const failedCategories = [];
  settled.forEach((outcome, index) => {
    const category = inventoryCategoryIds[index];
    if (outcome.status === "fulfilled") {
      results[category] = outcome.value;
    } else {
      failedCategories.push(category);
    }
  });

  return { results, failedCategories };
}

export async function getUserActivity({ actorUid, limitCount = 50, cursor = null } = {}) {
  if (typeof actorUid !== "string" || !actorUid.trim()) {
    throw new InventoryModelError("inventory/user-uid-required");
  }

  const constraints = [where("actorUid", "==", actorUid), orderBy("occurredAt", "desc")];
  if (cursor) constraints.push(startAfter(cursor));
  constraints.push(limit(limitCount));

  const snapshot = await getDocs(query(collectionGroup(db, "events"), ...constraints));
  return buildHistoryPage(snapshot, limitCount);
}

export async function getItemHistory({
  category,
  itemId,
  limitCount = 50,
  cursor = null
} = {}) {
  const schema = resolveCategory(category);
  if (typeof itemId !== "string" || !itemId.trim()) {
    throw new InventoryModelError("inventory/item-id-required");
  }

  const constraints = [where("itemId", "==", itemId), orderBy("occurredAt", "desc")];
  if (cursor) constraints.push(startAfter(cursor));
  constraints.push(limit(limitCount));

  const snapshot = await getDocs(
    query(collection(db, "inventoryHistory", schema.id, "events"), ...constraints)
  );
  return buildHistoryPage(snapshot, limitCount);
}

function toValidBoundDate(value) {
  if (value === null || value === undefined) return null;
  let date = null;
  if (value instanceof Date) {
    date = value;
  } else if (typeof value?.toDate === "function") {
    date = value.toDate();
  }
  if (!(date instanceof Date) || !Number.isFinite(date.getTime())) {
    return null;
  }
  return date;
}

function normalizeReportTypes(types) {
  if (types === null || types === undefined || types === "" || types === "all") {
    return null;
  }

  let typeList;
  if (typeof types === "string") {
    typeList = [types];
  } else if (Array.isArray(types)) {
    if (types.length === 0) return null;
    typeList = types;
  } else {
    throw new InventoryModelError("inventory/invalid-event-type");
  }

  const seen = new Set();
  for (const entry of typeList) {
    if (typeof entry !== "string" || !HISTORY_EVENT_TYPES.includes(entry)) {
      throw new InventoryModelError("inventory/invalid-event-type");
    }
    seen.add(entry);
  }

  const uniqueTypes = HISTORY_EVENT_TYPES.filter(type => seen.has(type));
  if (uniqueTypes.length === HISTORY_EVENT_TYPES.length) {
    return null;
  }
  return uniqueTypes;
}

function normalizeReportFilters({
  category = null,
  types = null,
  actorUid = null,
  startDate = null,
  endExclusiveDate = null,
  dateRange = null
} = {}) {
  const normalizedCategory =
    category === null || category === undefined || category === "" || category === "all"
      ? null
      : resolveCategory(category).id;

  const normalizedTypes = normalizeReportTypes(types);

  let normalizedActorUid = null;
  if (actorUid !== null && actorUid !== undefined && actorUid !== "" && actorUid !== "all") {
    if (typeof actorUid !== "string" || !actorUid.trim()) {
      throw new InventoryModelError("inventory/user-uid-required");
    }
    normalizedActorUid = actorUid.trim();
  }

  const resolvedStart = toValidBoundDate(startDate ?? dateRange?.startDate ?? null);
  const resolvedEnd = toValidBoundDate(
    endExclusiveDate ?? dateRange?.endExclusiveDate ?? null
  );
  if (
    !resolvedStart ||
    !resolvedEnd ||
    resolvedStart.getTime() >= resolvedEnd.getTime()
  ) {
    throw new InventoryModelError("inventory/invalid-date-range");
  }

  return {
    category: normalizedCategory,
    types: normalizedTypes,
    actorUid: normalizedActorUid,
    startTimestamp: Timestamp.fromDate(resolvedStart),
    endExclusiveTimestamp: Timestamp.fromDate(resolvedEnd)
  };
}

function roundTwoDecimals(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0;
  return Math.round(numeric * 100) / 100;
}

async function fetchReportEventsWithFilters(normalized, limitCount, cursor = null) {
  const constraints = [];
  if (normalized.category) {
    constraints.push(where("category", "==", normalized.category));
  }
  if (normalized.types) {
    if (normalized.types.length === 1) {
      constraints.push(where("type", "==", normalized.types[0]));
    } else {
      constraints.push(where("type", "in", normalized.types));
    }
  }
  if (normalized.actorUid) {
    constraints.push(where("actorUid", "==", normalized.actorUid));
  }
  constraints.push(where("occurredAt", ">=", normalized.startTimestamp));
  constraints.push(where("occurredAt", "<", normalized.endExclusiveTimestamp));
  constraints.push(orderBy("occurredAt", "desc"));
  if (cursor) {
    constraints.push(startAfter(cursor));
  }
  constraints.push(limit(limitCount));

  const snapshot = await getDocs(query(collectionGroup(db, "events"), ...constraints));
  return buildHistoryPage(snapshot, limitCount);
}

export async function getReportEventsPage({
  category = null,
  types = null,
  actorUid = null,
  startDate = null,
  endExclusiveDate = null,
  dateRange = null,
  limitCount = 50,
  cursor = null
} = {}) {
  if (!Number.isInteger(limitCount) || limitCount < 1 || limitCount > MAX_REPORT_PAGE_SIZE) {
    throw new InventoryModelError("inventory/invalid-limit");
  }

  const normalized = normalizeReportFilters({
    category,
    types,
    actorUid,
    startDate,
    endExclusiveDate,
    dateRange
  });

  return fetchReportEventsWithFilters(normalized, limitCount, cursor);
}

export async function getReportSummaryKpis({
  category = null,
  types = null,
  actorUid = null,
  startDate = null,
  endExclusiveDate = null,
  dateRange = null
} = {}) {
  const normalized = normalizeReportFilters({
    category,
    types,
    actorUid,
    startDate,
    endExclusiveDate,
    dateRange
  });

  const predicates = [
    greaterThanOrEqual(field("occurredAt"), normalized.startTimestamp),
    lessThan(field("occurredAt"), normalized.endExclusiveTimestamp)
  ];
  if (normalized.category) {
    predicates.push(equal(field("category"), normalized.category));
  }
  if (normalized.types) {
    if (normalized.types.length === 1) {
      predicates.push(equal(field("type"), normalized.types[0]));
    } else {
      predicates.push(equalAny(field("type"), normalized.types));
    }
  }
  if (normalized.actorUid) {
    predicates.push(equal(field("actorUid"), normalized.actorUid));
  }

  const filterExpr = and(...predicates);

  const summaryPipeline = db
    .pipeline()
    .collectionGroup("events")
    .where(filterExpr)
    .aggregate({
      accumulators: [
        countAll().as("totalMovements"),
        sum(
          conditional(
            equalAny(field("type"), ["purchase", "restock"]),
            field("movementTotal"),
            constant(0)
          )
        ).as("totalSpendEgp")
      ]
    });

  const byUnitPipeline = db
    .pipeline()
    .collectionGroup("events")
    .where(filterExpr)
    .aggregate({
      groups: [field("unit").as("unit")],
      accumulators: [
        sum(
          conditional(
            equalAny(field("type"), ["purchase", "restock"]),
            field("quantityAdded"),
            constant(0)
          )
        ).as("totalIn"),
        sum(
          conditional(
            equal(field("type"), "dispense"),
            field("quantityDispensed"),
            constant(0)
          )
        ).as("totalOut")
      ]
    })
    .sort(ascending(field("unit")));

  const [summarySnapshot, byUnitSnapshot] = await Promise.all([
    execute(summaryPipeline),
    execute(byUnitPipeline)
  ]);

  const summaryData = summarySnapshot.results[0]?.data() ?? {};
  const totalMovements = Number(summaryData.totalMovements ?? 0) || 0;
  const totalSpendEgp = roundTwoDecimals(summaryData.totalSpendEgp ?? 0);

  const byUnit = byUnitSnapshot.results
    .map(result => {
      const data = result.data();
      return {
        unit: data.unit,
        totalIn: roundTwoDecimals(data.totalIn ?? 0),
        totalOut: roundTwoDecimals(data.totalOut ?? 0)
      };
    })
    .filter(entry => typeof entry.unit === "string" && entry.unit.length > 0);

  return {
    totalMovements,
    totalSpendEgp,
    byUnit
  };
}

export async function getReportExportRows({
  category = null,
  types = null,
  actorUid = null,
  startDate = null,
  endExclusiveDate = null,
  dateRange = null,
  maxRows = MAX_EXPORT_ROWS
} = {}) {
  if (!Number.isInteger(maxRows) || maxRows < 1) {
    throw new InventoryModelError("inventory/invalid-limit");
  }

  const cappedMax = Math.min(maxRows, MAX_EXPORT_ROWS);
  const normalized = normalizeReportFilters({
    category,
    types,
    actorUid,
    startDate,
    endExclusiveDate,
    dateRange
  });

  const targetLimit = cappedMax + 1;
  const collected = [];
  let cursor = null;

  while (collected.length < targetLimit) {
    const batchSize = Math.min(MAX_REPORT_PAGE_SIZE, targetLimit - collected.length);
    const page = await fetchReportEventsWithFilters(normalized, batchSize, cursor);
    collected.push(...page.events);

    if (!page.hasMore || !page.nextCursor) {
      break;
    }
    cursor = page.nextCursor;
  }

  const truncated = collected.length > cappedMax;
  const rows = truncated ? collected.slice(0, cappedMax) : collected;

  return {
    rows,
    truncated,
    limit: cappedMax
  };
}
