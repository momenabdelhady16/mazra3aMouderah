import { useId, useState } from "react";
import { usePermissions } from "../../contexts/PermissionsContext";
import {
  MAX_INVENTORY_NUMBER,
  UNIT_LABELS,
  formatItemLabel
} from "../../models/inventoryModel";
import {
  addQty,
  calcMovementTotal,
  isValidUnitStep
} from "../../models/inventoryValidation";
import { restockItem } from "../../services/inventoryCommands";
import Button from "../ui/Button";
import Input from "../ui/Input";
import Modal from "../ui/Modal";
import { useToast } from "../ui/Toast";

const ERROR_MESSAGES = {
  "inventory/item-not-found": "This item no longer exists.",
  "inventory/restock-above-minimum":
    "Restock is only allowed when stock is at or below its minimum.",
  "inventory/invalid-quantity": "Enter a quantity greater than 0.",
  "inventory/invalid-cost": "Enter a valid unit cost.",
  "inventory/movement-total-out-of-range": "Quantity × unit cost is too large.",
  "inventory/concurrency-conflict":
    "Stock changed while this dialog was open. Review the latest values and confirm again.",
  "inventory/auth-required": "Your session expired. Sign in again.",
  "inventory/user-not-found": "Your account is not authorized to write inventory.",
  "inventory/user-disabled": "Your account is disabled.",
  "inventory/user-profile-invalid": "Your account profile is incomplete."
};

function resolveErrorMessage(error) {
  const code = error?.code;
  if (typeof code === "string" && ERROR_MESSAGES[code]) return ERROR_MESSAGES[code];
  if (code === "permission-denied") return "You do not have permission to restock.";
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

export default function RestockModal({ isOpen, onClose, onSuccess, item, schema }) {
  const { can } = usePermissions();
  const { showToast } = useToast();
  const formId = useId();

  const canViewCost = can("viewCost");

  const [liveItem, setLiveItem] = useState(item);
  const [quantityRaw, setQuantityRaw] = useState("");
  const [unitCostRaw, setUnitCostRaw] = useState(
    canViewCost ? String(item?.cost ?? "") : ""
  );
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [conflictWarning, setConflictWarning] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const quantityToAdd = parseNumber(quantityRaw);
  const unitCost = parseNumber(unitCostRaw);
  const step = stepFor(liveItem.unit);
  const isAboveMinimum = liveItem.quantity > liveItem.minimumQuantity;

  const newQuantity = safeAddQty(liveItem.quantity, quantityToAdd);
  const movementTotal = safeCalcMovementTotal(quantityToAdd, unitCost);

  const validate = () => {
    const nextErrors = {};

    if (!Number.isFinite(quantityToAdd) || quantityToAdd <= 0) {
      nextErrors.quantity = "Enter a quantity greater than 0.";
    } else if (quantityToAdd > MAX_INVENTORY_NUMBER) {
      nextErrors.quantity = "Quantity is too large.";
    } else if (!isValidUnitStep(quantityToAdd, liveItem.unit)) {
      nextErrors.quantity = `Use increments of ${step} ${UNIT_LABELS[liveItem.unit]?.short ?? ""}.`;
    }

    if (!Number.isFinite(unitCost) || unitCost < 0 || unitCost > MAX_INVENTORY_NUMBER) {
      nextErrors.unitCost = "Enter a unit cost between 0 and 1,000,000,000.";
    } else if (!isValidUnitStep(unitCost, "cost")) {
      nextErrors.unitCost = "Use up to 2 decimal places.";
    }

    if (
      Object.keys(nextErrors).length === 0
      && (!Number.isFinite(newQuantity) || newQuantity > MAX_INVENTORY_NUMBER)
    ) {
      nextErrors.quantity = "New stock would exceed the maximum allowed quantity.";
    }

    if (
      Object.keys(nextErrors).length === 0
      && (!Number.isFinite(movementTotal) || movementTotal > MAX_INVENTORY_NUMBER)
    ) {
      nextErrors.unitCost = "Quantity × unit cost is too large.";
    }

    return nextErrors;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (isAboveMinimum) return;

    const nextErrors = validate();
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    setFormError("");
    setIsSaving(true);

    try {
      const result = await restockItem({
        category: schema.id,
        itemId: liveItem.id,
        quantityToAdd,
        unitCost,
        expectedLastEventId: liveItem.lastEventId
      });

      const merged = {
        ...liveItem,
        quantity: result.quantity,
        cost: unitCost
      };
      showToast({
        tone: "success",
        title: "Item restocked",
        description: `${formatItemLabel(schema.id, merged)} now holds ${formatNumber(
          result.quantity
        )} ${UNIT_LABELS[liveItem.unit]?.short ?? ""}.`
      });
      onSuccess?.({ action: "restock", item: merged });
      onClose();
    } catch (error) {
      if (error?.code === "inventory/concurrency-conflict" && error.details?.liveItem) {
        const live = error.details.liveItem;
        setLiveItem(live);
        setConflictWarning(
          "Stock changed while this dialog was open. Review the latest values and confirm again."
        );
        setErrors({});
      } else {
        setFormError(resolveErrorMessage(error));
      }
    } finally {
      setIsSaving(false);
    }
  };

  if (!can("restock")) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      isSaving={isSaving}
      title="Restock Item"
      description="Add stock to an item that is at or below its minimum threshold."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={isSaving}>
            Cancel
          </Button>
          <Button
            type="submit"
            form={formId}
            isLoading={isSaving}
            disabled={isAboveMinimum || isSaving}
            title={
              isAboveMinimum
                ? "Restock is only available when stock is at or below minimum"
                : undefined
            }
          >
            Restock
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
        <div className="rounded-[12px] border border-line bg-surface p-4">
          <p className="text-[15px] font-extrabold text-ink">
            {formatItemLabel(schema.id, liveItem)}
          </p>
          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-[13px]">
            <div>
              <dt className="text-muted">Current stock</dt>
              <dd className="font-extrabold tabular-nums text-ink">
                {formatNumber(liveItem.quantity)} {UNIT_LABELS[liveItem.unit]?.short ?? ""}
              </dd>
            </div>
            <div>
              <dt className="text-muted">Locked unit</dt>
              <dd className="font-extrabold text-ink">
                {UNIT_LABELS[liveItem.unit]?.plural ?? liveItem.unit}
              </dd>
            </div>
            <div>
              <dt className="text-muted">Minimum threshold</dt>
              <dd className="font-extrabold tabular-nums text-ink">
                {formatNumber(liveItem.minimumQuantity)}{" "}
                {UNIT_LABELS[liveItem.unit]?.short ?? ""}
              </dd>
            </div>
            {canViewCost ? (
              <div>
                <dt className="text-muted">Current unit cost</dt>
                <dd className="font-extrabold tabular-nums text-ink">
                  {formatNumber(liveItem.cost)} EGP
                </dd>
              </div>
            ) : null}
          </dl>
        </div>

        {isAboveMinimum ? (
          <p
            role="alert"
            className="rounded-[10px] border border-[#eab308]/60 bg-[#fef9c3] px-3 py-2 text-[13px] text-[#7a5c00]"
          >
            Current stock is above the minimum threshold, so restock is blocked. Dispense stock or
            use Edit instead.
          </p>
        ) : null}

        {conflictWarning ? (
          <p
            role="alert"
            className="rounded-[10px] border border-[#eab308]/60 bg-[#fef9c3] px-3 py-2 text-[13px] text-[#7a5c00]"
          >
            {conflictWarning}
          </p>
        ) : null}

        {formError ? (
          <p
            role="alert"
            className="rounded-[10px] border border-danger/40 bg-dangerSoft px-3 py-2 text-[13px] font-semibold text-danger"
          >
            {formError}
          </p>
        ) : null}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Input
            label="Quantity to Add"
            type="number"
            inputMode="decimal"
            min="0"
            step={step}
            required
            value={quantityRaw}
            onChange={(event) => setQuantityRaw(event.target.value)}
            error={errors.quantity}
            disabled={isAboveMinimum || isSaving}
          />
          <Input
            label="Unit Cost (EGP)"
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            required
            value={unitCostRaw}
            onChange={(event) => setUnitCostRaw(event.target.value)}
            error={errors.unitCost}
            disabled={isAboveMinimum || isSaving}
            hint={canViewCost ? undefined : "Enter the current unit cost."}
          />
        </div>

        <dl className="grid grid-cols-1 gap-2 rounded-[12px] border border-line bg-surface-raised p-4 text-[13px] sm:grid-cols-2">
          <div>
            <dt className="text-muted">New quantity</dt>
            <dd className="font-extrabold tabular-nums text-ink">
              {newQuantity === null ? "—" : formatNumber(newQuantity)}{" "}
              {UNIT_LABELS[liveItem.unit]?.short ?? ""}
            </dd>
          </div>
          {canViewCost ? (
            <div>
              <dt className="text-muted">Movement total</dt>
              <dd className="font-extrabold tabular-nums text-ink">
                {Number.isFinite(movementTotal) ? `${formatNumber(movementTotal)} EGP` : "—"}
              </dd>
            </div>
          ) : null}
        </dl>
      </form>
    </Modal>
  );
}
