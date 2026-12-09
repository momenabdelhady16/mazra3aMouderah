import { doc, getDoc, runTransaction, serverTimestamp } from "firebase/firestore";
import {
  InventoryModelError,
  MAX_INVENTORY_NUMBER,
  UNIT_LABELS,
  formatItemLabel,
  inventoryCategoryConfig,
  mapInventoryItemDocument
} from "../models/inventoryModel.js";
import {
  MAX_REASON_LENGTH,
  addQty,
  assertMovementTotal,
  buildGroupKey,
  buildSearchText,
  buildSortKey,
  cleanDisplayText,
  isValidUnitStep,
  isWithinInventoryBounds,
  subQty,
  toScaledUnits,
  toSafeDocId,
  validateNewItemInput
} from "../models/inventoryValidation.js";
import {
  buildDeleteEventId,
  buildHistoryEvent,
  generateSortableEventId
} from "../models/inventoryHistoryModel.js";

export const MAX_STOCKTAKE_BATCH_SIZE = 100;
export const STOCKTAKE_CONCURRENCY_LIMIT = 10;

const FORBIDDEN_STOCKTAKE_FIELDS = ["unit", "cost", "minimumQuantity"];

let firebaseClientsPromise = null;

async function getFirebaseClients() {
  if (!firebaseClientsPromise) {
    firebaseClientsPromise = import("./firebaseConfig.js").catch(error => {
      firebaseClientsPromise = null;
      throw error;
    });
  }
  return firebaseClientsPromise;
}

function resolveSchema(category) {
  const categoryId = typeof category === "string" ? category : category?.id;
  const schema = inventoryCategoryConfig[categoryId];
  if (!schema) throw new InventoryModelError("inventory/type-not-found");
  return schema;
}

function fail(code, details = null) {
  const error = new InventoryModelError(code);
  if (details) error.details = details;
  return error;
}

function conflictError(snapshot, category) {
  return fail("inventory/concurrency-conflict", {
    liveItem: mapInventoryItemDocument(snapshot.id, snapshot.data(), category)
  });
}

function requireItemId(itemId) {
  if (typeof itemId !== "string" || !itemId.trim()) {
    throw fail("inventory/item-id-required");
  }
  return itemId;
}

function requireReason(reason) {
  const cleaned = cleanDisplayText(reason);
  if (!cleaned || cleaned.length > MAX_REASON_LENGTH) {
    throw fail("inventory/invalid-reason");
  }
  return cleaned;
}

function requireExpectedLastEventId(expectedLastEventId) {
  if (typeof expectedLastEventId !== "string" || !expectedLastEventId.trim()) {
    throw fail("inventory/expected-last-event-id-required");
  }
  return expectedLastEventId;
}

function assertQuantity(value, unit, code, allowZero = true) {
  const validAmount = isWithinInventoryBounds(value) && isValidUnitStep(value, unit);
  if (!validAmount || (!allowZero && value === 0)) throw fail(code);
  return value;
}

function assertCost(value) {
  if (!isWithinInventoryBounds(value) || !isValidUnitStep(value, "cost")) {
    throw fail("inventory/invalid-cost");
  }
  return value;
}

function validateActorSnapshot(uid, snapshot) {
  if (!snapshot.exists()) throw fail("inventory/user-not-found");

  const data = snapshot.data();
  if (data?.disabled !== false) throw fail("inventory/user-disabled");

  const displayName = data?.displayName;
  if (typeof displayName !== "string" || !displayName.trim()) {
    throw fail("inventory/user-profile-invalid");
  }

  return { uid, displayName };
}

async function resolveActor(transaction, auth, db) {
  const uid = auth.currentUser?.uid;
  if (typeof uid !== "string" || !uid.trim()) {
    throw fail("inventory/auth-required");
  }

  const snapshot = await transaction.get(doc(db, "users", uid));
  return validateActorSnapshot(uid, snapshot);
}

async function resolveStandaloneActor(auth, db) {
  const uid = auth.currentUser?.uid;
  if (typeof uid !== "string" || !uid.trim()) {
    throw fail("inventory/auth-required");
  }

  const snapshot = await getDoc(doc(db, "users", uid));
  return validateActorSnapshot(uid, snapshot);
}

function eventRefFor(db, category, eventId) {
  return doc(db, "inventoryHistory", category, "events", eventId);
}

export async function createItem({ category, identity, unit, quantity, cost, minimumQuantity } = {}) {
  const schema = resolveSchema(category);
  const validated = validateNewItemInput(schema.id, {
    identity,
    unit,
    quantity,
    cost,
    minimumQuantity
  });

  const itemId = toSafeDocId(
    schema.identityFields.map(fieldName => validated.identity[fieldName])
  );
  const groupKey = buildGroupKey(schema.id, validated.identity);
  const sortKey = buildSortKey(schema.id, validated.identity);
  const searchText = buildSearchText(schema.id, validated.identity);
  const eventId = generateSortableEventId();
  const { auth, db } = await getFirebaseClients();

  return runTransaction(db, async transaction => {
    const actor = await resolveActor(transaction, auth, db);
    const itemRef = doc(db, schema.id, itemId);
    const existing = await transaction.get(itemRef);

    if (existing.exists()) {
      throw fail("inventory/item-already-exists", {
        existingItem: mapInventoryItemDocument(itemId, existing.data(), schema.id)
      });
    }

    const itemPayload = {
      ...validated.identity,
      groupKey,
      sortKey,
      searchText,
      quantity: validated.quantity,
      unit: validated.unit,
      cost: validated.cost,
      minimumQuantity: validated.minimumQuantity,
      updatedAt: serverTimestamp(),
      lastEventId: eventId
    };

    const event = buildHistoryEvent({
      category: schema.id,
      itemId,
      itemLabel: formatItemLabel(schema.id, validated.identity),
      unit: validated.unit,
      type: "purchase",
      actorUid: actor.uid,
      actorName: actor.displayName,
      occurredAt: serverTimestamp(),
      quantityAdded: validated.quantity,
      unitCost: validated.cost
    });

    transaction.set(itemRef, itemPayload);
    transaction.set(eventRefFor(db, schema.id, eventId), event);

    return {
      status: "created",
      itemId,
      groupValue: validated.identity[schema.groupField]
    };
  });
}

export async function restockItem({
  category,
  itemId,
  quantityToAdd,
  unitCost,
  expectedLastEventId = null
} = {}) {
  const schema = resolveSchema(category);
  const targetItemId = requireItemId(itemId);
  const eventId = generateSortableEventId();
  const { auth, db } = await getFirebaseClients();

  return runTransaction(db, async transaction => {
    const actor = await resolveActor(transaction, auth, db);
    const itemRef = doc(db, schema.id, targetItemId);
    const snapshot = await transaction.get(itemRef);
    if (!snapshot.exists()) throw fail("inventory/item-not-found");

    const existing = snapshot.data();
    if (expectedLastEventId !== null && existing.lastEventId !== expectedLastEventId) {
      throw conflictError(snapshot, schema.id);
    }
    if (!(existing.quantity <= existing.minimumQuantity)) {
      throw fail("inventory/restock-above-minimum");
    }

    assertQuantity(quantityToAdd, existing.unit, "inventory/invalid-quantity", false);
    assertCost(unitCost);

    const after = addQty(existing.quantity, quantityToAdd);
    if (after > MAX_INVENTORY_NUMBER) throw fail("inventory/invalid-quantity");
    assertMovementTotal(quantityToAdd, unitCost);

    const event = buildHistoryEvent({
      category: schema.id,
      itemId: targetItemId,
      itemLabel: formatItemLabel(schema.id, existing),
      unit: existing.unit,
      type: "restock",
      actorUid: actor.uid,
      actorName: actor.displayName,
      occurredAt: serverTimestamp(),
      before: existing.quantity,
      quantityAdded: quantityToAdd,
      unitCost
    });

    transaction.update(itemRef, {
      quantity: after,
      cost: unitCost,
      updatedAt: serverTimestamp(),
      lastOp: "restock",
      lastEventId: eventId
    });
    transaction.set(eventRefFor(db, schema.id, eventId), event);

    return { status: "restocked", itemId: targetItemId, quantity: after };
  });
}

export async function dispenseItem({
  category,
  itemId,
  quantityToDispense,
  isDispenseAll = false,
  expectedLastEventId = null
} = {}) {
  const schema = resolveSchema(category);
  const targetItemId = requireItemId(itemId);
  const eventId = generateSortableEventId();
  const { auth, db } = await getFirebaseClients();

  return runTransaction(db, async transaction => {
    const actor = await resolveActor(transaction, auth, db);
    const itemRef = doc(db, schema.id, targetItemId);
    const snapshot = await transaction.get(itemRef);
    if (!snapshot.exists()) throw fail("inventory/item-not-found");

    const existing = snapshot.data();
    if (
      (isDispenseAll || expectedLastEventId !== null)
      && existing.lastEventId !== expectedLastEventId
    ) {
      throw conflictError(snapshot, schema.id);
    }
    if (isDispenseAll && quantityToDispense !== existing.quantity) {
      throw conflictError(snapshot, schema.id);
    }

    assertQuantity(quantityToDispense, existing.unit, "inventory/invalid-quantity", false);
    if (quantityToDispense > existing.quantity) {
      throw fail("inventory/insufficient-stock");
    }

    const after = subQty(existing.quantity, quantityToDispense);
    if (after < 0) throw fail("inventory/insufficient-stock");

    const event = buildHistoryEvent({
      category: schema.id,
      itemId: targetItemId,
      itemLabel: formatItemLabel(schema.id, existing),
      unit: existing.unit,
      type: "dispense",
      actorUid: actor.uid,
      actorName: actor.displayName,
      occurredAt: serverTimestamp(),
      before: existing.quantity,
      quantityDispensed: quantityToDispense
    });

    transaction.update(itemRef, {
      quantity: after,
      updatedAt: serverTimestamp(),
      lastOp: "dispense",
      lastEventId: eventId
    });
    transaction.set(eventRefFor(db, schema.id, eventId), event);

    return { status: "dispensed", itemId: targetItemId, quantity: after };
  });
}

export async function editItem({
  category,
  itemId,
  updates,
  reason,
  expectedLastEventId
} = {}) {
  const schema = resolveSchema(category);
  const targetItemId = requireItemId(itemId);
  const cleanedReason = requireReason(reason);
  const expectedId = requireExpectedLastEventId(expectedLastEventId);

  const { quantity, cost, minimumQuantity, unit } = updates ?? {};
  if (typeof unit !== "string" || !schema.allowedUnits.includes(unit)) {
    throw fail("inventory/unit-not-allowed");
  }
  assertQuantity(quantity, unit, "inventory/invalid-quantity");
  assertQuantity(minimumQuantity, unit, "inventory/invalid-minimum-quantity");
  assertCost(cost);

  const eventId = generateSortableEventId();
  const { auth, db } = await getFirebaseClients();

  return runTransaction(db, async transaction => {
    const actor = await resolveActor(transaction, auth, db);
    const itemRef = doc(db, schema.id, targetItemId);
    const snapshot = await transaction.get(itemRef);
    if (!snapshot.exists()) throw fail("inventory/item-not-found");

    const existing = snapshot.data();
    if (existing.lastEventId !== expectedId) {
      throw conflictError(snapshot, schema.id);
    }

    const before = {
      quantity: existing.quantity,
      cost: existing.cost,
      minimumQuantity: existing.minimumQuantity,
      unit: existing.unit
    };
    const after = { quantity, cost, minimumQuantity, unit };

    if (
      before.quantity === after.quantity
      && before.cost === after.cost
      && before.minimumQuantity === after.minimumQuantity
      && before.unit === after.unit
    ) {
      throw fail("inventory/no-change");
    }

    const event = buildHistoryEvent({
      category: schema.id,
      itemId: targetItemId,
      itemLabel: formatItemLabel(schema.id, existing),
      unit: after.unit,
      type: "edit",
      actorUid: actor.uid,
      actorName: actor.displayName,
      occurredAt: serverTimestamp(),
      before,
      after,
      reason: cleanedReason
    });

    transaction.update(itemRef, {
      quantity: after.quantity,
      cost: after.cost,
      minimumQuantity: after.minimumQuantity,
      unit: after.unit,
      lastOp: "edit",
      lastEventId: eventId
    });
    transaction.set(eventRefFor(db, schema.id, eventId), event);

    return { status: "edited", itemId: targetItemId };
  });
}

export async function deleteItem({ category, itemId, reason, expectedLastEventId } = {}) {
  const schema = resolveSchema(category);
  const targetItemId = requireItemId(itemId);
  const cleanedReason = requireReason(reason);
  const expectedId = requireExpectedLastEventId(expectedLastEventId);
  const { auth, db } = await getFirebaseClients();

  return runTransaction(db, async transaction => {
    const actor = await resolveActor(transaction, auth, db);
    const itemRef = doc(db, schema.id, targetItemId);
    const snapshot = await transaction.get(itemRef);
    if (!snapshot.exists()) throw fail("inventory/item-not-found");

    const existing = snapshot.data();
    if (existing.lastEventId !== expectedId) {
      throw conflictError(snapshot, schema.id);
    }

    const eventId = buildDeleteEventId(existing.lastEventId);
    const itemLabel = formatItemLabel(schema.id, existing);
    const itemSnapshot = {
      category: schema.id,
      itemId: targetItemId,
      itemLabel,
      unit: existing.unit,
      quantity: existing.quantity,
      cost: existing.cost,
      reason: cleanedReason
    };

    const event = buildHistoryEvent({
      category: schema.id,
      itemId: targetItemId,
      itemLabel,
      unit: existing.unit,
      type: "delete",
      actorUid: actor.uid,
      actorName: actor.displayName,
      occurredAt: serverTimestamp(),
      deletedQuantity: existing.quantity,
      unitCost: existing.cost,
      reason: cleanedReason,
      itemSnapshot
    });

    transaction.delete(itemRef);
    transaction.set(eventRefFor(db, schema.id, eventId), event);

    return { status: "deleted", itemId: targetItemId };
  });
}

function normalizeReasonInput(value) {
  if (value == null) return "";
  if (typeof value !== "string") return null;
  return cleanDisplayText(value);
}

/**
 * Pure upfront validator for batch stocktake submissions.
 * Identifies changed rows, rejects forbidden keys/duplicates/>100 cap,
 * and throws InventoryModelError with `details.rowErrors` on any invalid row.
 */
export function validateStocktakeBatchInput(categoryOrInput = {}, maybeInput) {
  const input =
    typeof categoryOrInput === "string"
      ? { ...(maybeInput ?? {}), category: categoryOrInput }
      : categoryOrInput && typeof categoryOrInput === "object" && maybeInput !== undefined
        ? { ...(maybeInput ?? {}), category: categoryOrInput }
        : categoryOrInput ?? {};

  const schema = resolveSchema(input.category);
  const rawRows = input.rows !== undefined ? input.rows : input.items;
  if (!Array.isArray(rawRows)) {
    throw fail("inventory/stocktake-no-changes", { rowErrors: [] });
  }

  const globalReason = normalizeReasonInput(input.reason);
  const rowErrors = [];
  const seenItemIds = new Set();
  const changedRows = [];
  let hasForbiddenField = false;

  const pushRowError = (index, itemId, field, code, message) => {
    rowErrors.push({ index, itemId, field, code, message });
  };

  for (let index = 0; index < rawRows.length; index += 1) {
    const row = rawRows[index];
    if (!row || typeof row !== "object" || Array.isArray(row)) {
      pushRowError(index, null, "row", "inventory/stocktake-invalid", "Stocktake row must be an object.");
      continue;
    }

    const itemId = typeof row.itemId === "string" && row.itemId.trim() ? row.itemId : null;

    for (const forbiddenField of FORBIDDEN_STOCKTAKE_FIELDS) {
      if (Object.hasOwn(row, forbiddenField) && row[forbiddenField] !== undefined) {
        hasForbiddenField = true;
        pushRowError(
          index,
          itemId,
          forbiddenField,
          "inventory/field-not-editable",
          `Field "${forbiddenField}" cannot be modified in stocktake.`
        );
      }
    }

    if (!itemId) {
      pushRowError(index, null, "itemId", "inventory/item-id-required", "Item ID is required.");
    } else if (seenItemIds.has(itemId)) {
      pushRowError(
        index,
        itemId,
        "itemId",
        "inventory/duplicate-item",
        "Duplicate item in stocktake batch."
      );
    } else {
      seenItemIds.add(itemId);
    }

    const unitValid =
      typeof row.expectedUnit === "string" && schema.allowedUnits.includes(row.expectedUnit);
    if (!unitValid) {
      pushRowError(
        index,
        itemId,
        "expectedUnit",
        "inventory/unit-not-allowed",
        `Unit must be one of: ${schema.allowedUnits.join(", ")}.`
      );
    }

    const expectedQtyValid =
      isWithinInventoryBounds(row.expectedQuantity)
      && (!unitValid || isValidUnitStep(row.expectedQuantity, row.expectedUnit));
    if (!expectedQtyValid) {
      pushRowError(
        index,
        itemId,
        "expectedQuantity",
        "inventory/invalid-quantity",
        "Recorded quantity is invalid for this item's unit."
      );
    }

    const rawActual = row.actualQuantity !== undefined ? row.actualQuantity : row.quantity;
    const actualQtyValid =
      isWithinInventoryBounds(rawActual)
      && (!unitValid || isValidUnitStep(rawActual, row.expectedUnit));
    if (!actualQtyValid) {
      const stepMessage = unitValid && UNIT_LABELS[row.expectedUnit]?.isInteger
        ? "Actual quantity must be a whole number between 0 and 1,000,000,000."
        : "Actual quantity must be between 0 and 1,000,000,000 with at most 2 decimal places.";
      pushRowError(index, itemId, "quantity", "inventory/invalid-quantity", stepMessage);
    }

    const isUnchanged =
      unitValid
      && expectedQtyValid
      && actualQtyValid
      && toScaledUnits(rawActual) === toScaledUnits(row.expectedQuantity);

    if (isUnchanged) continue;

    const hasLastEventId =
      typeof row.expectedLastEventId === "string" && row.expectedLastEventId.trim().length > 0;
    if (!hasLastEventId) {
      pushRowError(
        index,
        itemId,
        "expectedLastEventId",
        "inventory/expected-last-event-id-required",
        "Expected last event ID is required."
      );
    }

    const rowReasonOverride = normalizeReasonInput(row.reason);
    let resolvedReason = null;
    if (rowReasonOverride === null) {
      pushRowError(
        index,
        itemId,
        "reason",
        "inventory/invalid-reason",
        `Reason must be 1 to ${MAX_REASON_LENGTH} characters.`
      );
    } else {
      const candidate = rowReasonOverride || (globalReason === null ? "" : globalReason);
      if (
        (!rowReasonOverride && globalReason === null)
        || !candidate
        || candidate.length > MAX_REASON_LENGTH
      ) {
        pushRowError(
          index,
          itemId,
          "reason",
          "inventory/invalid-reason",
          `Reason must be 1 to ${MAX_REASON_LENGTH} characters.`
        );
      } else {
        resolvedReason = candidate;
      }
    }

    changedRows.push({
      index,
      itemId,
      expectedLastEventId: hasLastEventId ? row.expectedLastEventId : null,
      expectedQuantity: expectedQtyValid ? row.expectedQuantity : null,
      expectedUnit: unitValid ? row.expectedUnit : null,
      actualQuantity: actualQtyValid ? rawActual : null,
      delta: expectedQtyValid && actualQtyValid ? subQty(rawActual, row.expectedQuantity) : null,
      reason: resolvedReason
    });
  }

  if (hasForbiddenField) {
    throw fail("inventory/field-not-editable", { rowErrors });
  }

  if (changedRows.length > MAX_STOCKTAKE_BATCH_SIZE) {
    throw fail("inventory/stocktake-batch-limit-exceeded", {
      limit: MAX_STOCKTAKE_BATCH_SIZE,
      count: changedRows.length,
      rowErrors
    });
  }

  if (rowErrors.length > 0) {
    const firstCode = rowErrors[0].code;
    const uniformCode = rowErrors.every(entry => entry.code === firstCode)
      ? firstCode
      : "inventory/stocktake-invalid";
    throw fail(uniformCode, { rowErrors });
  }

  if (changedRows.length === 0) {
    throw fail("inventory/stocktake-no-changes", { rowErrors: [] });
  }

  return {
    category: schema.id,
    rows: changedRows
  };
}

async function runWithConcurrencyPool(items, concurrency, worker) {
  const results = new Array(items.length);
  let nextIndex = 0;

  async function runWorker() {
    while (nextIndex < items.length) {
      const currentIndex = nextIndex;
      nextIndex += 1;
      results[currentIndex] = await worker(items[currentIndex], currentIndex);
    }
  }

  const workerCount = Math.min(concurrency, items.length);
  await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
  return results;
}

/**
 * Validates a stocktake batch upfront, then commits each changed item in an
 * independent transaction under a shared `stocktakeSessionId` with bounded concurrency.
 */
export async function submitStocktakeBatch({ category, rows, reason = "" } = {}) {
  const validated = validateStocktakeBatchInput({ category, rows, reason });
  const { auth, db } = await getFirebaseClients();
  const actor = await resolveStandaloneActor(auth, db);
  const stocktakeSessionId = `stk_${generateSortableEventId()}`;

  const outcomes = await runWithConcurrencyPool(
    validated.rows,
    STOCKTAKE_CONCURRENCY_LIMIT,
    async row => {
      const eventId = generateSortableEventId();

      try {
        const result = await runTransaction(db, async transaction => {
          const itemRef = doc(db, validated.category, row.itemId);
          const snapshot = await transaction.get(itemRef);
          if (!snapshot.exists()) throw fail("inventory/item-not-found");

          const existing = snapshot.data();
          if (
            existing.lastEventId !== row.expectedLastEventId
            || existing.quantity !== row.expectedQuantity
            || existing.unit !== row.expectedUnit
          ) {
            throw conflictError(snapshot, validated.category);
          }

          const delta = subQty(row.actualQuantity, existing.quantity);
          const event = buildHistoryEvent({
            category: validated.category,
            itemId: row.itemId,
            itemLabel: formatItemLabel(validated.category, existing),
            unit: existing.unit,
            type: "stocktake",
            actorUid: actor.uid,
            actorName: actor.displayName,
            occurredAt: serverTimestamp(),
            before: existing.quantity,
            after: row.actualQuantity,
            reason: row.reason,
            stocktakeSessionId
          });

          transaction.update(itemRef, {
            quantity: row.actualQuantity,
            updatedAt: serverTimestamp(),
            lastOp: "stocktake",
            lastEventId: eventId
          });
          transaction.set(eventRefFor(db, validated.category, eventId), event);

          return {
            itemId: row.itemId,
            before: existing.quantity,
            after: row.actualQuantity,
            delta,
            unit: existing.unit,
            eventId,
            lastEventId: eventId
          };
        });

        return { outcome: "succeeded", result };
      } catch (error) {
        if (error?.code === "inventory/concurrency-conflict") {
          return {
            outcome: "conflict",
            result: {
              itemId: row.itemId,
              code: error.code,
              message: error.message,
              liveItem: error.details?.liveItem ?? null
            }
          };
        }

        return {
          outcome: "error",
          result: {
            itemId: row.itemId,
            code: typeof error?.code === "string" ? error.code : "inventory/stocktake-row-failed",
            message: error?.message ?? "Stocktake update failed."
          }
        };
      }
    }
  );

  const succeeded = [];
  const conflicts = [];
  const errors = [];

  for (const entry of outcomes) {
    if (entry.outcome === "succeeded") {
      succeeded.push(entry.result);
    } else if (entry.outcome === "conflict") {
      conflicts.push(entry.result);
    } else {
      errors.push(entry.result);
    }
  }

  return {
    stocktakeSessionId,
    succeeded,
    conflicts,
    errors
  };
}
