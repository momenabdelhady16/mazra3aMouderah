import {
  collection,
  deleteDoc,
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
  createInventoryItemId,
  getInventorySubcollectionName,
  InventoryModelError,
  inventoryCategoryConfig,
  inventoryCategoryIds,
  inventoryCategorySchemas,
  inventoryCategoryTypes,
  mapInventoryItemDocument,
} from "../models/inventoryModel.js";
import { buildDeleteEventId } from "../models/inventoryHistoryModel.js";
import { auth, db } from "./firebaseConfig.js";

export const LOGS_COLLECTION = "inventoryLogs";

export const CATEGORY_CONFIG = inventoryCategoryConfig;

export const CATEGORIES = inventoryCategoryIds;

const UI_ITEMS_COLLECTION = "inventoryItems";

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

function requireUid(uid) {
  const currentUid = requireCurrentUid();
  if (uid && uid !== currentUid) {
    fail("inventory/unauthenticated");
  }
  return currentUid;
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

/** Create an inventory row in the schema enforced by firestore.rules. */
export async function addInventoryItem(uid, item) {
  const ownerUid = requireUid(uid);
  const { categoryId } = item ?? {};
  getInventorySubcollectionName(categoryId);
  const itemId = createInventoryItemId(item);
  const itemRef = doc(
    db,
    UI_ITEMS_COLLECTION,
    categoryId,
    getInventorySubcollectionName(categoryId),
    itemId
  );

  await runTransaction(db, async (transaction) => {
    const existing = await transaction.get(itemRef);
    if (existing.exists()) {
      fail("inventory/item-already-exists", { itemId });
    }

    const now = serverTimestamp();
    transaction.set(itemRef, {
      id: itemId,
      name: item.name,
      categoryId,
      type: item.type,
      quantity: item.quantity,
      unit: item.unit,
      cost: item.cost,
      ownerUid,
      createdAt: now,
      updatedAt: now,
    });
  });

  return itemId;
}

/** Delete one row from the selected category's configured subcollection. */
export async function removeInventoryItem(uid, categoryId, itemId) {
  requireUid(uid);
  const collectionName = getInventorySubcollectionName(categoryId);
  assertValidItemId(itemId);
  await deleteDoc(doc(db, UI_ITEMS_COLLECTION, categoryId, collectionName, itemId));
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

function assertValidNumber(value, code, { allowZero = true } = {}) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    fail(code);
  }
  if (allowZero ? value < 0 : value <= 0) {
    fail(code);
  }
}

function resolveUnit(config, unit) {
  const resolved = unit ?? (config.allowedUnits.length === 1 ? config.allowedUnits[0] : null);
  if (!resolved) {
    fail("inventory/unit-required", { allowedUnits: config.allowedUnits });
  }
  if (!config.allowedUnits.includes(resolved)) {
    fail("inventory/unit-not-allowed", {
      allowedUnits: config.allowedUnits,
      received: unit,
    });
  }
  return resolved;
}

function extractIdentity(config, identityInput) {
  const identity = {};
  const rawParts = [];

  for (const fieldName of config.identityFields) {
    const raw = String(identityInput?.[fieldName] ?? "").trim();
    if (!raw) {
      fail("inventory/item-key-fields-required", { field: fieldName });
    }
    identity[fieldName] = raw;
    rawParts.push(raw);
  }

  return {
    identity,
    docId: toSafeDocId(rawParts),
    searchText: normalizeText(rawParts.join(" ")),
  };
}

function pickIdentitySnapshot(config, data) {
  const snapshot = {};
  for (const fieldName of config.identityFields) {
    snapshot[fieldName] = data[fieldName];
  }
  return snapshot;
}

// =========================================================
// 2. دوال الكتابة (إضافة/إنشاء، تعديل، صرف، حذف)
// =========================================================

/**
 * إنشاء عنصر جديد أو زيادة رصيد عنصر قائم بنفس الوحدة.
 * يرفض الإضافة إذا كان العنصر موجوداً بوحدة قياس مختلفة.
 * يرجع itemId (نص).
 */
export async function addOrCreateItem({ category, identity, quantityToAdd, unit, cost }) {
  const uid = requireCurrentUid();
  const config = getCategoryConfig(category);

  assertValidNumber(quantityToAdd, "inventory/invalid-quantity-adjustment", { allowZero: false });
  if (cost !== undefined) {
    assertValidNumber(cost, "inventory/invalid-cost", { allowZero: true });
  }

  const resolvedUnit = resolveUnit(config, unit);
  const { identity: cleanIdentity, docId, searchText } = extractIdentity(config, identity);

  const itemRef = doc(db, category, docId);
  const logRef = doc(collection(db, LOGS_COLLECTION));

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(itemRef);

    if (!snap.exists()) {
      assertValidNumber(cost, "inventory/invalid-cost", { allowZero: true });

      tx.set(itemRef, {
        ...cleanIdentity,
        quantity: quantityToAdd,
        unit: resolvedUnit,
        cost,
        searchText,
        updatedAt: serverTimestamp(),
      });

      tx.set(logRef, {
        action: "create",
        category,
        itemId: docId,
        identity: cleanIdentity,
        before: null,
        after: { quantity: quantityToAdd, unit: resolvedUnit, cost },
        quantityDelta: quantityToAdd,
        byUid: uid,
        createdAt: serverTimestamp(),
      });

      return;
    }

    const current = snap.data();

    if (current.unit !== resolvedUnit) {
      fail("inventory/unit-mismatch", {
        existingUnit: current.unit,
        incomingUnit: resolvedUnit,
      });
    }

    const nextQuantity = current.quantity + quantityToAdd;
    const nextCost = cost !== undefined ? cost : current.cost;

    tx.update(itemRef, {
      quantity: nextQuantity,
      cost: nextCost,
      updatedAt: serverTimestamp(),
    });

    tx.set(logRef, {
      action: "restock",
      category,
      itemId: docId,
      identity: pickIdentitySnapshot(config, current),
      before: { quantity: current.quantity, unit: current.unit, cost: current.cost },
      after: { quantity: nextQuantity, unit: current.unit, cost: nextCost },
      quantityDelta: quantityToAdd,
      byUid: uid,
      createdAt: serverTimestamp(),
    });
  });

  return docId;
}

/**
 * تعديل مباشر لبيانات عنصر قائم (الكمية، الوحدة، السعر).
 * تغيير الوحدة مسموح بشرط أن تكون الكمية الجديدة أكبر من 0.
 * لا يرجع شيئاً.
 */
export async function updateItem({ category, itemId, quantity, unit, cost }) {
  const uid = requireCurrentUid();
  const config = getCategoryConfig(category);

  assertValidItemId(itemId);
  assertValidNumber(quantity, "inventory/invalid-quantity", { allowZero: true });
  assertValidNumber(cost, "inventory/invalid-cost", { allowZero: true });
  const resolvedUnit = resolveUnit(config, unit);

  const itemRef = doc(db, category, itemId);
  const logRef = doc(collection(db, LOGS_COLLECTION));

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(itemRef);
    if (!snap.exists()) {
      fail("inventory/item-not-found", { itemId });
    }

    const current = snap.data();
    const isUnitChanged = current.unit !== resolvedUnit;

    if (isUnitChanged && quantity <= 0) {
      fail("inventory/unit-change-requires-positive-quantity");
    }

    tx.update(itemRef, {
      quantity,
      unit: resolvedUnit,
      cost,
      updatedAt: serverTimestamp(),
    });

    tx.set(logRef, {
      action: "edit",
      category,
      itemId,
      identity: pickIdentitySnapshot(config, current),
      before: { quantity: current.quantity, unit: current.unit, cost: current.cost },
      after: { quantity, unit: resolvedUnit, cost },
      quantityDelta: isUnitChanged ? null : quantity - current.quantity,
      byUid: uid,
      createdAt: serverTimestamp(),
    });
  });
}

/**
 * صرف كمية من عنصر قائم مع منع نزول الرصيد تحت 0.
 * لا يرجع شيئاً.
 */
export async function dispenseItem({ category, itemId, quantityToDispense }) {
  const uid = requireCurrentUid();
  const config = getCategoryConfig(category);

  assertValidItemId(itemId);
  assertValidNumber(quantityToDispense, "inventory/invalid-quantity-adjustment", { allowZero: false });

  const itemRef = doc(db, category, itemId);
  const logRef = doc(collection(db, LOGS_COLLECTION));

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(itemRef);
    if (!snap.exists()) {
      fail("inventory/item-not-found", { itemId });
    }

    const current = snap.data();
    const nextQuantity = current.quantity - quantityToDispense;

    if (nextQuantity < 0) {
      fail("inventory/insufficient-stock", {
        available: current.quantity,
        requested: quantityToDispense,
      });
    }

    tx.update(itemRef, {
      quantity: nextQuantity,
      updatedAt: serverTimestamp(),
    });

    tx.set(logRef, {
      action: "dispense",
      category,
      itemId,
      identity: pickIdentitySnapshot(config, current),
      before: { quantity: current.quantity, unit: current.unit, cost: current.cost },
      after: { quantity: nextQuantity, unit: current.unit, cost: current.cost },
      quantityDelta: -quantityToDispense,
      byUid: uid,
      createdAt: serverTimestamp(),
    });
  });
}

/**
 * حذف عنصر واحد أو عدة عناصر باستخدام writeBatch.
 * الحد الأقصى للدفعة 250 عنصراً (250 حذف + 250 تسجيل في inventoryLogs = 500 عملية).
 * يقرأ كل العناصر أولاً، وإذا أي عنصر غير موجود يرمي item-not-found قبل حذف أي شيء.
 * لا يرجع شيئاً.
 */
export async function deleteItems({ category, itemIds }) {
  const uid = requireCurrentUid();
  const config = getCategoryConfig(category);

  const uniqueIds = [...new Set(itemIds)].filter(
    (id) => typeof id === "string" && id.trim().length > 0
  );
  if (uniqueIds.length === 0) return;

  const CHUNK_SIZE = 250;

  const snaps = [];
  for (let i = 0; i < uniqueIds.length; i += CHUNK_SIZE) {
    const chunk = uniqueIds.slice(i, i + CHUNK_SIZE);
    const chunkSnaps = await Promise.all(chunk.map((id) => getDoc(doc(db, category, id))));
    snaps.push(...chunkSnaps);
  }

  const missing = snaps.find((snap) => !snap.exists());
  if (missing) {
    fail("inventory/item-not-found", { itemId: missing.id });
  }

  for (let i = 0; i < snaps.length; i += CHUNK_SIZE) {
    const batch = writeBatch(db);

    for (const snap of snaps.slice(i, i + CHUNK_SIZE)) {
      const current = snap.data();
      const logRef = doc(collection(db, LOGS_COLLECTION));

      batch.delete(snap.ref);
      batch.set(logRef, {
        action: "delete",
        category,
        itemId: snap.id,
        identity: pickIdentitySnapshot(config, current),
        before: { quantity: current.quantity, unit: current.unit, cost: current.cost },
        after: null,
        quantityDelta: -current.quantity,
        byUid: uid,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
  }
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
