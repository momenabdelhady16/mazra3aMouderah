import { doc, runTransaction, serverTimestamp } from "firebase/firestore";
import { auth, db } from "./firebaseConfig.js";
import {
  InventoryModelError,
  MAX_INVENTORY_NUMBER,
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
  toSafeDocId,
  validateNewItemInput
} from "../models/inventoryValidation.js";
import {
  buildDeleteEventId,
  buildHistoryEvent,
  generateSortableEventId
} from "../models/inventoryHistoryModel.js";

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

async function resolveActor(transaction) {
  const uid = auth.currentUser?.uid;
  if (typeof uid !== "string" || !uid.trim()) {
    throw fail("inventory/auth-required");
  }

  const userRef = doc(db, "users", uid);
  const snapshot = await transaction.get(userRef);
  if (!snapshot.exists()) throw fail("inventory/user-not-found");

  const data = snapshot.data();
  if (data?.disabled !== false) throw fail("inventory/user-disabled");

  const displayName = data?.displayName;
  if (typeof displayName !== "string" || !displayName.trim()) {
    throw fail("inventory/user-profile-invalid");
  }

  return { uid, displayName };
}

function eventRefFor(category, eventId) {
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

  return runTransaction(db, async transaction => {
    const actor = await resolveActor(transaction);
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
    transaction.set(eventRefFor(schema.id, eventId), event);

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

  return runTransaction(db, async transaction => {
    const actor = await resolveActor(transaction);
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
    transaction.set(eventRefFor(schema.id, eventId), event);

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

  return runTransaction(db, async transaction => {
    const actor = await resolveActor(transaction);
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
    transaction.set(eventRefFor(schema.id, eventId), event);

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

  return runTransaction(db, async transaction => {
    const actor = await resolveActor(transaction);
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
    transaction.set(eventRefFor(schema.id, eventId), event);

    return { status: "edited", itemId: targetItemId };
  });
}

export async function deleteItem({ category, itemId, reason, expectedLastEventId } = {}) {
  const schema = resolveSchema(category);
  const targetItemId = requireItemId(itemId);
  const cleanedReason = requireReason(reason);
  const expectedId = requireExpectedLastEventId(expectedLastEventId);

  return runTransaction(db, async transaction => {
    const actor = await resolveActor(transaction);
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
    transaction.set(eventRefFor(schema.id, eventId), event);

    return { status: "deleted", itemId: targetItemId };
  });
}
