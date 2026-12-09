import test from "node:test";
import assert from "node:assert/strict";

import {
  MAX_INVENTORY_NUMBER,
  InventoryModelError,
  inventoryCategorySchemas,
  inventoryCategoryIds,
  inventoryCategoryConfig,
  UNIT_LABELS,
  IDENTITY_FIELD_LABELS,
  getInventoryCategorySchema,
  formatItemLabel,
  mapInventoryItemDocument
} from "../../src/models/inventoryModel.js";

const EXPECTED_SCHEMAS = [
  {
    id: "seeds",
    title: "Seeds",
    icon: "SproutIcon",
    identityFields: ["type", "strain"],
    groupField: "type",
    tileTitleField: "strain",
    tileSubtitleField: null,
    allowedUnits: ["kg"]
  },
  {
    id: "seedlings",
    title: "Seedlings",
    icon: "SeedlingIcon",
    identityFields: ["type", "strain"],
    groupField: "type",
    tileTitleField: "strain",
    tileSubtitleField: null,
    allowedUnits: ["seedling"]
  },
  {
    id: "medicines",
    title: "Medicines",
    icon: "DropIcon",
    identityFields: ["tradeName", "activeIngredient", "concentration"],
    groupField: "activeIngredient",
    tileTitleField: "tradeName",
    tileSubtitleField: "concentration",
    allowedUnits: ["g", "pack", "l"]
  },
  {
    id: "pesticides",
    title: "Pesticides",
    icon: "SprayIcon",
    identityFields: ["specialty", "activeIngredient"],
    groupField: "specialty",
    tileTitleField: "activeIngredient",
    tileSubtitleField: null,
    allowedUnits: ["kg", "l"]
  },
  {
    id: "fertilizers",
    title: "Fertilizers",
    icon: "LeafIcon",
    identityFields: ["specialty", "activeIngredient"],
    groupField: "specialty",
    tileTitleField: "activeIngredient",
    tileSubtitleField: null,
    allowedUnits: ["kg", "l"]
  },
  {
    id: "equipment",
    title: "Equipment",
    icon: "WrenchIcon",
    identityFields: ["type", "model"],
    groupField: "type",
    tileTitleField: "model",
    tileSubtitleField: null,
    allowedUnits: ["eq"]
  },
  {
    id: "agricultural_supplies",
    title: "Agricultural Supplies",
    icon: "PlantIcon",
    identityFields: ["type", "property"],
    groupField: "type",
    tileTitleField: "property",
    tileSubtitleField: null,
    allowedUnits: ["piece"]
  }
];

const EXPECTED_CATEGORY_IDS = [
  "seeds",
  "seedlings",
  "medicines",
  "pesticides",
  "fertilizers",
  "equipment",
  "agricultural_supplies"
];

const EXPECTED_UNIT_LABELS = {
  kg: { short: "kg", singular: "kilogram", plural: "kilograms", step: 0.01, isInteger: false },
  seedling: { short: "seedling", singular: "seedling", plural: "seedlings", step: 1, isInteger: true },
  g: { short: "g", singular: "gram", plural: "grams", step: 0.01, isInteger: false },
  pack: { short: "pack", singular: "pack", plural: "packs", step: 1, isInteger: true },
  l: { short: "L", singular: "liter", plural: "liters", step: 0.01, isInteger: false },
  eq: { short: "eq", singular: "equipment unit", plural: "equipment units", step: 1, isInteger: true },
  piece: { short: "piece", singular: "piece", plural: "pieces", step: 1, isInteger: true }
};

const EXPECTED_IDENTITY_FIELD_LABELS = {
  type: "Type",
  strain: "Variety",
  tradeName: "Trade Name",
  activeIngredient: "Active Ingredient",
  concentration: "Concentration",
  specialty: "Specialty",
  model: "Model",
  property: "Property"
};

test("MAX_INVENTORY_NUMBER is the 1e9 numeric cap", () => {
  assert.equal(MAX_INVENTORY_NUMBER, 1_000_000_000);
});

test("declares exactly the seven fixed category schemas in order", () => {
  assert.equal(Array.isArray(inventoryCategorySchemas), true);
  assert.equal(inventoryCategorySchemas.length, 7);
  assert.deepEqual(inventoryCategorySchemas, EXPECTED_SCHEMAS);
});

test("each schema exposes the full expected shape", () => {
  for (const schema of inventoryCategorySchemas) {
    assert.deepEqual(
      Object.keys(schema).sort(),
      [
        "allowedUnits",
        "groupField",
        "icon",
        "id",
        "identityFields",
        "tileSubtitleField",
        "tileTitleField",
        "title"
      ].sort(),
      `unexpected keys for ${schema.id}`
    );
    assert.equal(typeof schema.id, "string");
    assert.equal(typeof schema.title, "string");
    assert.equal(typeof schema.icon, "string");
    assert.equal(Array.isArray(schema.identityFields), true);
    assert.equal(schema.identityFields.length >= 2, true);
    assert.equal(schema.identityFields.includes(schema.groupField), true);
    assert.equal(schema.identityFields.includes(schema.tileTitleField), true);
    assert.equal(Array.isArray(schema.allowedUnits), true);
    assert.equal(schema.allowedUnits.length >= 1, true);
  }
});

test("inventoryCategoryIds is the ordered list of category ids", () => {
  assert.deepEqual(inventoryCategoryIds, EXPECTED_CATEGORY_IDS);
});

test("inventoryCategoryConfig indexes every schema by id", () => {
  assert.deepEqual(Object.keys(inventoryCategoryConfig).sort(), [...EXPECTED_CATEGORY_IDS].sort());
  for (const schema of inventoryCategorySchemas) {
    assert.equal(inventoryCategoryConfig[schema.id], schema);
  }
});

test("UNIT_LABELS exposes exact labels, steps and integer flags", () => {
  assert.deepEqual(UNIT_LABELS, EXPECTED_UNIT_LABELS);
});

test("UNIT_LABELS integer units use step 1 and decimal units use step 0.01", () => {
  for (const [unit, label] of Object.entries(UNIT_LABELS)) {
    assert.equal(label.step, label.isInteger ? 1 : 0.01, `${unit} step mismatch`);
    assert.equal(typeof label.short, "string");
    assert.equal(typeof label.singular, "string");
    assert.equal(typeof label.plural, "string");
  }
});

test("IDENTITY_FIELD_LABELS exposes the canonical display labels", () => {
  assert.deepEqual(IDENTITY_FIELD_LABELS, EXPECTED_IDENTITY_FIELD_LABELS);
});

test("getInventoryCategorySchema resolves by id, by object and rejects unknown", () => {
  assert.equal(getInventoryCategorySchema("seeds").id, "seeds");
  assert.equal(getInventoryCategorySchema({ id: "medicines" }).id, "medicines");
  assert.equal(getInventoryCategorySchema("does-not-exist"), null);
  assert.equal(getInventoryCategorySchema(undefined), null);
  assert.equal(getInventoryCategorySchema({}), null);
});

test("formatItemLabel formats non-medicine categories as group — title", () => {
  assert.equal(
    formatItemLabel("seeds", { type: "Tomato", strain: "Roma" }),
    "Tomato \u2014 Roma"
  );
  assert.equal(
    formatItemLabel("pesticides", { specialty: "Fungicide", activeIngredient: "Copper" }),
    "Fungicide \u2014 Copper"
  );
  assert.equal(
    formatItemLabel("equipment", { type: "Tractor", model: "X100" }),
    "Tractor \u2014 X100"
  );
  assert.equal(
    formatItemLabel("agricultural_supplies", { type: "Twine", property: "Roll" }),
    "Twine \u2014 Roll"
  );
});

test("formatItemLabel formats medicines with tradeName (concentration) — activeIngredient", () => {
  assert.equal(
    formatItemLabel("medicines", {
      tradeName: "Copper",
      activeIngredient: "Copper Hydroxide",
      concentration: "50% WP"
    }),
    "Copper (50% WP) \u2014 Copper Hydroxide"
  );
});

test("formatItemLabel accepts a schema object as category", () => {
  assert.equal(
    formatItemLabel(inventoryCategoryConfig.medicines, {
      tradeName: "X",
      activeIngredient: "Y",
      concentration: "10%"
    }),
    "X (10%) \u2014 Y"
  );
});

test("formatItemLabel throws InventoryModelError for unknown categories", () => {
  assert.throws(
    () => formatItemLabel("unknown", {}),
    (error) => {
      assert.equal(error instanceof InventoryModelError, true);
      assert.equal(error.code, "inventory/type-not-found");
      return true;
    }
  );
});

test("mapInventoryItemDocument decorates id/categoryId and defaults optional fields", () => {
  const mapped = mapInventoryItemDocument("tomato::roma", {
    type: "Tomato",
    strain: "Roma",
    quantity: 5,
    cost: 10.25
  });

  assert.equal(mapped.id, "tomato::roma");
  assert.equal(mapped.categoryId, null);
  assert.equal(mapped.minimumQuantity, 0);
  assert.equal(mapped.lastOp, null);
  assert.equal(mapped.lastEventId, null);
  assert.equal(mapped.type, "Tomato");
  assert.equal(mapped.strain, "Roma");
  assert.equal(mapped.quantity, 5);
  assert.equal(mapped.cost, 10.25);
  assert.equal("createdAt" in mapped, false);
  assert.equal("previousDates" in mapped, false);
});

test("mapInventoryItemDocument prefers explicit + provided categoryId and id", () => {
  const data = {
    id: "stale-id",
    categoryId: "stale-category",
    minimumQuantity: 2.5,
    lastOp: "restock",
    lastEventId: "event-1"
  };

  const paramCategory = mapInventoryItemDocument("fresh-id", data, "seeds");
  assert.equal(paramCategory.id, "fresh-id");
  assert.equal(paramCategory.categoryId, "seeds");
  assert.equal(paramCategory.minimumQuantity, 2.5);
  assert.equal(paramCategory.lastOp, "restock");
  assert.equal(paramCategory.lastEventId, "event-1");

  const dataCategory = mapInventoryItemDocument("fresh-id", data);
  assert.equal(dataCategory.categoryId, "stale-category");
});

test("mapInventoryItemDocument tolerates null/undefined data and non-finite minimums", () => {
  const empty = mapInventoryItemDocument("id");
  assert.equal(empty.id, "id");
  assert.equal(empty.categoryId, null);
  assert.equal(empty.minimumQuantity, 0);
  assert.equal(empty.lastOp, null);
  assert.equal(empty.lastEventId, null);

  const fromNull = mapInventoryItemDocument("id", null);
  assert.equal(fromNull.minimumQuantity, 0);

  const nonFinite = mapInventoryItemDocument("id", { minimumQuantity: Number.NaN });
  assert.equal(nonFinite.minimumQuantity, 0);

  const fromString = mapInventoryItemDocument("id", { minimumQuantity: "3" });
  assert.equal(fromString.minimumQuantity, 0);
});

test("InventoryModelError carries name, code and message", () => {
  const error = new InventoryModelError("inventory/item-key-invalid");
  assert.equal(error instanceof Error, true);
  assert.equal(error.name, "InventoryModelError");
  assert.equal(error.code, "inventory/item-key-invalid");
  assert.equal(error.message, "inventory/item-key-invalid");
});

test("retired v1 model helpers and fields are absent", async () => {
  const model = await import("../../src/models/inventoryModel.js");

  for (const retired of [
    "deleteItems",
    "chunkDeleteItems",
    "DELETE_BATCH_SIZE",
    "getInventoryCategories",
    "inventoryCategories",
    "DEFAULT_UNIT_STEP",
    "formatLegacyItemLabel",
    "previousDates",
    "createdAt"
  ]) {
    assert.equal(retired in model, false, `${retired} should not be exported`);
  }

  const mapped = mapInventoryItemDocument("id", {});
  assert.equal("previousDates" in mapped, false);
  assert.equal("createdAt" in mapped, false);
});
