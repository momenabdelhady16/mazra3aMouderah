export const inventoryCategorySchemas = [
  {
    id: "seeds",
    title: "تقاوي",
    titleEn: "Seeds",
    collectionName: "سلالة",
    detailLabel: "السلالة",
    detailLabelEn: "Variety",
    identityFields: ["type", "strain"],
    groupField: "type",
    allowedUnits: ["kg"]
  },
  {
    id: "seedlings",
    title: "شتلات",
    titleEn: "Seedlings",
    collectionName: "النوع",
    detailLabel: "النوع",
    detailLabelEn: "Type",
    identityFields: ["type", "strain"],
    groupField: "type",
    allowedUnits: ["seedling"]
  },
  {
    id: "medicines",
    title: "أدوية",
    titleEn: "Medicines",
    collectionName: "المادة الفعالة",
    detailLabel: "المادة الفعالة",
    detailLabelEn: "Active ingredient",
    identityFields: ["tradeName", "activeIngredient", "concentration"],
    groupField: "activeIngredient",
    allowedUnits: ["g", "pack", "l"]
  },
  {
    id: "pesticides",
    title: "مبيدات",
    titleEn: "Pesticides",
    collectionName: "المادة الفعالة",
    detailLabel: "المادة الفعالة",
    detailLabelEn: "Active ingredient",
    identityFields: ["specialty", "activeIngredient"],
    groupField: "specialty",
    allowedUnits: ["kg", "l"]
  },
  {
    id: "fertilizers",
    title: "أسمدة",
    titleEn: "Fertilizers",
    collectionName: "المادة الفعالة",
    detailLabel: "المادة الفعالة",
    detailLabelEn: "Active ingredient",
    identityFields: ["specialty", "activeIngredient"],
    groupField: "specialty",
    allowedUnits: ["kg", "l"]
  },
  {
    id: "equipment",
    title: "معدات",
    titleEn: "Equipment",
    collectionName: "النوع",
    detailLabel: "النوع",
    detailLabelEn: "Type",
    identityFields: ["type", "model"],
    groupField: "type",
    allowedUnits: ["eq"]
  },
  {
    id: "agricultural_supplies",
    title: "مستلزمات زراعية",
    titleEn: "Agricultural supplies",
    collectionName: "النوع",
    detailLabel: "النوع",
    detailLabelEn: "Type",
    identityFields: ["type", "property"],
    groupField: "type",
    allowedUnits: ["piece"]
  }
];

export const inventoryCategoryTypes = inventoryCategorySchemas.map(
  ({ id, title, titleEn, detailLabel, detailLabelEn, allowedUnits }) => ({
    id,
    title,
    titleEn,
    details: {
      detailLabel,
      detailLabelEn,
      unitOptions: [...allowedUnits]
    },
    count: 0
  })
);

export const inventoryCategoryIds = inventoryCategorySchemas.map(({ id }) => id);

export const inventoryCategoryConfig = Object.fromEntries(
  inventoryCategorySchemas.map(({ id, identityFields, groupField, allowedUnits }) => [
    id,
    { identityFields, groupField, allowedUnits }
  ])
);

export function getInventorySubcollectionName(category) {
  const categoryId = typeof category === "string" ? category : category?.id;
  const name = inventoryCategorySchemas.find(entry => entry.id === categoryId)?.collectionName;
  if (!name) throw new InventoryModelError("inventory/type-not-found");
  return name;
}

const emptyCategoryList = [];

export const MAX_INVENTORY_NUMBER = 1_000_000_000;
export const MAX_IDENTITY_FIELD_LENGTH = 120;

export class InventoryModelError extends Error {
  constructor(code) {
    super(code);
    this.name = "InventoryModelError";
    this.code = code;
  }
}

export function mapInventoryTypeDocument(id, data) {
  if (!data?.title || !data?.details) return null;
  return { ...data, id };
}

export function mapInventoryItemDocument(id, data) {
  const item = data ?? {};
  return {
    ...item,
    id,
    minimumQuantity: Number.isFinite(item.minimumQuantity) ? item.minimumQuantity : 0,
    previousDates: Array.isArray(item.previousDates) ? item.previousDates : [],
    lastOp: item.lastOp ?? null,
    lastEventId: item.lastEventId ?? null
  };
}

export function isInventoryItemOwnedBy(item, ownerUid) {
  return typeof ownerUid === "string" && item?.ownerUid === ownerUid;
}

function requireNewItemNumber(value, code) {
  if (
    typeof value !== "number"
    || !Number.isFinite(value)
    || value < 0
    || value > MAX_INVENTORY_NUMBER
  ) {
    throw new InventoryModelError(code);
  }
  return value;
}

export function validateNewItemInput(category, input = {}) {
  const categoryId = typeof category === "string" ? category : category?.id;
  const config = inventoryCategoryConfig[categoryId];
  if (!config) throw new InventoryModelError("inventory/type-not-found");

  const identityInput = input?.identity ?? {};
  const identity = {};
  for (const fieldName of config.identityFields) {
    const raw = identityInput[fieldName];
    if (typeof raw !== "string") {
      throw new InventoryModelError("inventory/item-key-fields-required");
    }
    const value = raw.trim();
    if (!value || value.length > MAX_IDENTITY_FIELD_LENGTH) {
      throw new InventoryModelError("inventory/item-key-fields-required");
    }
    identity[fieldName] = value;
  }

  let unit = input?.unit;
  if (typeof unit !== "string" || !unit) {
    if (config.allowedUnits.length !== 1) {
      throw new InventoryModelError("inventory/unit-required");
    }
    unit = config.allowedUnits[0];
  }
  if (!config.allowedUnits.includes(unit)) {
    throw new InventoryModelError("inventory/unit-not-allowed");
  }

  const quantity = requireNewItemNumber(input?.quantity, "inventory/invalid-quantity");
  const cost = requireNewItemNumber(input?.cost, "inventory/invalid-cost");
  const minimumQuantity = requireNewItemNumber(
    input?.minimumQuantity,
    "inventory/invalid-minimum-quantity"
  );

  return { category: categoryId, identity, unit, quantity, cost, minimumQuantity };
}

const EDITABLE_ITEM_FIELDS = ["cost", "minimumQuantity", "unit"];

export function validateEditItemInput(category, input = {}) {
  const categoryId = typeof category === "string" ? category : category?.id;
  const config = inventoryCategoryConfig[categoryId];
  if (!config) throw new InventoryModelError("inventory/type-not-found");

  const field = input?.field;
  if (!EDITABLE_ITEM_FIELDS.includes(field)) {
    throw new InventoryModelError("inventory/field-not-editable");
  }

  const value = input?.value;
  if (field === "unit") {
    if (typeof value !== "string" || !config.allowedUnits.includes(value)) {
      throw new InventoryModelError("inventory/unit-not-allowed");
    }
    return { category: categoryId, field, value };
  }

  const code = field === "cost"
    ? "inventory/invalid-cost"
    : "inventory/invalid-minimum-quantity";

  return {
    category: categoryId,
    field,
    value: requireNewItemNumber(value, code)
  };
}

function normalizeText(value) {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
}

function normalizeArabicSearch(value) {
  return normalizeText(value).toLocaleLowerCase("ar");
}

function findCategory(categoryList, categoryId) {
  return categoryList.find(category => category.id === categoryId);
}

function normalizeType(type) {
  const id = normalizeText(type?.id).toLocaleLowerCase("en");
  const title = normalizeText(type?.title);
  const titleEn = normalizeText(type?.titleEn);
  const detailLabel = normalizeText(type?.details?.detailLabel);
  const unitOptions = Array.isArray(type?.details?.unitOptions)
    ? [...new Set(type.details.unitOptions.map(normalizeText).filter(Boolean))]
    : [];

  if (!id) throw new InventoryModelError("inventory/type-id-required");
  if (id.includes("/")) throw new InventoryModelError("inventory/type-id-invalid");
  if (!title) throw new InventoryModelError("inventory/type-title-required");
  if (!detailLabel) throw new InventoryModelError("inventory/type-detail-label-required");
  if (unitOptions.length === 0) throw new InventoryModelError("inventory/type-units-required");

  return { id, title, titleEn, details: { detailLabel, unitOptions }, count: 0 };
}

function validateInventoryItem(item, typeList) {
  const name = normalizeText(item?.name);
  const categoryId = normalizeText(item?.categoryId);
  const type = normalizeText(item?.type);
  const unit = normalizeText(item?.unit);
  const category = findCategory(typeList, categoryId);

  if (!name) throw new InventoryModelError("inventory/item-name-required");
  if (name.length > 120) throw new InventoryModelError("inventory/item-name-too-long");
  if (!category) throw new InventoryModelError("inventory/type-not-found");
  if (!type) throw new InventoryModelError("inventory/item-type-required");
  if (type.length > 120) throw new InventoryModelError("inventory/item-type-too-long");
  if (name.includes("__") || type.includes("__")) {
    throw new InventoryModelError("inventory/item-key-separator-not-allowed");
  }
  if (name.includes("/") || type.includes("/")) {
    throw new InventoryModelError("inventory/item-key-invalid");
  }

  const quantity = Number(item?.quantity);
  const cost = Number(item?.cost);
  if (item?.quantity === "" || item?.quantity == null || !Number.isFinite(quantity) || quantity < 0) {
    throw new InventoryModelError("inventory/invalid-quantity");
  }
  if (item?.cost === "" || item?.cost == null || !Number.isFinite(cost) || cost < 0) {
    throw new InventoryModelError("inventory/invalid-cost");
  }

  const allowedUnits = category.details?.unitOptions;
  if (unit && Array.isArray(allowedUnits) && !allowedUnits.includes(unit)) {
    throw new InventoryModelError("inventory/unit-not-allowed");
  }
  if (!unit && Array.isArray(allowedUnits) && allowedUnits.length > 0) {
    throw new InventoryModelError("inventory/unit-required");
  }

  return { ...item, name, categoryId, type, quantity, unit, cost };
}

export function createInventoryItem(item, typeList = emptyCategoryList) {
  return validateInventoryItem(item, typeList);
}

export function createInventoryItemId(item) {
  const name = normalizeText(item?.name);
  const type = normalizeText(item?.type);
  if (!name || !type) throw new InventoryModelError("inventory/item-key-fields-required");
  if (name.includes("__") || type.includes("__")) {
    throw new InventoryModelError("inventory/item-key-separator-not-allowed");
  }
  if (name.includes("/") || type.includes("/")) {
    throw new InventoryModelError("inventory/item-key-invalid");
  }
  return `${name}__${type}`;
}

export function updateInventoryItem(items, itemId, updates = {}, typeList = emptyCategoryList) {
  const index = items.findIndex(item => item.id === itemId);
  if (index === -1) throw new InventoryModelError("inventory/item-not-found");

  const updatedItem = validateInventoryItem({ ...items[index], ...updates, id: itemId }, typeList);
  return items.map((item, itemIndex) => itemIndex === index ? updatedItem : item);
}

export function deleteInventoryItem(items, itemId) {
  if (!items.some(item => item.id === itemId)) {
    throw new InventoryModelError("inventory/item-not-found");
  }
  return items.filter(item => item.id !== itemId);
}

export function adjustInventoryQuantity(items, itemId, amount, typeList = emptyCategoryList) {
  const currentItem = items.find(item => item.id === itemId);
  if (!currentItem) throw new InventoryModelError("inventory/item-not-found");

  const adjustment = Number(amount);
  if (!Number.isFinite(adjustment) || adjustment === 0) {
    throw new InventoryModelError("inventory/invalid-quantity-adjustment");
  }

  return updateInventoryItem(items, itemId, {
    quantity: Number(currentItem.quantity) + adjustment
  }, typeList);
}

export function addInventoryType(typeList, type) {
  const normalizedType = normalizeType(type);
  const normalizedId = normalizedType.id.toLocaleLowerCase("en");
  if (typeList.some(existingType => existingType.id.toLocaleLowerCase("en") === normalizedId)) {
    throw new InventoryModelError("inventory/type-already-exists");
  }
  return [...typeList, normalizedType];
}

export function updateInventoryType(typeList, typeId, updates = {}, items = []) {
  const index = typeList.findIndex(type => type.id === typeId);
  if (index === -1) throw new InventoryModelError("inventory/type-not-found");

  const updatedType = normalizeType({
    ...typeList[index],
    ...updates,
    id: typeId,
    details: { ...typeList[index].details, ...updates.details }
  });
  const allowedUnits = new Set(updatedType.details.unitOptions);
  const invalidExistingItem = items.some(item =>
    item.categoryId === typeId && item.unit && !allowedUnits.has(item.unit)
  );
  if (invalidExistingItem) {
    throw new InventoryModelError("inventory/type-units-used-by-items");
  }

  return typeList.map((type, typeIndex) => typeIndex === index ? updatedType : type);
}

export function deleteInventoryType(typeList, typeId, items = []) {
  if (!typeList.some(type => type.id === typeId)) {
    throw new InventoryModelError("inventory/type-not-found");
  }
  if (items.some(item => item.categoryId === typeId)) {
    throw new InventoryModelError("inventory/type-in-use");
  }
  return typeList.filter(type => type.id !== typeId);
}

export function filterCategories(categoryList, searchTerm) {
  const normalizedSearch = normalizeArabicSearch(searchTerm);
  return categoryList.filter(category =>
    [category.title, category.titleEn]
      .filter(Boolean)
      .some(value => normalizeArabicSearch(value).includes(normalizedSearch))
  );
}

export function formatCategoryCount(count) {
  if (count === 0) return "لا توجد فئات";
  if (count === 1) return "فئة واحدة";
  if (count === 2) return "فئتان";
  return count <= 10 ? `${count} فئات` : `${count} فئة`;
}

export function getCategoryCounts(items, categoryList = emptyCategoryList) {
  const countByCategoryId = new Map();
  for (const item of items) {
    countByCategoryId.set(item.categoryId, (countByCategoryId.get(item.categoryId) ?? 0) + 1);
  }
  return categoryList.map(category => ({
    ...category,
    count: countByCategoryId.get(category.id) ?? 0
  }));
}

export function filterInventoryItems(items, searchTerm, categoryList = emptyCategoryList) {
  const normalizedSearch = normalizeArabicSearch(searchTerm);
  const categoryById = new Map(categoryList.map(category => [category.id, category]));

  return items.filter(item => {
    const category = categoryById.get(item.categoryId);
    return [item.name, item.type, category?.title, category?.titleEn]
      .filter(Boolean)
      .some(value => normalizeArabicSearch(value).includes(normalizedSearch));
  });
}

export function getItemsByCategory(items, categoryId) {
  return items.filter(item => item.categoryId === categoryId);
}
