import { InventoryModelError, inventoryCategoryConfig } from "./inventoryModel.js";
import {
  addQty,
  subQty,
  calcMovementTotal,
  cleanDisplayText,
  isValidUnitStep
} from "./inventoryValidation.js";

export const HISTORY_EVENT_TYPES = [
  "purchase",
  "restock",
  "dispense",
  "edit",
  "stocktake",
  "delete"
];

export const HISTORY_BASE_FIELDS = [
  "category",
  "itemId",
  "itemLabel",
  "unit",
  "type",
  "actorUid",
  "actorName",
  "occurredAt"
];

export const HISTORY_EVENT_ALLOWED_FIELDS = [
  ...HISTORY_BASE_FIELDS,
  "before",
  "after",
  "quantityAdded",
  "quantityDispensed",
  "unitCost",
  "movementTotal",
  "delta",
  "reason",
  "stocktakeSessionId",
  "deletedQuantity",
  "itemSnapshot"
];

const MAX_NUMBER = 1_000_000_000;
const MAX_ITEM_ID_LENGTH = 1500;
const MAX_ITEM_LABEL_LENGTH = 400;
const MAX_ACTOR_NAME_LENGTH = 120;
const MAX_REASON_LENGTH = 500;
const MAX_STOCKTAKE_SESSION_ID_LENGTH = 80;
const MAX_DOC_ID_BYTES = 1500;
const EDIT_MAP_FIELDS = ["quantity", "cost", "minimumQuantity", "unit"];
const RANDOM_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";
const SORTABLE_EVENT_ID_PATTERN = /^[0-9]{8}T[0-9]{6}Z_[a-z0-9]{8}$/;

function fail(code, details = null) {
  const error = new InventoryModelError(code);
  if (details) error.details = details;
  return error;
}

function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireString(value, field, maxLength) {
  if (typeof value !== "string" || !value.trim()) {
    throw fail("inventory/history-event-field-required", { field });
  }
  if (maxLength !== undefined && value.length > maxLength) {
    throw fail("inventory/history-event-field-too-long", { field, maxLength });
  }
  return value;
}

function requireCategory(value) {
  if (typeof value !== "string" || !inventoryCategoryConfig[value]) {
    throw fail("inventory/history-event-field-invalid", { field: "category" });
  }
  return value;
}

function requireUnit(value, category, field = "unit") {
  const schema = inventoryCategoryConfig[category];
  if (typeof value !== "string" || !value.trim() || !schema.allowedUnits.includes(value)) {
    throw fail("inventory/history-event-field-invalid", { field });
  }
  return value;
}

function requireReason(value, field = "reason") {
  const reason = cleanDisplayText(value);
  if (!reason || reason.length > MAX_REASON_LENGTH) {
    throw fail("inventory/history-event-field-invalid", { field });
  }
  return reason;
}

function requireNumber(value, field, { allowZero = true } = {}) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw fail("inventory/history-event-number-invalid", { field });
  }
  if (value < 0 || value > MAX_NUMBER) {
    throw fail("inventory/history-event-number-out-of-range", { field });
  }
  if (!allowZero && value === 0) {
    throw fail("inventory/history-event-number-out-of-range", { field });
  }
  return value;
}

function requireMoney(value, field) {
  const amount = requireNumber(value, field);
  if (!isValidUnitStep(amount, "cost")) {
    throw fail("inventory/history-event-number-invalid", { field });
  }
  return amount;
}

function requireMovementTotal(quantityAdded, unitCost) {
  const movementTotal = calcMovementTotal(quantityAdded, unitCost);
  if (!Number.isFinite(movementTotal) || movementTotal > MAX_NUMBER) {
    throw fail("inventory/history-event-number-out-of-range", { field: "movementTotal" });
  }
  return movementTotal;
}

function buildEditMap(value, category, field) {
  if (!isPlainObject(value)) {
    throw fail("inventory/history-event-field-invalid", { field });
  }
  return {
    quantity: requireNumber(value.quantity, `${field}.quantity`),
    cost: requireMoney(value.cost, `${field}.cost`),
    minimumQuantity: requireNumber(value.minimumQuantity, `${field}.minimumQuantity`),
    unit: requireUnit(value.unit, category, `${field}.unit`)
  };
}

function editMapsEqual(before, after) {
  return EDIT_MAP_FIELDS.every(key => before[key] === after[key]);
}

function numbersClose(a, b) {
  return Math.abs(a - b) < 1e-6;
}

function randomSuffix(length = 8) {
  const cryptoObj = globalThis.crypto;
  if (!cryptoObj?.getRandomValues) {
    throw fail("inventory/history-event-id-invalid", { field: "crypto" });
  }
  const limit = 256 - (256 % RANDOM_ALPHABET.length);
  let value = "";
  while (value.length < length) {
    const bytes = new Uint8Array(length - value.length);
    cryptoObj.getRandomValues(bytes);
    for (const byte of bytes) {
      if (byte >= limit) continue;
      value += RANDOM_ALPHABET[byte % RANDOM_ALPHABET.length];
      if (value.length === length) break;
    }
  }
  return value;
}

export function generateSortableEventId(now = new Date()) {
  const date = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(date.getTime())) {
    throw fail("inventory/history-event-id-invalid", { field: "now" });
  }
  const iso = date.toISOString();
  const stamp = `${iso.slice(0, 4)}${iso.slice(5, 7)}${iso.slice(8, 10)}T`
    + `${iso.slice(11, 13)}${iso.slice(14, 16)}${iso.slice(17, 19)}Z`;
  const eventId = `${stamp}_${randomSuffix(8)}`;
  if (!SORTABLE_EVENT_ID_PATTERN.test(eventId)) {
    throw fail("inventory/history-event-id-invalid", { field: "eventId" });
  }
  return eventId;
}

export function buildDeleteEventId(lastEventId) {
  if (typeof lastEventId !== "string" || !lastEventId.trim()) {
    throw fail("inventory/history-delete-event-id-invalid", { field: "lastEventId" });
  }
  if (lastEventId.includes("/")) {
    throw fail("inventory/history-delete-event-id-invalid", { field: "lastEventId" });
  }
  const deleteEventId = `del_${lastEventId}`;
  if (new TextEncoder().encode(deleteEventId).length > MAX_DOC_ID_BYTES) {
    throw fail("inventory/history-delete-event-id-invalid", { field: "lastEventId" });
  }
  return deleteEventId;
}

export function buildHistoryEvent(input) {
  if (!isPlainObject(input)) {
    throw fail("inventory/history-event-field-required", { field: "event" });
  }

  const { type, occurredAt } = input;
  if (!HISTORY_EVENT_TYPES.includes(type)) {
    throw fail("inventory/history-event-type-invalid", { type });
  }

  const category = requireCategory(input.category);
  const itemId = requireString(input.itemId, "itemId", MAX_ITEM_ID_LENGTH);
  const itemLabel = requireString(input.itemLabel, "itemLabel", MAX_ITEM_LABEL_LENGTH);
  const unit = requireUnit(input.unit, category);
  const actorUid = requireString(input.actorUid, "actorUid");
  const actorName = requireString(input.actorName, "actorName", MAX_ACTOR_NAME_LENGTH);

  if (occurredAt === undefined || occurredAt === null) {
    throw fail("inventory/history-event-field-required", { field: "occurredAt" });
  }

  const event = {
    category,
    itemId,
    itemLabel,
    unit,
    type,
    actorUid,
    actorName,
    occurredAt
  };

  switch (type) {
    case "purchase": {
      const quantityAdded = requireNumber(input.quantityAdded, "quantityAdded", {
        allowZero: false
      });
      const unitCost = requireMoney(input.unitCost, "unitCost");
      const movementTotal = requireMovementTotal(quantityAdded, unitCost);
      Object.assign(event, { quantityAdded, unitCost, movementTotal, after: quantityAdded });
      break;
    }
    case "restock": {
      const before = requireNumber(input.before, "before");
      const quantityAdded = requireNumber(input.quantityAdded, "quantityAdded", {
        allowZero: false
      });
      const unitCost = requireMoney(input.unitCost, "unitCost");
      const after = addQty(before, quantityAdded);
      requireNumber(after, "after");
      const movementTotal = requireMovementTotal(quantityAdded, unitCost);
      Object.assign(event, { before, quantityAdded, after, unitCost, movementTotal });
      break;
    }
    case "dispense": {
      const before = requireNumber(input.before, "before");
      const quantityDispensed = requireNumber(input.quantityDispensed, "quantityDispensed", {
        allowZero: false
      });
      const after = subQty(before, quantityDispensed);
      if (after < 0) {
        throw fail("inventory/history-event-number-out-of-range", { field: "after" });
      }
      Object.assign(event, { before, quantityDispensed, after });
      break;
    }
    case "edit": {
      const before = buildEditMap(input.before, category, "before");
      const after = buildEditMap(input.after, category, "after");
      if (editMapsEqual(before, after)) {
        throw fail("inventory/history-event-field-invalid", { field: "after" });
      }
      const reason = requireReason(input.reason);
      Object.assign(event, { before, after, reason });
      break;
    }
    case "stocktake": {
      const before = requireNumber(input.before, "before");
      const after = requireNumber(input.after, "after");
      if (before === after) {
        throw fail("inventory/history-event-field-invalid", { field: "after" });
      }
      const delta = subQty(after, before);
      const reason = requireReason(input.reason);
      const stocktakeSessionId = requireString(
        input.stocktakeSessionId,
        "stocktakeSessionId",
        MAX_STOCKTAKE_SESSION_ID_LENGTH
      );
      Object.assign(event, { before, after, delta, reason, stocktakeSessionId });
      break;
    }
    case "delete": {
      const snapshotInput = input.itemSnapshot;
      if (!isPlainObject(snapshotInput)) {
        throw fail("inventory/history-event-field-invalid", { field: "itemSnapshot" });
      }

      const snapshotCategory = requireCategory(snapshotInput.category);
      const snapshotItemId = requireString(
        snapshotInput.itemId,
        "itemSnapshot.itemId",
        MAX_ITEM_ID_LENGTH
      );
      const snapshotItemLabel = requireString(
        snapshotInput.itemLabel,
        "itemSnapshot.itemLabel",
        MAX_ITEM_LABEL_LENGTH
      );
      const snapshotUnit = requireUnit(snapshotInput.unit, category, "itemSnapshot.unit");
      if (snapshotCategory !== category || snapshotItemId !== itemId || snapshotUnit !== unit) {
        throw fail("inventory/history-event-field-invalid", { field: "itemSnapshot" });
      }

      const quantity = requireNumber(snapshotInput.quantity, "itemSnapshot.quantity");
      const cost = requireMoney(snapshotInput.cost, "itemSnapshot.cost");
      const reason = requireReason(input.reason);

      const deletedQuantity = input.deletedQuantity === undefined
        ? quantity
        : requireNumber(input.deletedQuantity, "deletedQuantity");
      if (!numbersClose(deletedQuantity, quantity)) {
        throw fail("inventory/history-event-field-invalid", { field: "deletedQuantity" });
      }

      const unitCost = input.unitCost === undefined
        ? cost
        : requireMoney(input.unitCost, "unitCost");
      if (!numbersClose(unitCost, cost)) {
        throw fail("inventory/history-event-field-invalid", { field: "unitCost" });
      }

      const itemSnapshot = {
        category: snapshotCategory,
        itemId: snapshotItemId,
        itemLabel: snapshotItemLabel,
        unit: snapshotUnit,
        quantity,
        cost,
        reason
      };

      Object.assign(event, { deletedQuantity, unitCost, reason, itemSnapshot });
      break;
    }
  }

  return event;
}
