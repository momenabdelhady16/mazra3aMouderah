import test from "node:test";
import assert from "node:assert/strict";
import { CATEGORIES, CATEGORY_CONFIG } from "../src/services/inventoryService.js";
import {
  inventoryCategoryConfig,
  inventoryCategoryIds,
  inventoryCategorySchemas,
} from "../src/models/inventoryModel.js";

const EXPECTED_CATEGORIES = [
  "seeds",
  "seedlings",
  "medicines",
  "pesticides",
  "fertilizers",
  "equipment",
  "agricultural_supplies",
];

const EXPECTED_IDENTITY_FIELDS = {
  seeds: ["type", "strain"],
  seedlings: ["type", "strain"],
  medicines: ["tradeName", "activeIngredient", "concentration"],
  pesticides: ["specialty", "activeIngredient"],
  fertilizers: ["specialty", "activeIngredient"],
  equipment: ["type", "model"],
  agricultural_supplies: ["type", "property"],
};

const EXPECTED_ONLY_UNITS = {
  equipment: ["eq"],
  agricultural_supplies: ["piece"],
};

for (const category of EXPECTED_CATEGORIES) {
  test(`category identity: ${category}`, () => {
    assert.deepEqual(CATEGORIES, EXPECTED_CATEGORIES);
    assert.deepEqual(inventoryCategoryIds, EXPECTED_CATEGORIES);

    const expectedFields = EXPECTED_IDENTITY_FIELDS[category];

    assert.deepEqual(CATEGORY_CONFIG[category].identityFields, expectedFields);
    assert.deepEqual(inventoryCategoryConfig[category].identityFields, expectedFields);

    const schema = inventoryCategorySchemas.find((entry) => entry.id === category);
    assert.ok(schema, `missing schema for ${category}`);
    assert.deepEqual(schema.identityFields, expectedFields);

    const expectedUnits = EXPECTED_ONLY_UNITS[category];
    if (expectedUnits) {
      assert.deepEqual(schema.allowedUnits, expectedUnits);
      assert.deepEqual(CATEGORY_CONFIG[category].allowedUnits, expectedUnits);
      assert.deepEqual(inventoryCategoryConfig[category].allowedUnits, expectedUnits);
    }
  });
}
