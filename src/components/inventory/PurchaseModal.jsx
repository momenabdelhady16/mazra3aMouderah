import { useId, useState } from "react";
import { useNavigate } from "react-router";
import { usePermissions } from "../../contexts/PermissionsContext";
import {
  IDENTITY_FIELD_LABELS,
  MAX_INVENTORY_NUMBER,
  UNIT_LABELS,
  formatItemLabel,
  inventoryCategoryConfig,
  inventoryCategorySchemas
} from "../../models/inventoryModel";
import {
  addQty,
  calcMovementTotal,
  cleanDisplayText,
  isValidUnitStep
} from "../../models/inventoryValidation";
import { createItem, restockItem } from "../../services/inventoryCommands";
import Button from "../ui/Button";
import Input from "../ui/Input";
import Modal from "../ui/Modal";
import Select from "../ui/Select";
import { useToast } from "../ui/Toast";

const ERROR_MESSAGES = {
  "inventory/type-not-found": "Choose a valid inventory category.",
  "inventory/unit-required": "Select a unit.",
  "inventory/unit-not-allowed": "That unit is not allowed for this category.",
  "inventory/invalid-quantity": "Enter a quantity greater than 0, up to 1,000,000,000.",
  "inventory/invalid-minimum-quantity": "Enter a minimum quantity between 0 and 1,000,000,000.",
  "inventory/invalid-cost": "Enter a unit cost between 0 and 1,000,000,000.",
  "inventory/movement-total-out-of-range": "Quantity × unit cost is too large.",
  "inventory/item-key-fields-required": "Complete every identity field.",
  "inventory/item-key-invalid": "One of the identity fields is too long.",
  "inventory/item-not-found": "This item no longer exists.",
  "inventory/restock-above-minimum":
    "Restock is only allowed when stock is at or below its minimum.",
  "inventory/concurrency-conflict":
    "Stock changed while this dialog was open. Review the latest values and confirm again.",
  "inventory/auth-required": "Your session expired. Sign in again.",
  "inventory/user-not-found": "Your account is not authorized to write inventory.",
  "inventory/user-disabled": "Your account is disabled.",
  "inventory/user-profile-invalid": "Your account profile is incomplete.",
  "inventory/expected-last-event-id-required": "Refresh the item and try again."
};

function resolveErrorMessage(error) {
  const code = error?.code;
  if (typeof code === "string" && ERROR_MESSAGES[code]) return ERROR_MESSAGES[code];
  if (code === "permission-denied") return "You do not have permission to purchase items.";
  if (code === "unavailable" || code === "network-request-failed") {
    return "Network error. Check your connection and try again.";
  }
  return "Something went wrong. Please try again.";
}

function parseNumber(raw) {
  if (raw === "" || raw == null) return Number.NaN;
  return Number(raw);
}

function formatNumber(value, maximumFractionDigits = 2) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return "0";
  return numeric.toLocaleString("en-EG", { maximumFractionDigits });
}

function stepFor(unit) {
  return UNIT_LABELS[unit]?.step ?? 0.01;
}

function safeCalcMovementTotal(quantity, unitCost) {
  if (!Number.isFinite(quantity) || !Number.isFinite(unitCost)) return null;
  try {
    const total = calcMovementTotal(quantity, unitCost);
    if (!Number.isFinite(total) || total > MAX_INVENTORY_NUMBER) return null;
    return total;
  } catch {
    return null;
  }
}

function safeAddQty(a, b) {
  if (!Number.isFinite(Number(a)) || !Number.isFinite(Number(b))) return null;
  try {
    const sum = addQty(Number(a), Number(b));
    if (!Number.isFinite(sum) || sum > MAX_INVENTORY_NUMBER) return null;
    return sum;
  } catch {
    return null;
  }
}

function validatePurchase({
  categoryId,
  identity,
  unit,
  quantity,
  cost,
  minimumQuantity,
  schema
}) {
  const errors = {};

  if (!schema) {
    errors.category = "Choose a category.";
    return { errors };
  }

  for (const field of schema.identityFields) {
    const value = cleanDisplayText(identity[field]);
    if (!value) errors[field] = `${IDENTITY_FIELD_LABELS[field] ?? field} is required.`;
    else if (value.length > 120) errors[field] = "Keep this under 120 characters.";
  }

  if (!unit || !schema.allowedUnits.includes(unit)) {
    errors.unit = "Select an allowed unit.";
  }

  const step = stepFor(unit);
  if (!Number.isFinite(quantity) || quantity <= 0 || quantity > MAX_INVENTORY_NUMBER) {
    errors.quantity = "Enter a quantity greater than 0.";
  } else if (!isValidUnitStep(quantity, unit)) {
    errors.quantity = `Use increments of ${step} ${UNIT_LABELS[unit]?.short ?? ""}.`;
  }

  if (!Number.isFinite(cost) || cost < 0 || cost > MAX_INVENTORY_NUMBER) {
    errors.cost = "Enter a unit cost between 0 and 1,000,000,000.";
  } else if (!isValidUnitStep(cost, "cost")) {
    errors.cost = "Use up to 2 decimal places.";
  }

  if (
    !Number.isFinite(minimumQuantity)
    || minimumQuantity < 0
    || minimumQuantity > MAX_INVENTORY_NUMBER
  ) {
    errors.minimumQuantity = "Enter a minimum quantity between 0 and 1,000,000,000.";
  } else if (!isValidUnitStep(minimumQuantity, unit)) {
    errors.minimumQuantity = `Use increments of ${step} ${UNIT_LABELS[unit]?.short ?? ""}.`;
  }

  if (Object.keys(errors).length === 0) {
    const movementTotal = safeCalcMovementTotal(quantity, cost);
    if (movementTotal === null) {
      errors.cost = "Quantity × unit cost is too large.";
    }
  }

  return { errors };
}

export default function PurchaseModal({
  isOpen,
  onClose,
  onSuccess,
  initialCategoryId = "",
  initialGroupValue = ""
}) {
  const initialSchema = inventoryCategoryConfig[initialCategoryId] ?? null;
  const { can } = usePermissions();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const formId = useId();

  const canViewCost = can("viewCost");
  const canRestock = can("restock");

  const [categoryId, setCategoryId] = useState(initialSchema?.id ?? "");
  const [identity, setIdentity] = useState(() => {
    if (initialSchema && initialGroupValue) {
      return { [initialSchema.groupField]: initialGroupValue };
    }
    return {};
  });
  const [unit, setUnit] = useState(
    initialSchema?.allowedUnits.length === 1 ? initialSchema.allowedUnits[0] : ""
  );
  const [quantityRaw, setQuantityRaw] = useState("");
  const [costRaw, setCostRaw] = useState("");
  const [minimumQuantityRaw, setMinimumQuantityRaw] = useState("0");
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [duplicate, setDuplicate] = useState(null);
  const [isSaving, setIsSaving] = useState(false);

  const schema = inventoryCategoryConfig[categoryId] ?? null;
  const quantity = parseNumber(quantityRaw);
  const cost = parseNumber(costRaw);
  const minimumQuantity = parseNumber(minimumQuantityRaw);
  const movementTotal = safeCalcMovementTotal(quantity, cost);
  const movementTotalValid = movementTotal !== null;

  const categoryOptions = inventoryCategorySchemas.map((category) => ({
    value: category.id,
    label: category.title
  }));

  const unitOptions = (schema?.allowedUnits ?? []).map((value) => ({
    value,
    label: `${UNIT_LABELS[value]?.short ?? value} (${UNIT_LABELS[value]?.plural ?? value})`
  }));

  const handleCategoryChange = (event) => {
    const nextId = event.target.value;
    const nextSchema = inventoryCategoryConfig[nextId] ?? null;
    setCategoryId(nextId);
    setIdentity(
      nextSchema && nextId === initialCategoryId && initialGroupValue
        ? { [nextSchema.groupField]: initialGroupValue }
        : {}
    );
    setUnit(nextSchema?.allowedUnits.length === 1 ? nextSchema.allowedUnits[0] : "");
    setQuantityRaw("");
    setCostRaw("");
    setMinimumQuantityRaw("0");
    setErrors({});
    setFormError("");
    setDuplicate(null);
  };

  const handleIdentityChange = (field, value) => {
    setIdentity((previous) => ({ ...previous, [field]: value }));
  };

  const buildValidation = () =>
    validatePurchase({
      categoryId,
      identity,
      unit,
      quantity,
      cost,
      minimumQuantity,
      schema
    });

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!schema) return;

    const { errors: nextErrors } = buildValidation();
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    setFormError("");
    setIsSaving(true);

    try {
      const result = await createItem({
        category: categoryId,
        identity,
        unit,
        quantity,
        cost,
        minimumQuantity
      });

      showToast({
        tone: "success",
        title: "Item purchased",
        description: `${formatItemLabel(categoryId, identity)} was added to inventory.`
      });
      onSuccess?.({
        action: "purchase",
        itemId: result.itemId,
        groupValue: result.groupValue
      });
      onClose();
    } catch (error) {
      if (error?.code === "inventory/item-already-exists" && error.details?.existingItem) {
        const existingItem = error.details.existingItem;
        if (existingItem.quantity > existingItem.minimumQuantity) {
          showToast({
            tone: "warning",
            title: "Item already exists",
            description:
              "This item is already above its minimum threshold, so a combined restock is blocked. Opening the existing item."
          });
          onClose();
          const group = existingItem[schema.groupField];
          navigate(`/category/${categoryId}?group=${encodeURIComponent(group ?? "")}`);
        } else {
          setDuplicate({ existingItem });
          setFormError("");
        }
      } else {
        setFormError(resolveErrorMessage(error));
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmRestock = async () => {
    if (!duplicate?.existingItem || !schema) return;

    const { errors: nextErrors } = buildValidation();
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    const existingItem = duplicate.existingItem;
    if (existingItem.unit !== unit) return;

    const combinedQuantity = safeAddQty(existingItem.quantity, quantity);
    if (combinedQuantity === null) {
      setFormError("New stock would exceed the maximum allowed quantity.");
      return;
    }

    setErrors({});
    setFormError("");
    setIsSaving(true);

    try {
      const result = await restockItem({
        category: categoryId,
        itemId: existingItem.id,
        quantityToAdd: quantity,
        unitCost: cost,
        expectedLastEventId: existingItem.lastEventId
      });

      const merged = {
        ...existingItem,
        quantity: result.quantity,
        cost
      };
      showToast({
        tone: "success",
        title: "Duplicate restock confirmed",
        description: `${formatItemLabel(categoryId, merged)} was restocked.`
      });
      onSuccess?.({
        action: "restock",
        item: merged,
        groupValue: merged[schema.groupField]
      });
      onClose();
    } catch (error) {
      if (error?.code === "inventory/concurrency-conflict" && error.details?.liveItem) {
        setDuplicate({ existingItem: error.details.liveItem });
        setFormError(
          "Stock changed while this dialog was open. Review the latest values and confirm again."
        );
      } else {
        setFormError(resolveErrorMessage(error));
      }
    } finally {
      setIsSaving(false);
    }
  };

  const closeAndOpenExisting = () => {
    if (!duplicate?.existingItem || !schema) return;
    const group = duplicate.existingItem[schema.groupField];
    onClose();
    navigate(`/category/${categoryId}?group=${encodeURIComponent(group ?? "")}`);
  };

  if (!can("create")) return null;

  if (duplicate) {
    const existingItem = duplicate.existingItem;
    const unitMatches = existingItem.unit === unit;
    const isBlockedByMinimum = existingItem.quantity > existingItem.minimumQuantity;
    const combinedQuantity = safeAddQty(existingItem.quantity, quantity);
    const isCombinedOverflow = combinedQuantity === null;
    const canConfirm = unitMatches && canRestock && !isBlockedByMinimum && !isCombinedOverflow;

    return (
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        isSaving={isSaving}
        title="Item Already Exists"
        description="This item is already recorded. Review the existing stock before continuing."
        footer={
          <>
            <Button variant="secondary" onClick={onClose} disabled={isSaving}>
              Cancel
            </Button>
            {canConfirm ? (
              <Button onClick={handleConfirmRestock} isLoading={isSaving}>
                Confirm Restock
              </Button>
            ) : (
              <Button variant="secondary" onClick={closeAndOpenExisting} disabled={isSaving}>
                View Existing Item
              </Button>
            )}
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-[12px] border border-line bg-surface p-4 text-[13px]">
            <div>
              <dt className="text-muted">Existing balance</dt>
              <dd className="font-extrabold tabular-nums text-ink">
                {formatNumber(existingItem.quantity)} {UNIT_LABELS[existingItem.unit]?.short ?? ""}
              </dd>
            </div>
            <div>
              <dt className="text-muted">Unit</dt>
              <dd className="font-extrabold text-ink">
                {UNIT_LABELS[existingItem.unit]?.plural ?? existingItem.unit}
              </dd>
            </div>
            <div>
              <dt className="text-muted">Minimum threshold</dt>
              <dd className="font-extrabold tabular-nums text-ink">
                {formatNumber(existingItem.minimumQuantity)}{" "}
                {UNIT_LABELS[existingItem.unit]?.short ?? ""}
              </dd>
            </div>
            {canViewCost ? (
              <div>
                <dt className="text-muted">Existing unit cost</dt>
                <dd className="font-extrabold tabular-nums text-ink">
                  {formatNumber(existingItem.cost)} EGP
                </dd>
              </div>
            ) : null}
          </dl>

          {formError ? (
            <p
              role="alert"
              className="rounded-[10px] border border-danger/40 bg-dangerSoft px-3 py-2 text-[13px] font-semibold text-danger"
            >
              {formError}
            </p>
          ) : null}

          {!unitMatches ? (
            <p
              role="alert"
              className="rounded-[10px] border border-danger/40 bg-dangerSoft px-3 py-2 text-[13px] text-danger"
            >
              The existing item is recorded in{" "}
              <strong>{UNIT_LABELS[existingItem.unit]?.plural ?? existingItem.unit}</strong>, but you
              entered <strong>{UNIT_LABELS[unit]?.plural ?? unit}</strong>. A combined restock is not
              possible across units. Open the existing item instead.
            </p>
          ) : isBlockedByMinimum ? (
            <p
              role="alert"
              className="rounded-[10px] border border-[#eab308]/60 bg-[#fef9c3] px-3 py-2 text-[13px] text-[#7a5c00]"
            >
              The existing balance is above its minimum threshold, so restock is blocked. Open the
              existing item to dispense or edit it.
            </p>
          ) : !canRestock ? (
            <p
              role="alert"
              className="rounded-[10px] border border-[#eab308]/60 bg-[#fef9c3] px-3 py-2 text-[13px] text-[#7a5c00]"
            >
              You do not have restock permission. Open the existing item to review it.
            </p>
          ) : isCombinedOverflow ? (
            <p
              role="alert"
              className="rounded-[10px] border border-danger/40 bg-dangerSoft px-3 py-2 text-[13px] text-danger"
            >
              New stock would exceed the maximum allowed quantity. Enter a smaller quantity or open
              the existing item.
            </p>
          ) : (
            <dl className="grid grid-cols-1 gap-2 rounded-[12px] border border-line bg-surface-raised p-4 text-[13px] sm:grid-cols-3">
              <div>
                <dt className="text-muted">New quantity</dt>
                <dd className="font-extrabold tabular-nums text-ink">
                  {formatNumber(combinedQuantity)}{" "}
                  {UNIT_LABELS[existingItem.unit]?.short ?? ""}
                </dd>
              </div>
              <div>
                <dt className="text-muted">New latest unit cost</dt>
                <dd className="font-extrabold tabular-nums text-ink">
                  {canViewCost ? `${formatNumber(cost)} EGP` : "Hidden"}
                </dd>
              </div>
              <div>
                <dt className="text-muted">Movement total</dt>
                <dd className="font-extrabold tabular-nums text-ink">
                  {canViewCost
                    ? movementTotalValid
                      ? `${formatNumber(movementTotal)} EGP`
                      : "—"
                    : "Hidden"}
                </dd>
              </div>
            </dl>
          )}
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      isSaving={isSaving}
      title="Purchase Item"
      description="Record a new inventory item with its opening balance."
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={isSaving}>
            Cancel
          </Button>
          <Button type="submit" form={formId} isLoading={isSaving} disabled={isSaving}>
            Add Item
          </Button>
        </>
      }
    >
      <form
        id={formId}
        noValidate
        onSubmit={handleSubmit}
        className="flex flex-col gap-4"
      >
        {formError ? (
          <p
            role="alert"
            className="rounded-[10px] border border-danger/40 bg-dangerSoft px-3 py-2 text-[13px] font-semibold text-danger"
          >
            {formError}
          </p>
        ) : null}

        <Select
          label="Category"
          required
          value={categoryId}
          onChange={handleCategoryChange}
          options={categoryOptions}
          placeholder="Select a category"
          error={errors.category}
          disabled={isSaving}
        />

        {schema ? (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {schema.identityFields.map((field) => (
                <Input
                  key={field}
                  label={IDENTITY_FIELD_LABELS[field] ?? field}
                  required
                  value={identity[field] ?? ""}
                  onChange={(event) => handleIdentityChange(field, event.target.value)}
                  maxLength={120}
                  error={errors[field]}
                  disabled={isSaving}
                />
              ))}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Select
                label="Unit"
                required
                value={unit}
                onChange={(event) => setUnit(event.target.value)}
                options={unitOptions}
                placeholder="Select a unit"
                disabled={schema.allowedUnits.length === 1 || isSaving}
                error={errors.unit}
              />
              <Input
                label="Quantity"
                type="number"
                inputMode="decimal"
                min="0"
                step={stepFor(unit)}
                required
                value={quantityRaw}
                onChange={(event) => setQuantityRaw(event.target.value)}
                error={errors.quantity}
                disabled={isSaving}
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Input
                label="Unit Cost (EGP)"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                required
                value={costRaw}
                onChange={(event) => setCostRaw(event.target.value)}
                error={errors.cost}
                disabled={isSaving}
              />
              <Input
                label="Minimum Quantity"
                type="number"
                inputMode="decimal"
                min="0"
                step={stepFor(unit)}
                required
                value={minimumQuantityRaw}
                onChange={(event) => setMinimumQuantityRaw(event.target.value)}
                error={errors.minimumQuantity}
                disabled={isSaving}
              />
            </div>

            {canViewCost ? (
              <p className="text-[12px] text-muted tabular-nums">
                Movement total:{" "}
                <span className="font-bold text-ink">
                  {movementTotalValid ? `${formatNumber(movementTotal)} EGP` : "—"}
                </span>
              </p>
            ) : null}
          </>
        ) : null}
      </form>
    </Modal>
  );
}
