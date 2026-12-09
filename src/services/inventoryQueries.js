import {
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
  countAll,
  countIf,
  equal,
  execute,
  field,
  first,
  greaterThan,
  like
} from "firebase/firestore/pipelines";
import { db } from "./firebaseConfig.js";
import {
  InventoryModelError,
  inventoryCategoryConfig,
  inventoryCategoryIds,
  mapInventoryItemDocument
} from "../models/inventoryModel.js";
import { escapeLikePattern, normalizeText } from "../models/inventoryValidation.js";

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
