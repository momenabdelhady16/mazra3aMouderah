export const MAX_INVENTORY_NUMBER = 1_000_000_000;

export class InventoryModelError extends Error {
  constructor(code) {
    super(code);
    this.name = "InventoryModelError";
    this.code = code;
  }
}

export const inventoryCategorySchemas = [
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

export const inventoryCategoryIds = inventoryCategorySchemas.map(({ id }) => id);

export const inventoryCategoryConfig = Object.fromEntries(
  inventoryCategorySchemas.map(schema => [schema.id, schema])
);

export const UNIT_LABELS = {
  kg: { short: "kg", singular: "kilogram", plural: "kilograms", step: 0.01, isInteger: false },
  seedling: { short: "seedling", singular: "seedling", plural: "seedlings", step: 1, isInteger: true },
  g: { short: "g", singular: "gram", plural: "grams", step: 0.01, isInteger: false },
  pack: { short: "pack", singular: "pack", plural: "packs", step: 1, isInteger: true },
  l: { short: "L", singular: "liter", plural: "liters", step: 0.01, isInteger: false },
  eq: { short: "eq", singular: "equipment unit", plural: "equipment units", step: 1, isInteger: true },
  piece: { short: "piece", singular: "piece", plural: "pieces", step: 1, isInteger: true }
};

export const IDENTITY_FIELD_LABELS = {
  type: "Type",
  strain: "Variety",
  tradeName: "Trade Name",
  activeIngredient: "Active Ingredient",
  concentration: "Concentration",
  specialty: "Specialty",
  model: "Model",
  property: "Property"
};

export function getInventoryCategorySchema(category) {
  const categoryId = typeof category === "string" ? category : category?.id;
  return inventoryCategorySchemas.find(schema => schema.id === categoryId) ?? null;
}

export function formatItemLabel(category, identity = {}) {
  const schema = getInventoryCategorySchema(category);
  if (!schema) throw new InventoryModelError("inventory/type-not-found");

  if (schema.id === "medicines") {
    return `${identity.tradeName} (${identity.concentration}) — ${identity.activeIngredient}`;
  }

  return `${identity[schema.groupField]} — ${identity[schema.tileTitleField]}`;
}

export function mapInventoryItemDocument(id, data, categoryId = null) {
  const item = data ?? {};
  return {
    ...item,
    id,
    categoryId: categoryId ?? item.categoryId ?? null,
    minimumQuantity: Number.isFinite(item.minimumQuantity) ? item.minimumQuantity : 0,
    lastOp: item.lastOp ?? null,
    lastEventId: item.lastEventId ?? null
  };
}
