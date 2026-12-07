import { InventoryModelError } from "./inventoryModel.js";

export const HISTORY_EVENT_TYPES = [
  "purchase",
  "restock",
  "dispense",
  "adjustment",
  "edit",
  "delete",
];

export const HISTORY_EVENT_ALLOWED_FIELDS = [
  "category",
  "itemId",
  "type",
  "actorUid",
  "actorName",
  "occurredAt",
  "before",
  "after",
  "quantityAdded",
  "quantityDispensed",
  "unitCost",
  "movementTotal",
  "delta",
  "reason",
  "field",
  "oldValue",
  "newValue",
  "itemSnapshot",
];

const MAX_NUMBER = 1_000_000_000;
const MAX_ITEM_ID_LENGTH = 1500;
const MAX_ACTOR_NAME_LENGTH = 120;
const MAX_REASON_LENGTH = 500;
const MAX_FIELD_LENGTH = 100;

function fail(code, details = null) {
  const error = new InventoryModelError(code);
  if (details) error.details = details;
  return error;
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

function requireEditValue(value, field) {
  if (typeof value === "number") {
    return requireNumber(value, field);
  }
  if (typeof value === "string") {
    return value;
  }
  throw fail("inventory/history-event-field-invalid", { field });
}

export function buildHistoryEvent(input) {
  if (!input || typeof input !== "object") {
    throw fail("inventory/history-event-field-required", { field: "event" });
  }

  const { type, category, itemId, actorUid, actorName, occurredAt } = input;

  if (!HISTORY_EVENT_TYPES.includes(type)) {
    throw fail("inventory/history-event-type-invalid", { type });
  }

  requireString(category, "category");
  requireString(itemId, "itemId", MAX_ITEM_ID_LENGTH);
  requireString(actorUid, "actorUid");
  requireString(actorName, "actorName", MAX_ACTOR_NAME_LENGTH);

  if (occurredAt === undefined || occurredAt === null) {
    throw fail("inventory/history-event-field-required", { field: "occurredAt" });
  }

  const event = { category, itemId, type, actorUid, actorName, occurredAt };

  switch (type) {
    case "restock": {
      const before = requireNumber(input.before, "before");
      const quantityAdded = requireNumber(input.quantityAdded, "quantityAdded", { allowZero: false });
      const unitCost = requireNumber(input.unitCost, "unitCost");
      const movementTotal = requireNumber(quantityAdded * unitCost, "movementTotal");
      const after = requireNumber(before + quantityAdded, "after");
      Object.assign(event, { before, quantityAdded, unitCost, movementTotal, after });
      break;
    }
    case "purchase": {
      const quantityAdded = requireNumber(input.quantityAdded, "quantityAdded");
      const unitCost = requireNumber(input.unitCost, "unitCost");
      const movementTotal = requireNumber(quantityAdded * unitCost, "movementTotal");
      const after = quantityAdded;
      Object.assign(event, { quantityAdded, unitCost, movementTotal, after });
      break;
    }
    case "dispense": {
      const before = requireNumber(input.before, "before");
      const quantityDispensed = requireNumber(input.quantityDispensed, "quantityDispensed", {
        allowZero: false,
      });
      const after = requireNumber(before - quantityDispensed, "after");
      Object.assign(event, { before, after, quantityDispensed });
      break;
    }
    case "adjustment": {
      const before = requireNumber(input.before, "before");
      const after = requireNumber(input.after, "after");
      const reason = requireString(input.reason, "reason", MAX_REASON_LENGTH);
      const delta = after - before;
      Object.assign(event, { before, after, delta, reason });
      break;
    }
    case "edit": {
      const field = requireString(input.field, "field", MAX_FIELD_LENGTH);
      const oldValue = requireEditValue(input.oldValue, "oldValue");
      const newValue = requireEditValue(input.newValue, "newValue");
      Object.assign(event, { field, oldValue, newValue });
      break;
    }
    case "delete": {
      const snapshot = input.itemSnapshot;
      if (typeof snapshot !== "object" || snapshot === null || Array.isArray(snapshot)) {
        throw fail("inventory/history-event-field-invalid", { field: "itemSnapshot" });
      }
      event.itemSnapshot = snapshot;
      break;
    }
  }

  return event;
}

export function buildDeleteEventId(itemId, seconds, nanos) {
  if (typeof itemId !== "string" || !itemId.trim()) {
    throw fail("inventory/history-delete-event-id-invalid", { field: "itemId" });
  }
  if (!Number.isInteger(seconds) || seconds < 0) {
    throw fail("inventory/history-delete-event-id-invalid", { field: "seconds" });
  }
  if (!Number.isInteger(nanos) || nanos < 0) {
    throw fail("inventory/history-delete-event-id-invalid", { field: "nanos" });
  }
  return `del_${seconds}_${nanos}_${itemId}`;
}
