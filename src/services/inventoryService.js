import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  startAfter,
  where,
  writeBatch,
} from "firebase/firestore";
import { countAll, execute, field, like } from "firebase/firestore/pipelines";
import {
  InventoryModelError,
  MAX_INVENTORY_NUMBER,
  inventoryCategoryConfig,
  inventoryCategoryIds,
  inventoryCategorySchemas,
  inventoryCategoryTypes,
  mapInventoryItemDocument,
  validateEditItemInput,
  validateNewItemInput,
} from "../models/inventoryModel.js";
import { buildDeleteEventId, buildHistoryEvent } from "../models/inventoryHistoryModel.js";
import { auth, db } from "./firebaseConfig.js";

export const CATEGORY_CONFIG = inventoryCategoryConfig;

export const CATEGORIES = inventoryCategoryIds;

export function newEventRef(category) {
  return doc(collection(db, "inventoryHistory", category, "events"));
}

export function getDeleteEventRef(category, itemId, updatedAt) {
  if (
    !updatedAt
    || !Number.isInteger(updatedAt.seconds)
    || !Number.isInteger(updatedAt.nanoseconds)
  ) {
    fail("inventory/item-needs-migration");
  }

  const eventId = buildDeleteEventId(itemId, updatedAt.seconds, updatedAt.nanoseconds);
  return doc(db, "inventoryHistory", category, "events", eventId);
}

export const DELETE_BATCH_SIZE = 20;

export function chunkDeleteItems(items, batchSize = DELETE_BATCH_SIZE) {
  if (
    !Number.isInteger(batchSize)
    || batchSize <= 0
    || batchSize > DELETE_BATCH_SIZE
  ) {
    fail("inventory/invalid-batch-size", {
      batchSize,
      max: DELETE_BATCH_SIZE,
    });
  }

  const chunks = [];
  for (let index = 0; index < items.length; index += batchSize) {
    chunks.push(items.slice(index, index + batchSize));
  }
  return chunks;
}

/** Load the fixed category definitions used by the inventory screens. */
export async function listInventoryTypes() {
  return inventoryCategoryTypes.map((type) => ({
    ...type,
    details: {
      ...type.details,
      unitOptions: [...type.details.unitOptions],
    },
  }));
}

/** Load every row from each direct category collection. */
export async function listInventoryItems() {
  const itemLists = await Promise.all(inventoryCategorySchemas.map(async ({ id: category }) => {
    const snapshot = await getDocs(collection(db, category));
    return snapshot.docs.map((itemDoc) => ({
      ...mapInventoryItemDocument(itemDoc.id, itemDoc.data()),
      categoryId: category,
    }));
  }));

  return itemLists.flat();
}

/** Create an item and its opening purchase event in one transaction. */
export async function createItem({ category, identity, unit, quantity, cost, minimumQuantity }) {
  const validated = validateNewItemInput(category, {
    identity,
    unit,
    quantity,
    cost,
    minimumQuantity,
  });

  const uid = requireCurrentUid();
  const actorName = resolveActorName();
  const config = getCategoryConfig(validated.category);
  const identityParts = config.identityFields.map((fieldName) => validated.identity[fieldName]);
  const itemId = toSafeDocId(identityParts);
  const searchText = normalizeText(identityParts.join(" "));
  const eventRef = newEventRef(validated.category);
  const itemRef = doc(db, validated.category, itemId);

  await runTransaction(db, async (transaction) => {
    const existing = await transaction.get(itemRef);
    if (existing.exists()) {
      fail("inventory/item-already-exists", { itemId });
    }

    transaction.set(itemRef, {
      ...validated.identity,
      quantity: validated.quantity,
      unit: validated.unit,
      cost: validated.cost,
      minimumQuantity: validated.minimumQuantity,
      searchText,
      updatedAt: serverTimestamp(),
      previousDates: [],
      lastEventId: eventRef.id,
    });

    transaction.set(eventRef, buildHistoryEvent({
      type: "purchase",
      category: validated.category,
      itemId,
      actorUid: uid,
      actorName,
      occurredAt: serverTimestamp(),
      quantityAdded: validated.quantity,
      unitCost: validated.cost,
    }));
  });

  return itemId;
}

export async function restockItem({ category, itemId, quantityToAdd, unitCost }) {
  getCategoryConfig(category);
  assertValidItemId(itemId);
  const quantity = requireContractNumber(quantityToAdd, "inventory/invalid-quantity", {
    allowZero: false,
  });
  const cost = requireContractNumber(unitCost, "inventory/invalid-cost");

  const uid = requireCurrentUid();
  const actorName = resolveActorName();
  const eventRef = newEventRef(category);
  const itemRef = doc(db, category, itemId);

  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(itemRef);
    if (!snapshot.exists()) {
      fail("inventory/item-not-found", { itemId });
    }

    const item = snapshot.data();
    assertMigratedItem(item, itemId);

    if (item.quantity > item.minimumQuantity) {
      fail("inventory/restock-above-minimum", {
        itemId,
        currentBalance: item.quantity,
        minimumQuantity: item.minimumQuantity,
      });
    }

    const event = buildHistoryEvent({
      type: "restock",
      category,
      itemId,
      actorUid: uid,
      actorName,
      occurredAt: serverTimestamp(),
      before: item.quantity,
      quantityAdded: quantity,
      unitCost: cost,
    });

    transaction.update(itemRef, {
      quantity: item.quantity + quantity,
      cost,
      updatedAt: serverTimestamp(),
      previousDates: [...item.previousDates, item.updatedAt],
      lastOp: "restock",
      lastEventId: eventRef.id,
    });

    transaction.set(eventRef, event);
  });
}

/** Dispense stock from an item and record the movement in one transaction. */
export async function dispenseItem({ category, itemId, quantityToDispense }) {
  getCategoryConfig(category);
  assertValidItemId(itemId);
  const quantity = requireContractNumber(quantityToDispense, "inventory/invalid-quantity", {
    allowZero: false,
  });

  const uid = requireCurrentUid();
  const actorName = resolveActorName();
  const eventRef = newEventRef(category);
  const itemRef = doc(db, category, itemId);

  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(itemRef);
    if (!snapshot.exists()) {
      fail("inventory/item-not-found", { itemId });
    }

    const item = snapshot.data();
    assertMigratedItem(item, itemId);

    if (quantity > item.quantity) {
      fail("inventory/insufficient-stock", {
        itemId,
        available: item.quantity,
        requested: quantity,
      });
    }

    const event = buildHistoryEvent({
      type: "dispense",
      category,
      itemId,
      actorUid: uid,
      actorName,
      occurredAt: serverTimestamp(),
      before: item.quantity,
      quantityDispensed: quantity,
    });

    transaction.update(itemRef, {
      quantity: event.after,
      updatedAt: serverTimestamp(),
      previousDates: [...item.previousDates, item.updatedAt],
      lastOp: "dispense",
      lastEventId: eventRef.id,
    });

    transaction.set(eventRef, event);
  });
}

/** Change exactly one editable field and record the correction. */
export async function editItemField({ category, itemId, field, value }) {
  getCategoryConfig(category);
  assertValidItemId(itemId);
  const validated = validateEditItemInput(category, { field, value });

  const uid = requireCurrentUid();
  const actorName = resolveActorName();
  const eventRef = newEventRef(category);
  const itemRef = doc(db, category, itemId);

  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(itemRef);
    if (!snapshot.exists()) {
      fail("inventory/item-not-found", { itemId });
    }

    const item = snapshot.data();
    assertMigratedItem(item, itemId);

    const oldValue = item[validated.field];
    if (oldValue === validated.value) {
      fail("inventory/no-change", { itemId, field: validated.field });
    }

    if (validated.field === "unit" && item.quantity !== 0) {
      fail("inventory/unit-change-requires-zero-balance", {
        itemId,
        currentBalance: item.quantity,
      });
    }

    const event = buildHistoryEvent({
      type: "edit",
      category,
      itemId,
      actorUid: uid,
      actorName,
      occurredAt: serverTimestamp(),
      field: validated.field,
      oldValue,
      newValue: validated.value,
    });

    transaction.update(itemRef, {
      [validated.field]: validated.value,
      updatedAt: serverTimestamp(),
      previousDates: [...item.previousDates, item.updatedAt],
      lastOp: "edit",
      lastEventId: eventRef.id,
    });

    transaction.set(eventRef, event);
  });
}

/** Correct a counted balance and record the difference with its reason. */
export async function adjustItemQuantity({ category, itemId, newQuantity, reason }) {
  getCategoryConfig(category);
  assertValidItemId(itemId);
  const quantity = requireContractNumber(newQuantity, "inventory/invalid-quantity");
  const trimmedReason = requireReason(reason);

  const uid = requireCurrentUid();
  const actorName = resolveActorName();
  const eventRef = newEventRef(category);
  const itemRef = doc(db, category, itemId);

  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(itemRef);
    if (!snapshot.exists()) {
      fail("inventory/item-not-found", { itemId });
    }

    const item = snapshot.data();
    assertMigratedItem(item, itemId);

    if (quantity === item.quantity) {
      fail("inventory/no-change", { itemId });
    }

    const event = buildHistoryEvent({
      type: "adjustment",
      category,
      itemId,
      actorUid: uid,
      actorName,
      occurredAt: serverTimestamp(),
      before: item.quantity,
      after: quantity,
      reason: trimmedReason,
    });

    transaction.update(itemRef, {
      quantity,
      updatedAt: serverTimestamp(),
      previousDates: [...item.previousDates, item.updatedAt],
      lastOp: "adjust",
      lastEventId: eventRef.id,
    });

    transaction.set(eventRef, event);
  });
}

export async function deleteItems({ category, itemIds }) {
  getCategoryConfig(category);
  if (!Array.isArray(itemIds) || itemIds.length === 0) {
    fail("inventory/item-id-required");
  }

  const uniqueItemIds = [...new Set(itemIds)];
  uniqueItemIds.forEach(assertValidItemId);

  const uid = requireCurrentUid();
  const actorName = resolveActorName();

  const items = await Promise.all(uniqueItemIds.map(async (itemId) => {
    const snapshot = await getDoc(doc(db, category, itemId));
    if (!snapshot.exists()) {
      fail("inventory/item-not-found", { itemId });
    }

    const item = snapshot.data();
    if (
      !item.updatedAt
      || !Number.isInteger(item.updatedAt.seconds)
      || !Number.isInteger(item.updatedAt.nanoseconds)
    ) {
      fail("inventory/item-needs-migration", { itemId });
    }

    return { itemId, item };
  }));

  const batches = chunkDeleteItems(items);
  const appliedBatches = [];

  for (let index = 0; index < batches.length; index += 1) {
    const batch = writeBatch(db);

    for (const { itemId, item } of batches[index]) {
      const eventRef = getDeleteEventRef(category, itemId, item.updatedAt);
      batch.delete(doc(db, category, itemId));
      batch.set(eventRef, buildHistoryEvent({
        type: "delete",
        category,
        itemId,
        actorUid: uid,
        actorName,
        occurredAt: serverTimestamp(),
        itemSnapshot: item,
      }));
    }

    try {
      await batch.commit();
    } catch (error) {
      if (error && typeof error === "object") {
        error.details = {
          ...(error.details ?? {}),
          appliedBatches: [...appliedBatches],
          failedBatch: index,
          totalBatches: batches.length,
        };
      }
      throw error;
    }

    appliedBatches.push(index);
  }

  return {
    deletedItemIds: uniqueItemIds,
    appliedBatches,
    totalBatches: batches.length,
  };
}

/** Read one page of a category's history events, oldest first. */
export async function getCategoryHistory({ category, pageSize = 50, cursor = null } = {}) {
  getCategoryConfig(category);

  if (!Number.isInteger(pageSize) || pageSize <= 0) {
    fail("inventory/invalid-page-size", { pageSize });
  }

  const constraints = [
    orderBy("occurredAt", "asc"),
    limit(pageSize),
  ];

  if (cursor) {
    constraints.push(startAfter(cursor));
  }

  const snapshot = await getDocs(
    query(collection(db, "inventoryHistory", category, "events"), ...constraints)
  );

  return {
    events: snapshot.docs.map((eventDoc) => ({
      id: eventDoc.id,
      ...eventDoc.data(),
    })),
    nextCursor: snapshot.docs.length === pageSize
      ? snapshot.docs[snapshot.docs.length - 1]
      : null,
  };
}

// =========================================================
// 1. الأخطاء ودوال التطبيع والتحقق
// =========================================================

// نفس شكل الأخطاء في inventoryModel: message = code، وتفاصيل إضافية في details
function fail(code, details = null) {
  const error = new InventoryModelError(code);
  if (details) error.details = details;
  throw error;
}

const ARABIC_DIGITS_MAP = {
  "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4",
  "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9",
  "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4",
  "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9",
};

export function normalizeText(value = "") {
  return String(value)
    .replace(/[٠-٩۰-۹]/g, (digit) => ARABIC_DIGITS_MAP[digit])
    .replace(/٫/g, ".")
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/\s*%/g, "%")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
}

export function toSafeDocId(parts) {
  const cleaned = parts.map((part) => normalizeText(part).replace(/\//g, "-"));

  if (cleaned.some((part) => !part)) {
    fail("inventory/item-key-fields-required");
  }

  const docId = cleaned.join("::");
  if (docId === "." || docId === ".." || new TextEncoder().encode(docId).length > 1500) {
    fail("inventory/item-key-invalid");
  }

  return docId;
}

export function escapeLikePattern(value) {
  return value.replace(/([\\_%])/g, "\\$1");
}

function getCategoryConfig(category) {
  const config = CATEGORY_CONFIG[category];
  if (!config) {
    fail("inventory/type-not-found", { category });
  }
  return config;
}

function requireCurrentUid() {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    fail("inventory/unauthenticated");
  }
  return uid;
}

function assertValidItemId(itemId) {
  if (typeof itemId !== "string" || !itemId.trim()) {
    fail("inventory/item-id-required");
  }
}

function requireContractNumber(value, code, { allowZero = true } = {}) {
  if (
    typeof value !== "number"
    || !Number.isFinite(value)
    || value < 0
    || value > MAX_INVENTORY_NUMBER
    || (!allowZero && value === 0)
  ) {
    fail(code);
  }
  return value;
}

function requireReason(value) {
  const reason = typeof value === "string" ? value.trim() : "";
  if (!reason || reason.length > 500) {
    fail("inventory/invalid-reason", { maxLength: 500 });
  }
  return reason;
}

function assertMigratedItem(item, itemId) {
  if (
    item.createdAt !== undefined
    || !Array.isArray(item.previousDates)
    || typeof item.minimumQuantity !== "number"
    || !Number.isFinite(item.minimumQuantity)
    || !item.updatedAt
  ) {
    fail("inventory/item-needs-migration", { itemId });
  }
}

function resolveActorName() {
  const user = auth.currentUser;
  const displayName = String(user?.displayName ?? "").trim();
  const email = String(user?.email ?? "").trim();
  const actorName = (displayName || email).slice(0, 120);
  if (!actorName) {
    fail("inventory/actor-name-missing");
  }
  return actorName;
}

// =========================================================
// 3. دوال العرض والتجميع والبحث (Pagination & Pipelines)
// =========================================================

/**
 * جلب المجموعات وعدد العناصر داخل كل مجموعة لفئة واحدة عبر Pipelines.
 * يرجع [{ id, title, count }] (id و title هما اسم المجموعة).
 */
export async function getCategoryGroups(category) {
  const config = getCategoryConfig(category);

  const snapshot = await execute({
    pipeline: db
      .pipeline()
      .collection(category)
      .aggregate({
        accumulators: [countAll().as("count")],
        groups: [field(config.groupField).as("groupName")],
      }),
  });

  return snapshot.results.map((result) => {
    const data = result.data();
    return { id: data.groupName, title: data.groupName, count: data.count };
  });
}

/**
 * جلب العناصر داخل مجموعة معينة مع ترقيم صفحات (Pagination).
 * يرجع { items, nextCursor } والعناصر بشكل { ...data, id, categoryId }.
 */
export async function getGroupItems({ category, groupValue, pageSize = 50, cursor = null }) {
  const config = getCategoryConfig(category);

  const constraints = [
    where(config.groupField, "==", groupValue),
    orderBy("updatedAt", "desc"),
    limit(pageSize),
  ];

  if (cursor) {
    constraints.push(startAfter(cursor));
  }

  const snap = await getDocs(query(collection(db, category), ...constraints));

  return {
    items: snap.docs.map((d) => ({
      ...mapInventoryItemDocument(d.id, d.data()),
      categoryId: category,
    })),
    nextCursor: snap.docs.length === pageSize ? snap.docs[snap.docs.length - 1] : null,
  };
}

/**
 * البحث داخل فئة واحدة على السيرفر باستخدام Pipelines على حقل searchText.
 * يرجع مصفوفة عناصر بشكل { ...data, id, categoryId }.
 */
export async function searchCategory({ category, rawQuery, limitCount = 50 }) {
  getCategoryConfig(category);

  const normalized = normalizeText(rawQuery);
  if (!normalized) return [];

  const pattern = `%${escapeLikePattern(normalized)}%`;

  const snapshot = await execute({
    pipeline: db
      .pipeline()
      .collection(category)
      .where(like(field("searchText"), pattern))
      .limit(limitCount),
  });

  return snapshot.results.map((result) => ({
    ...mapInventoryItemDocument(result.id, result.data()),
    categoryId: category,
  }));
}

/**
 * البحث الشامل في الفئات الست معاً باستخدام Promise.allSettled.
 */
export async function searchAll({ rawQuery, limitPerCategory = 25 }) {
  const normalized = normalizeText(rawQuery);
  if (!normalized) {
    return { resultsByCategory: {}, failedCategories: [] };
  }

  const settled = await Promise.allSettled(
    CATEGORIES.map(async (category) => ({
      category,
      items: await searchCategory({
        category,
        rawQuery: normalized,
        limitCount: limitPerCategory,
      }),
    }))
  );

  const resultsByCategory = {};
  const failedCategories = [];

  settled.forEach((outcome, index) => {
    const category = CATEGORIES[index];
    if (outcome.status === "fulfilled") {
      if (outcome.value.items.length > 0) {
        resultsByCategory[category] = outcome.value.items;
      }
    } else {
      failedCategories.push({ category, error: outcome.reason });
    }
  });

  return { resultsByCategory, failedCategories };
}
