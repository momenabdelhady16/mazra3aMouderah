import test from "node:test";
import assert from "node:assert/strict";
import { validateNewItemInput } from "../src/models/inventoryModel.js";

const MAX_NUMBER = 1_000_000_000;

function baseInput(overrides = {}) {
  const { identity, ...rest } = overrides;
  return {
    identity: {
      type: "zz_test_seed",
      strain: "zz_test_strain",
      ...(identity ?? {}),
    },
    unit: "kg",
    quantity: 0,
    cost: 0,
    minimumQuantity: 0,
    ...rest,
  };
}

function assertRejects(fn, message) {
  assert.throws(
    fn,
    (error) => error instanceof Error
      && String(error.code ?? error.message).startsWith("inventory/"),
    message
  );
}

test("accepts opening stock, cost and minimum of zero as numbers", () => {
  const result = validateNewItemInput("seeds", baseInput());

  assert.equal(result.category, "seeds");
  assert.deepEqual(result.identity, {
    type: "zz_test_seed",
    strain: "zz_test_strain",
  });
  assert.equal(result.unit, "kg");
  assert.equal(result.quantity, 0);
  assert.equal(typeof result.quantity, "number");
  assert.equal(result.cost, 0);
  assert.equal(typeof result.cost, "number");
  assert.equal(result.minimumQuantity, 0);
  assert.equal(typeof result.minimumQuantity, "number");
});

test("trims identity fields and keeps numeric fields as numbers", () => {
  const result = validateNewItemInput("seeds", baseInput({
    identity: { type: "  zz_test_seed  ", strain: " zz_test_strain " },
    quantity: 5,
    cost: 2.5,
    minimumQuantity: 1,
  }));

  assert.deepEqual(result.identity, {
    type: "zz_test_seed",
    strain: "zz_test_strain",
  });
  assert.equal(result.quantity, 5);
  assert.equal(result.cost, 2.5);
  assert.equal(result.minimumQuantity, 1);
});

for (const field of ["quantity", "cost", "minimumQuantity"]) {
  test(`rejects invalid ${field} values`, () => {
    assertRejects(() => validateNewItemInput("seeds", baseInput({ [field]: -1 })), `${field} -1`);
    assertRejects(() => validateNewItemInput("seeds", baseInput({ [field]: Number.NaN })), `${field} NaN`);
    assertRejects(() => validateNewItemInput("seeds", baseInput({ [field]: Number.POSITIVE_INFINITY })), `${field} Infinity`);
    assertRejects(() => validateNewItemInput("seeds", baseInput({ [field]: MAX_NUMBER + 1 })), `${field} above max`);
    assertRejects(() => validateNewItemInput("seeds", baseInput({ [field]: undefined })), `${field} missing`);
    assertRejects(() => validateNewItemInput("seeds", baseInput({ [field]: "1" })), `${field} numeric string`);
    assertRejects(() => validateNewItemInput("seeds", baseInput({ [field]: "abc" })), `${field} text`);
  });
}

test("accepts the maximum allowed number", () => {
  const result = validateNewItemInput("seeds", baseInput({
    quantity: MAX_NUMBER,
    cost: MAX_NUMBER,
    minimumQuantity: MAX_NUMBER,
  }));

  assert.equal(result.quantity, MAX_NUMBER);
  assert.equal(result.cost, MAX_NUMBER);
  assert.equal(result.minimumQuantity, MAX_NUMBER);
});

test("equipment must use the eq unit", () => {
  const valid = validateNewItemInput("equipment", {
    identity: { type: "zz_test_equipment", model: "zz_test_model" },
    unit: "eq",
    quantity: 0,
    cost: 0,
    minimumQuantity: 0,
  });
  assert.equal(valid.unit, "eq");

  const defaulted = validateNewItemInput("equipment", {
    identity: { type: "zz_test_equipment", model: "zz_test_model" },
    quantity: 0,
    cost: 0,
    minimumQuantity: 0,
  });
  assert.equal(defaulted.unit, "eq");

  assertRejects(() => validateNewItemInput("equipment", {
    identity: { type: "zz_test_equipment", model: "zz_test_model" },
    unit: "kg",
    quantity: 0,
    cost: 0,
    minimumQuantity: 0,
  }), "equipment kg");
});

test("defaults the unit only when the category allows exactly one", () => {
  const result = validateNewItemInput("seedlings", {
    identity: { type: "zz_test_seedling", strain: "zz_test_strain" },
    quantity: 0,
    cost: 0,
    minimumQuantity: 0,
  });
  assert.equal(result.unit, "seedling");

  assertRejects(() => validateNewItemInput("medicines", {
    identity: {
      tradeName: "zz_test_trade",
      activeIngredient: "zz_test_active",
      concentration: "zz_test_concentration",
    },
    quantity: 0,
    cost: 0,
    minimumQuantity: 0,
  }), "medicines without unit");
});

test("rejects units outside the category", () => {
  assertRejects(() => validateNewItemInput("seeds", baseInput({ unit: "l" })), "seeds l");
  assertRejects(() => validateNewItemInput("medicines", {
    identity: {
      tradeName: "zz_test_trade",
      activeIngredient: "zz_test_active",
      concentration: "zz_test_concentration",
    },
    unit: "kg",
    quantity: 0,
    cost: 0,
    minimumQuantity: 0,
  }), "medicines kg");
});

test("validates every identity field", () => {
  assertRejects(() => validateNewItemInput("seeds", baseInput({ identity: { type: "" } })), "empty type");
  assertRejects(() => validateNewItemInput("seeds", baseInput({ identity: { type: "   " } })), "blank type");
  assertRejects(() => validateNewItemInput("seeds", baseInput({ identity: { strain: "" } })), "empty strain");
  assertRejects(() => validateNewItemInput("seeds", baseInput({ identity: { type: undefined } })), "missing type");
  assertRejects(() => validateNewItemInput("seeds", baseInput({ identity: { type: 42 } })), "numeric type");
  assertRejects(() => validateNewItemInput("seeds", baseInput({ identity: { type: "a".repeat(121) } })), "long type");
  assertRejects(() => validateNewItemInput("seeds", baseInput({ identity: { strain: "a".repeat(121) } })), "long strain");
});

test("rejects an unknown category", () => {
  assertRejects(() => validateNewItemInput("unknown", baseInput()), "unknown category");
  assertRejects(() => validateNewItemInput(undefined, baseInput()), "missing category");
});
