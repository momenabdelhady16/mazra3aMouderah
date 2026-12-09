import {
  InventoryModelError,
  MAX_INVENTORY_NUMBER,
  UNIT_LABELS,
  inventoryCategoryConfig
} from "./inventoryModel.js";

export { MAX_INVENTORY_NUMBER };

export const MAX_IDENTITY_FIELD_LENGTH = 120;
export const MAX_REASON_LENGTH = 500;
export const MAX_GROUP_KEY_LENGTH = 120;
export const MAX_SORT_KEY_LENGTH = 250;
export const MAX_SEARCH_TEXT_LENGTH = 400;
export const MAX_DOC_ID_BYTES = 1500;

const EASTERN_ARABIC_DIGITS = /[\u0660-\u0669]/g;
const PERSIAN_DIGITS = /[\u06F0-\u06F9]/g;
const ARABIC_DIACRITICS = /[\u064B-\u065F\u0670\u0640]/g;
const ALEF_VARIANTS = /[\u0623\u0625\u0622\u0671]/g;

export function cleanDisplayText(raw) {
  return (raw == null ? "" : String(raw))
    .normalize("NFC")
    .trim()
    .replace(/\s+/g, " ");
}

export function normalizeText(raw) {
  let text = (raw == null ? "" : String(raw)).normalize("NFC");
  text = text.replace(EASTERN_ARABIC_DIGITS, digit => String(digit.charCodeAt(0) - 0x0660));
  text = text.replace(PERSIAN_DIGITS, digit => String(digit.charCodeAt(0) - 0x06F0));
  text = text.replace(/\u066B/g, ".");
  text = text.replace(ARABIC_DIACRITICS, "");
  text = text.replace(ALEF_VARIANTS, "\u0627");
  text = text.replace(/\u0629/g, "\u0647");
  text = text.replace(/\u0649/g, "\u064A");
  text = text.replace(/\s*%/g, "%");
  return text.toLowerCase().trim().replace(/\s+/g, " ");
}

export function escapeLikePattern(raw) {
  return (raw == null ? "" : String(raw))
    .replace(/\\/g, "\\\\")
    .replace(/%/g, "\\%")
    .replace(/_/g, "\\_");
}

export function toSafeDocId(orderedIdentityValues) {
  const values = Array.isArray(orderedIdentityValues) ? orderedIdentityValues : [];
  if (values.length === 0) {
    throw new InventoryModelError("inventory/item-key-fields-required");
  }

  const encodedParts = values.map(part => {
    const norm = normalizeText(part);
    if (!norm) throw new InventoryModelError("inventory/item-key-fields-required");
    return norm.replace(/%/g, "%25").replace(/\//g, "%2F").replace(/:/g, "%3A");
  });

  let docId = encodedParts.join("::");
  if (docId === ".") {
    docId = "%2E";
  } else if (docId === "..") {
    docId = "%2E%2E";
  } else if (/^__.*__$/.test(docId)) {
    docId = `%5F${docId.slice(1)}`;
  }

  if (new TextEncoder().encode(docId).length > MAX_DOC_ID_BYTES) {
    throw new InventoryModelError("inventory/item-key-invalid");
  }

  return docId;
}

export function toScaledUnits(value) {
  return Math.round(Number(value) * 100);
}

export function addQty(a, b) {
  return (toScaledUnits(a) + toScaledUnits(b)) / 100;
}

export function subQty(a, b) {
  return (toScaledUnits(a) - toScaledUnits(b)) / 100;
}

export function calcMovementTotal(quantity, unitCost) {
  return Math.round((toScaledUnits(quantity) * toScaledUnits(unitCost)) / 100) / 100;
}

export function assertMovementTotal(quantity, unitCost) {
  const movementTotal = calcMovementTotal(quantity, unitCost);
  if (!Number.isFinite(movementTotal) || movementTotal > MAX_INVENTORY_NUMBER) {
    throw new InventoryModelError("inventory/movement-total-out-of-range");
  }
  return movementTotal;
}

export function isIntegerUnit(unit) {
  return UNIT_LABELS[unit]?.isInteger === true;
}

export function isValidUnitStep(value, unit) {
  if (typeof value !== "number" || !Number.isFinite(value)) return false;
  if (isIntegerUnit(unit)) return Number.isInteger(value);
  return Math.abs(value * 100 - Math.round(value * 100)) <= 1e-6;
}

export function assertUnitStep(value, unit, code = "inventory/invalid-quantity") {
  if (!isValidUnitStep(value, unit)) throw new InventoryModelError(code);
  return value;
}

export function isWithinInventoryBounds(value, minimum = 0) {
  return typeof value === "number"
    && Number.isFinite(value)
    && value >= minimum
    && value <= MAX_INVENTORY_NUMBER;
}

export function assertInventoryBound(value, code = "inventory/invalid-quantity", minimum = 0) {
  if (!isWithinInventoryBounds(value, minimum)) throw new InventoryModelError(code);
  return value;
}

function resolveSchema(category) {
  const categoryId = typeof category === "string" ? category : category?.id;
  const schema = inventoryCategoryConfig[categoryId];
  if (!schema) throw new InventoryModelError("inventory/type-not-found");
  return schema;
}

function cleanIdentity(schema, identityInput = {}) {
  const identity = {};
  for (const field of schema.identityFields) {
    const value = cleanDisplayText(identityInput?.[field]);
    if (!value || value.length > MAX_IDENTITY_FIELD_LENGTH) {
      throw new InventoryModelError("inventory/item-key-fields-required");
    }
    identity[field] = value;
  }
  return identity;
}

function resolveUnit(schema, unit) {
  if (typeof unit !== "string" || !unit) {
    if (schema.allowedUnits.length !== 1) {
      throw new InventoryModelError("inventory/unit-required");
    }
    return schema.allowedUnits[0];
  }
  if (!schema.allowedUnits.includes(unit)) {
    throw new InventoryModelError("inventory/unit-not-allowed");
  }
  return unit;
}

function assertQuantity(value, unit, code, requirePositive) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new InventoryModelError(code);
  }
  if (requirePositive ? value <= 0 : value < 0) {
    throw new InventoryModelError(code);
  }
  if (value > MAX_INVENTORY_NUMBER) {
    throw new InventoryModelError(code);
  }
  if (!isValidUnitStep(value, unit)) {
    throw new InventoryModelError(code);
  }
  return value;
}

function assertCost(value) {
  if (!isWithinInventoryBounds(value)) {
    throw new InventoryModelError("inventory/invalid-cost");
  }
  if (!isValidUnitStep(value, "cost")) {
    throw new InventoryModelError("inventory/invalid-cost");
  }
  return value;
}

export function buildGroupKey(category, identity = {}) {
  const schema = resolveSchema(category);
  const groupKey = normalizeText(identity[schema.groupField]);
  if (!groupKey) throw new InventoryModelError("inventory/item-key-fields-required");
  if (groupKey.length > MAX_GROUP_KEY_LENGTH) {
    throw new InventoryModelError("inventory/item-key-invalid");
  }
  return groupKey;
}

export function buildSortKey(category, identity = {}) {
  const schema = resolveSchema(category);

  if (schema.id === "medicines") {
    const tradeName = normalizeText(identity.tradeName);
    const concentration = normalizeText(identity.concentration);
    if (!tradeName || !concentration) {
      throw new InventoryModelError("inventory/item-key-fields-required");
    }
    const sortKey = `${tradeName} :: ${concentration}`;
    if (sortKey.length > MAX_SORT_KEY_LENGTH) {
      throw new InventoryModelError("inventory/item-key-invalid");
    }
    return sortKey;
  }

  const sortKey = normalizeText(identity[schema.tileTitleField]);
  if (!sortKey) throw new InventoryModelError("inventory/item-key-fields-required");
  if (sortKey.length > MAX_IDENTITY_FIELD_LENGTH) {
    throw new InventoryModelError("inventory/item-key-invalid");
  }
  return sortKey;
}

export function buildSearchText(category, identity = {}) {
  const schema = resolveSchema(category);
  const tokens = schema.identityFields.map(field => normalizeText(identity[field]));
  if (tokens.some(token => !token)) {
    throw new InventoryModelError("inventory/item-key-fields-required");
  }
  const searchText = tokens.join(" ");
  if (searchText.length > MAX_SEARCH_TEXT_LENGTH) {
    throw new InventoryModelError("inventory/item-key-invalid");
  }
  return searchText;
}

const EDITABLE_ITEM_FIELDS = ["cost", "quantity", "minimumQuantity", "unit"];

export function validateNewItemInput(category, input = {}) {
  const schema = resolveSchema(category);
  const identity = cleanIdentity(schema, input?.identity);
  const unit = resolveUnit(schema, input?.unit);
  const quantity = assertQuantity(input?.quantity, unit, "inventory/invalid-quantity", true);
  const cost = assertCost(input?.cost);
  const minimumQuantity = assertQuantity(
    input?.minimumQuantity,
    unit,
    "inventory/invalid-minimum-quantity",
    false
  );
  assertMovementTotal(quantity, cost);

  return { category: schema.id, identity, unit, quantity, cost, minimumQuantity };
}

export function validateEditItemInput(category, input = {}) {
  const schema = resolveSchema(category);
  const field = input?.field;
  if (!EDITABLE_ITEM_FIELDS.includes(field)) {
    throw new InventoryModelError("inventory/field-not-editable");
  }

  const value = input?.value;

  if (field === "unit") {
    if (typeof value !== "string" || !schema.allowedUnits.includes(value)) {
      throw new InventoryModelError("inventory/unit-not-allowed");
    }
    return { category: schema.id, field, value };
  }

  if (field === "cost") {
    return { category: schema.id, field, value: assertCost(value) };
  }

  const unit = input?.unit ?? (schema.allowedUnits.length === 1 ? schema.allowedUnits[0] : null);
  if (!unit || !schema.allowedUnits.includes(unit)) {
    throw new InventoryModelError("inventory/unit-not-allowed");
  }

  const code = field === "quantity"
    ? "inventory/invalid-quantity"
    : "inventory/invalid-minimum-quantity";

  return {
    category: schema.id,
    field,
    value: assertQuantity(value, unit, code, false)
  };
}
