import test from "node:test";
import assert from "node:assert/strict";

import { InventoryModelError } from "../../src/models/inventoryModel.js";
import {
  MAX_INVENTORY_NUMBER,
  MAX_IDENTITY_FIELD_LENGTH,
  MAX_GROUP_KEY_LENGTH,
  MAX_SORT_KEY_LENGTH,
  MAX_SEARCH_TEXT_LENGTH,
  MAX_DOC_ID_BYTES,
  cleanDisplayText,
  normalizeText,
  escapeLikePattern,
  toSafeDocId,
  toScaledUnits,
  addQty,
  subQty,
  calcMovementTotal,
  assertMovementTotal,
  isIntegerUnit,
  isValidUnitStep,
  assertUnitStep,
  isWithinInventoryBounds,
  assertInventoryBound,
  buildGroupKey,
  buildSortKey,
  buildSearchText,
  validateNewItemInput,
  validateEditItemInput
} from "../../src/models/inventoryValidation.js";

const throwsCode = (fn, code) => {
  assert.throws(
    fn,
    (error) => {
      assert.equal(error instanceof InventoryModelError, true);
      assert.equal(error.code, code);
      return true;
    }
  );
};

test("re-exports MAX_INVENTORY_NUMBER and declares documented length bounds", () => {
  assert.equal(MAX_INVENTORY_NUMBER, 1_000_000_000);
  assert.equal(MAX_IDENTITY_FIELD_LENGTH, 120);
  assert.equal(MAX_GROUP_KEY_LENGTH, 120);
  assert.equal(MAX_SORT_KEY_LENGTH, 250);
  assert.equal(MAX_SEARCH_TEXT_LENGTH, 400);
  assert.equal(MAX_DOC_ID_BYTES, 1500);
});

test("cleanDisplayText normalizes NFC, trims and collapses whitespace", () => {
  assert.equal(cleanDisplayText(null), "");
  assert.equal(cleanDisplayText(undefined), "");
  assert.equal(cleanDisplayText(123), "123");
  assert.equal(cleanDisplayText("  Hello   World  "), "Hello World");
  assert.equal(cleanDisplayText("a\t\n  b"), "a b");
  assert.equal(cleanDisplayText("Cafe\u0301"), "Caf\u00e9");
});

test("cleanDisplayText preserves casing and agricultural/chemical symbols", () => {
  assert.equal(cleanDisplayText("NPK 20/20/20"), "NPK 20/20/20");
  assert.equal(cleanDisplayText("50% WP"), "50% WP");
  assert.equal(cleanDisplayText("pH"), "pH");
  assert.equal(cleanDisplayText("2,4-D"), "2,4-D");
});

test("cleanDisplayText preserves Arabic diacritics, alef variants and native digits", () => {
  const arabic = "\u0645\u064f\u062d\u064e\u0645\u064e\u0651\u062f";
  assert.equal(cleanDisplayText(arabic), arabic);
  assert.equal(cleanDisplayText("\u0623\u062d\u0645\u062f \u0661\u0662\u0663"), "\u0623\u062d\u0645\u062f \u0661\u0662\u0663");
});

test("normalizeText lowercases, trims and collapses whitespace", () => {
  assert.equal(normalizeText(null), "");
  assert.equal(normalizeText("  NPK  20/20/20  "), "npk 20/20/20");
  assert.equal(normalizeText("NPK 20/20/20"), "npk 20/20/20");
  assert.equal(normalizeText("50% WP"), "50% wp");
  assert.equal(normalizeText("50 % WP"), "50% wp");
});

test("normalizeText maps Eastern Arabic and Persian digits to ASCII", () => {
  assert.equal(normalizeText("\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669\u0660"), "1234567890");
  assert.equal(normalizeText("\u06f1\u06f2\u06f3\u06f4\u06f5\u06f6\u06f7\u06f8\u06f9\u06f0"), "1234567890");
});

test("normalizeText maps Arabic decimal separator to dot", () => {
  assert.equal(normalizeText("\u0661\u066B\u0665"), "1.5");
});

test("normalizeText strips diacritics and tatweel", () => {
  assert.equal(normalizeText("\u0645\u064f\u062d\u064e\u0645\u064e\u0651\u062f"), "\u0645\u062d\u0645\u062f");
  assert.equal(normalizeText("\u0645\u0640\u062d\u0640\u0645\u0640\u062f"), "\u0645\u062d\u0645\u062f");
});

test("normalizeText folds alef variants, ta marbuta and alef maqsura", () => {
  assert.equal(normalizeText("\u0623\u0625\u0622\u0671"), "\u0627\u0627\u0627\u0627");
  assert.equal(normalizeText("\u0645\u062f\u0631\u0633\u0629"), "\u0645\u062f\u0631\u0633\u0647");
  assert.equal(normalizeText("\u0641\u062a\u0649"), "\u0641\u062a\u064a");
});

test("normalizeText applies NFC so composed and decomposed forms match", () => {
  assert.equal(normalizeText("Cafe\u0301"), "caf\u00e9");
  assert.equal(normalizeText("Cafe\u0301"), normalizeText("Caf\u00e9"));
});

test("escapeLikePattern escapes backslash, percent and underscore", () => {
  assert.equal(escapeLikePattern(null), "");
  assert.equal(escapeLikePattern("100%"), "100\\%");
  assert.equal(escapeLikePattern("a_b"), "a\\_b");
  assert.equal(escapeLikePattern("a\\b"), "a\\\\b");
  assert.equal(escapeLikePattern("a\\%_b"), "a\\\\\\%\\_b");
});

test("toSafeDocId is collision-free for slash versus dash", () => {
  assert.notEqual(toSafeDocId(["20/20/20"]), toSafeDocId(["20-20-20"]));
  assert.equal(toSafeDocId(["20/20/20"]), "20%2F20%2F20");
  assert.equal(toSafeDocId(["20-20-20"]), "20-20-20");
});

test("toSafeDocId prevents delimiter injection across fields", () => {
  const left = toSafeDocId(["a::b", "c"]);
  const right = toSafeDocId(["a", "b::c"]);
  assert.equal(left, "a%3A%3Ab::c");
  assert.equal(right, "a::b%3A%3Ac");
  assert.notEqual(left, right);
});

test("toSafeDocId percent-encodes percent to avoid encoded-slash collisions", () => {
  assert.equal(toSafeDocId(["100%"]), "100%25");
  assert.equal(toSafeDocId(["20%2F20"]), "20%252f20");
  assert.notEqual(toSafeDocId(["20/20"]), toSafeDocId(["20%2F20"]));
});

test("toSafeDocId escapes Firestore-reserved ids", () => {
  assert.equal(toSafeDocId(["."]), "%2E");
  assert.equal(toSafeDocId([".."]), "%2E%2E");
  assert.equal(toSafeDocId(["__secret__"]), "%5F_secret__");
  assert.match(toSafeDocId(["__secret__"]), /^%5F_/);
});

test("toSafeDocId lowercases and applies Unicode folding", () => {
  assert.equal(toSafeDocId(["ABC"]), "abc");
  assert.equal(toSafeDocId(["\u0661\u0662\u0663"]), "123");
  assert.equal(toSafeDocId(["\u0623\u062d\u0645\u062f"]), toSafeDocId(["\u0627\u062d\u0645\u062f"]));
});

test("toSafeDocId rejects empty inputs", () => {
  throwsCode(() => toSafeDocId([]), "inventory/item-key-fields-required");
  throwsCode(() => toSafeDocId(["   "]), "inventory/item-key-fields-required");
  throwsCode(() => toSafeDocId(["a", null]), "inventory/item-key-fields-required");
  throwsCode(() => toSafeDocId("not-an-array"), "inventory/item-key-fields-required");
});

test("toSafeDocId enforces the 1,500-byte UTF-8 cap", () => {
  const asciiAtLimit = "a".repeat(MAX_DOC_ID_BYTES);
  assert.equal(toSafeDocId([asciiAtLimit]).length, MAX_DOC_ID_BYTES);
  throwsCode(() => toSafeDocId(["a".repeat(MAX_DOC_ID_BYTES + 1)]), "inventory/item-key-invalid");

  const twoByteAtLimit = "\u00e9".repeat(750);
  assert.equal(new TextEncoder().encode(toSafeDocId([twoByteAtLimit])).length, 1500);
  throwsCode(() => toSafeDocId(["\u00e9".repeat(751)]), "inventory/item-key-invalid");
});

test("fixed-point scaled conversions are exact integer hundredths", () => {
  assert.equal(toScaledUnits(0.1), 10);
  assert.equal(toScaledUnits(0.2), 20);
  assert.equal(toScaledUnits(10.25), 1025);
  assert.equal(toScaledUnits(1_000_000_000), 100_000_000_000);
});

test("addQty and subQty eliminate floating-point residuals", () => {
  assert.equal(addQty(0.1, 0.2), 0.3);
  assert.equal(addQty(5, 1.25), 6.25);
  assert.equal(subQty(0.3, 0.3), 0);
  assert.equal(subQty(5, 1.25), 3.75);
  assert.equal(subQty(1, 0.1), 0.9);
});

test("calcMovementTotal rounds to exact 0.01 and matches the spec example", () => {
  assert.equal(calcMovementTotal(1.25, 10.25), 12.81);
  assert.equal(calcMovementTotal(0.1, 0.1), 0.01);
  assert.equal(calcMovementTotal(1.11, 1.11), 1.23);
  assert.equal(Math.abs(calcMovementTotal(1.25, 10.25) - 1.25 * 10.25) <= 0.005, true);
});

test("assertMovementTotal rejects overflow beyond 1e9", () => {
  assert.equal(assertMovementTotal(1.25, 10.25), 12.81);
  throwsCode(() => assertMovementTotal(1_000_000_000, 2), "inventory/movement-total-out-of-range");
});

test("unit step helpers distinguish integer and decimal units", () => {
  for (const unit of ["seedling", "pack", "eq", "piece"]) {
    assert.equal(isIntegerUnit(unit), true, `${unit} should be integer`);
  }
  for (const unit of ["kg", "g", "l"]) {
    assert.equal(isIntegerUnit(unit), false, `${unit} should be decimal`);
  }
  assert.equal(isIntegerUnit("cost"), false);
  assert.equal(isIntegerUnit("unknown"), false);
});

test("isValidUnitStep enforces exact integer/decimal steps", () => {
  assert.equal(isValidUnitStep(5, "pack"), true);
  assert.equal(isValidUnitStep(5.5, "pack"), false);
  assert.equal(isValidUnitStep(0, "seedling"), true);

  assert.equal(isValidUnitStep(1.25, "kg"), true);
  assert.equal(isValidUnitStep(0.01, "kg"), true);
  assert.equal(isValidUnitStep(1.234, "kg"), false);

  assert.equal(isValidUnitStep(1.25, "cost"), true);
  assert.equal(isValidUnitStep(1.234, "cost"), false);

  assert.equal(isValidUnitStep("1", "kg"), false);
  assert.equal(isValidUnitStep(Number.NaN, "kg"), false);
  assert.equal(isValidUnitStep(Number.POSITIVE_INFINITY, "kg"), false);
});

test("assertUnitStep returns the value or throws with the provided code", () => {
  assert.equal(assertUnitStep(1.25, "kg"), 1.25);
  throwsCode(() => assertUnitStep(1.234, "kg"), "inventory/invalid-quantity");
  throwsCode(() => assertUnitStep(5.5, "pack", "custom/code"), "custom/code");
});

test("isWithinInventoryBounds checks the 0..1e9 closed interval", () => {
  assert.equal(isWithinInventoryBounds(0), true);
  assert.equal(isWithinInventoryBounds(1_000_000_000), true);
  assert.equal(isWithinInventoryBounds(1_000_000_001), false);
  assert.equal(isWithinInventoryBounds(-1), false);
  assert.equal(isWithinInventoryBounds("5"), false);
  assert.equal(isWithinInventoryBounds(Number.NaN), false);
  assert.equal(isWithinInventoryBounds(Number.POSITIVE_INFINITY), false);
  assert.equal(isWithinInventoryBounds(0, 1), false);
  assert.equal(isWithinInventoryBounds(1, 1), true);
});

test("assertInventoryBound returns valid values or throws", () => {
  assert.equal(assertInventoryBound(0), 0);
  throwsCode(() => assertInventoryBound(-1), "inventory/invalid-quantity");
  throwsCode(() => assertInventoryBound(-1, "custom/code"), "custom/code");
});

test("buildGroupKey normalizes the configured group field", () => {
  assert.equal(buildGroupKey("seeds", { type: "  NPK  " }), "npk");
  assert.equal(buildGroupKey("medicines", { activeIngredient: "Copper Hydroxide" }), "copper hydroxide");
  throwsCode(() => buildGroupKey("seeds", { type: "   " }), "inventory/item-key-fields-required");
  throwsCode(
    () => buildGroupKey("seeds", { type: "a".repeat(MAX_GROUP_KEY_LENGTH + 1) }),
    "inventory/item-key-invalid"
  );
  throwsCode(() => buildGroupKey("unknown", { type: "x" }), "inventory/type-not-found");
});

test("buildSortKey uses the tile title field except for medicines", () => {
  assert.equal(buildSortKey("seeds", { strain: "Roma" }), "roma");
  assert.equal(buildSortKey("equipment", { model: "X100" }), "x100");
  assert.equal(
    buildSortKey("medicines", { tradeName: "Copper", concentration: "50% WP" }),
    "copper :: 50% wp"
  );
  throwsCode(() => buildSortKey("seeds", { strain: "" }), "inventory/item-key-fields-required");
  throwsCode(
    () => buildSortKey("seeds", { strain: "a".repeat(MAX_IDENTITY_FIELD_LENGTH + 1) }),
    "inventory/item-key-invalid"
  );
  throwsCode(
    () => buildSortKey("medicines", { tradeName: "a".repeat(MAX_SORT_KEY_LENGTH), concentration: "b" }),
    "inventory/item-key-invalid"
  );
});

test("buildSearchText joins normalized identity tokens in declared order", () => {
  assert.equal(
    buildSearchText("seeds", { type: "Tomato", strain: "Roma" }),
    "tomato roma"
  );
  assert.equal(
    buildSearchText("medicines", {
      tradeName: "Copper",
      activeIngredient: "Copper Hydroxide",
      concentration: "50% WP"
    }),
    "copper copper hydroxide 50% wp"
  );
  throwsCode(
    () => buildSearchText("seeds", { type: "Tomato" }),
    "inventory/item-key-fields-required"
  );
  throwsCode(
    () => buildSearchText("seeds", { type: "a".repeat(MAX_SEARCH_TEXT_LENGTH), strain: "b" }),
    "inventory/item-key-invalid"
  );
});

test("validateNewItemInput accepts a valid single-unit item and defaults the unit", () => {
  const result = validateNewItemInput("seeds", {
    identity: { type: "  Tomato ", strain: "Roma" },
    quantity: 1.25,
    cost: 10.25,
    minimumQuantity: 0.5
  });

  assert.deepEqual(result, {
    category: "seeds",
    identity: { type: "Tomato", strain: "Roma" },
    unit: "kg",
    quantity: 1.25,
    cost: 10.25,
    minimumQuantity: 0.5
  });
});

test("validateNewItemInput accepts explicit allowed units for multi-unit categories", () => {
  const result = validateNewItemInput("pesticides", {
    identity: { specialty: "Fungicide", activeIngredient: "Copper" },
    unit: "l",
    quantity: 2.5,
    cost: 15,
    minimumQuantity: 0
  });
  assert.equal(result.unit, "l");
});

test("validateNewItemInput rejects missing or disallowed units", () => {
  throwsCode(
    () => validateNewItemInput("pesticides", {
      identity: { specialty: "Fungicide", activeIngredient: "Copper" },
      quantity: 1,
      cost: 1,
      minimumQuantity: 0
    }),
    "inventory/unit-required"
  );
  throwsCode(
    () => validateNewItemInput("pesticides", {
      identity: { specialty: "Fungicide", activeIngredient: "Copper" },
      unit: "ml",
      quantity: 1,
      cost: 1,
      minimumQuantity: 0
    }),
    "inventory/unit-not-allowed"
  );
});

test("validateNewItemInput rejects invalid identity fields", () => {
  throwsCode(
    () => validateNewItemInput("seeds", {
      identity: { type: "Tomato" },
      quantity: 1,
      cost: 1,
      minimumQuantity: 0
    }),
    "inventory/item-key-fields-required"
  );
  throwsCode(
    () => validateNewItemInput("seeds", {
      identity: { type: "a".repeat(MAX_IDENTITY_FIELD_LENGTH + 1), strain: "Roma" },
      quantity: 1,
      cost: 1,
      minimumQuantity: 0
    }),
    "inventory/item-key-fields-required"
  );
  throwsCode(() => validateNewItemInput("unknown", {}), "inventory/type-not-found");
});

test("validateNewItemInput enforces quantity bounds and step rules", () => {
  const valid = (overrides) => validateNewItemInput("seeds", {
    identity: { type: "Tomato", strain: "Roma" },
    quantity: 1,
    cost: 1,
    minimumQuantity: 0,
    ...overrides
  });

  throwsCode(() => valid({ quantity: 0 }), "inventory/invalid-quantity");
  throwsCode(() => valid({ quantity: -1 }), "inventory/invalid-quantity");
  throwsCode(() => valid({ quantity: 1_000_000_001 }), "inventory/invalid-quantity");
  throwsCode(() => valid({ quantity: 1.234 }), "inventory/invalid-quantity");

  throwsCode(
    () => validateNewItemInput("seedlings", {
      identity: { type: "Tomato", strain: "Roma" },
      quantity: 1.5,
      cost: 1,
      minimumQuantity: 0
    }),
    "inventory/invalid-quantity"
  );
});

test("validateNewItemInput enforces minimumQuantity bounds and step rules", () => {
  const valid = (overrides) => validateNewItemInput("seeds", {
    identity: { type: "Tomato", strain: "Roma" },
    quantity: 1,
    cost: 1,
    minimumQuantity: 0,
    ...overrides
  });

  throwsCode(() => valid({ minimumQuantity: -1 }), "inventory/invalid-minimum-quantity");
  throwsCode(() => valid({ minimumQuantity: 1_000_000_001 }), "inventory/invalid-minimum-quantity");
  throwsCode(() => valid({ minimumQuantity: 1.234 }), "inventory/invalid-minimum-quantity");
});

test("validateNewItemInput enforces cost bounds and 0.01 step", () => {
  const valid = (overrides) => validateNewItemInput("seeds", {
    identity: { type: "Tomato", strain: "Roma" },
    quantity: 1,
    cost: 1,
    minimumQuantity: 0,
    ...overrides
  });

  throwsCode(() => valid({ cost: -1 }), "inventory/invalid-cost");
  throwsCode(() => valid({ cost: 1_000_000_001 }), "inventory/invalid-cost");
  throwsCode(() => valid({ cost: 1.234 }), "inventory/invalid-cost");
});

test("validateNewItemInput rejects movement totals beyond 1e9", () => {
  throwsCode(
    () => validateNewItemInput("seeds", {
      identity: { type: "Tomato", strain: "Roma" },
      unit: "kg",
      quantity: 1_000_000_000,
      cost: 2,
      minimumQuantity: 0
    }),
    "inventory/movement-total-out-of-range"
  );
});

test("validateEditItemInput rejects non-editable fields", () => {
  throwsCode(
    () => validateEditItemInput("seeds", { field: "strain", value: "Roma" }),
    "inventory/field-not-editable"
  );
  throwsCode(
    () => validateEditItemInput("seeds", { field: "unknown", value: 1 }),
    "inventory/field-not-editable"
  );
  throwsCode(() => validateEditItemInput("unknown", { field: "cost", value: 1 }), "inventory/type-not-found");
});

test("validateEditItemInput validates unit edits", () => {
  assert.deepEqual(
    validateEditItemInput("pesticides", { field: "unit", value: "l" }),
    { category: "pesticides", field: "unit", value: "l" }
  );
  throwsCode(
    () => validateEditItemInput("pesticides", { field: "unit", value: "ml" }),
    "inventory/unit-not-allowed"
  );
  throwsCode(
    () => validateEditItemInput("seeds", { field: "unit", value: 5 }),
    "inventory/unit-not-allowed"
  );
});

test("validateEditItemInput validates cost edits", () => {
  assert.deepEqual(
    validateEditItemInput("seeds", { field: "cost", value: 12.34 }),
    { category: "seeds", field: "cost", value: 12.34 }
  );
  throwsCode(
    () => validateEditItemInput("seeds", { field: "cost", value: 1.234 }),
    "inventory/invalid-cost"
  );
  throwsCode(
    () => validateEditItemInput("seeds", { field: "cost", value: 1_000_000_001 }),
    "inventory/invalid-cost"
  );
});

test("validateEditItemInput validates quantity edits against the resolved unit", () => {
  assert.deepEqual(
    validateEditItemInput("seeds", { field: "quantity", value: 5 }),
    { category: "seeds", field: "quantity", value: 5 }
  );
  assert.deepEqual(
    validateEditItemInput("pesticides", { field: "quantity", value: 1.25, unit: "kg" }),
    { category: "pesticides", field: "quantity", value: 1.25 }
  );

  throwsCode(
    () => validateEditItemInput("pesticides", { field: "quantity", value: 1 }),
    "inventory/unit-not-allowed"
  );
  throwsCode(
    () => validateEditItemInput("seedlings", { field: "quantity", value: 1.5 }),
    "inventory/invalid-quantity"
  );
  throwsCode(
    () => validateEditItemInput("seeds", { field: "quantity", value: -1 }),
    "inventory/invalid-quantity"
  );
});

test("validateEditItemInput validates minimumQuantity edits", () => {
  assert.deepEqual(
    validateEditItemInput("seeds", { field: "minimumQuantity", value: 2.5 }),
    { category: "seeds", field: "minimumQuantity", value: 2.5 }
  );
  throwsCode(
    () => validateEditItemInput("seeds", { field: "minimumQuantity", value: -1 }),
    "inventory/invalid-minimum-quantity"
  );
  throwsCode(
    () => validateEditItemInput("seedlings", { field: "minimumQuantity", value: 1.5 }),
    "inventory/invalid-minimum-quantity"
  );
});
