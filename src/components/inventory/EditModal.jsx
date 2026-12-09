import { useId, useState } from "react";
import { usePermissions } from "../../contexts/PermissionsContext";
import {
  MAX_INVENTORY_NUMBER,
  UNIT_LABELS,
  formatItemLabel
} from "../../models/inventoryModel";
import {
  cleanDisplayText,
  isValidUnitStep
} from "../../models/inventoryValidation";
import { editItem } from "../../services/inventoryCommands";
import Button from "../ui/Button";
import Input from "../ui/Input";
import Modal from "../ui/Modal";
import Select from "../ui/Select";
import { useToast } from "../ui/Toast";

const ERROR_MESSAGES = {
  "inventory/item-not-found": "This item no longer exists.",
  "inventory/unit-not-allowed": "That unit is not allowed for this category.",
  "inventory/invalid-quantity": "Enter a quantity between 0 and 1,000,000,000.",
  "inventory/invalid-minimum-quantity":
    "Enter a minimum quantity between 0 and 1,000,000,000.",
  "inventory/invalid-cost": "Enter a unit cost between 0 and 1,000,000,000.",
  "inventory/invalid-reason": "Enter a reason between 1 and 500 characters.",
  "inventory/no-change": "Change at least one field before saving.",
  "inventory/concurrency-conflict":
    "Stock changed while this dialog was open. Review the latest values and save again.",
  "inventory/auth-required": "Your session expired. Sign in again.",
  "inventory/user-not-found": "Your account is not authorized to edit inventory.",
  "inventory/user-disabled": "Your account is disabled.",
  "inventory/user-profile-invalid": "Your account profile is incomplete."
};

function resolveErrorMessage(error) {
  const code = error?.code;
  if (typeof code === "string" && ERROR_MESSAGES[code]) return ERROR_MESSAGES[code];
  if (code === "permission-denied") return "You do not have permission to edit items.";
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

export default function EditModal({ isOpen, onClose, onSuccess, item, schema }) {
  const { can } = usePermissions();
  const { showToast } = useToast();
  const formId = useId();

  const canViewCost = can("viewCost");

  const [liveItem, setLiveItem] = useState(item);
  const [quantityRaw, setQuantityRaw] = useState(String(item.quantity ?? ""));
  const [costRaw, setCostRaw] = useState(canViewCost ? String(item.cost ?? "") : "");
  const [minimumQuantityRaw, setMinimumQuantityRaw] = useState(
    String(item.minimumQuantity ?? "")
  );
  const [unit, setUnit] = useState(item.unit);
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [conflictWarning, setConflictWarning] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const quantity = parseNumber(quantityRaw);
  const parsedCost = parseNumber(costRaw);
  const hasProvidedCost = costRaw.trim() !== "";
  const cost = !canViewCost && !hasProvidedCost ? Number(liveItem.cost) : parsedCost;
  const minimumQuantity = parseNumber(minimumQuantityRaw);
  const step = stepFor(unit);

  const hasChanges =
    unit !== liveItem.unit
    || quantity !== Number(liveItem.quantity)
    || cost !== Number(liveItem.cost)
    || minimumQuantity !== Number(liveItem.minimumQuantity);

  const validate = () => {
    const nextErrors = {};

    if (!schema.allowedUnits.includes(unit)) {
      nextErrors.unit = "Select an allowed unit.";
    }

    if (!Number.isFinite(quantity) || quantity < 0 || quantity > MAX_INVENTORY_NUMBER) {
      nextErrors.quantity = "Enter a quantity between 0 and 1,000,000,000.";
    } else if (!isValidUnitStep(quantity, unit)) {
      nextErrors.quantity = `Use increments of ${step} ${UNIT_LABELS[unit]?.short ?? ""}.`;
    }

    if (canViewCost || hasProvidedCost) {
      if (!Number.isFinite(cost) || cost < 0 || cost > MAX_INVENTORY_NUMBER) {
        nextErrors.cost = "Enter a unit cost between 0 and 1,000,000,000.";
      } else if (!isValidUnitStep(cost, "cost")) {
        nextErrors.cost = "Use up to 2 decimal places.";
      }
    }

    if (
      !Number.isFinite(minimumQuantity)
      || minimumQuantity < 0
      || minimumQuantity > MAX_INVENTORY_NUMBER
    ) {
      nextErrors.minimumQuantity = "Enter a minimum quantity between 0 and 1,000,000,000.";
    } else if (!isValidUnitStep(minimumQuantity, unit)) {
      nextErrors.minimumQuantity = `Use increments of ${step} ${
        UNIT_LABELS[unit]?.short ?? ""
      }.`;
    }

    const cleanedReason = cleanDisplayText(reason);
    if (!cleanedReason || cleanedReason.length > 500) {
      nextErrors.reason = "Enter a reason between 1 and 500 characters.";
    }

    return nextErrors;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    const nextErrors = validate();
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    if (!hasChanges) {
      setErrors({});
      setFormError("No changes to save.");
      return;
    }

    setErrors({});
    setFormError("");
    setIsSaving(true);

    const updates = { quantity, cost, minimumQuantity, unit };

    try {
      await editItem({
        category: schema.id,
        itemId: liveItem.id,
        updates,
        reason,
        expectedLastEventId: liveItem.lastEventId
      });

      const merged = { ...liveItem, ...updates };
      showToast({
        tone: "success",
        title: "Item updated",
        description: `${formatItemLabel(schema.id, merged)} was corrected.`
      });
      onSuccess?.({ action: "edit", item: merged, updates });
      onClose();
    } catch (error) {
      if (error?.code === "inventory/concurrency-conflict" && error.details?.liveItem) {
        const live = error.details.liveItem;
        setLiveItem(live);
        setQuantityRaw(String(live.quantity ?? ""));
        setCostRaw(canViewCost ? String(live.cost ?? "") : "");
        setMinimumQuantityRaw(String(live.minimumQuantity ?? ""));
        setUnit(live.unit);
        setConflictWarning(
          "Stock changed while this dialog was open. The latest values are shown above — review them and save again."
        );
        setErrors({});
      } else {
        setFormError(resolveErrorMessage(error));
      }
    } finally {
      setIsSaving(false);
    }
  };

  if (!can("edit")) return null;

  const unitOptions = schema.allowedUnits.map((value) => ({
    value,
    label: `${UNIT_LABELS[value]?.short ?? value} (${UNIT_LABELS[value]?.plural ?? value})`
  }));

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      isSaving={isSaving}
      title="Edit Item"
      description="Correct the recorded stock, cost, minimum threshold, or unit. A reason is required."
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={isSaving}>
            Cancel
          </Button>
          <Button type="submit" form={formId} isLoading={isSaving} disabled={!hasChanges || isSaving}>
            Save Changes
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
              <dt className="text-muted">Current minimum</dt>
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
            <div>
              <dt className="text-muted">Current unit</dt>
              <dd className="font-extrabold text-ink">
                {UNIT_LABELS[liveItem.unit]?.plural ?? liveItem.unit}
              </dd>
            </div>
          </dl>
        </div>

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
            label="Quantity"
            type="number"
            inputMode="decimal"
            min="0"
            step={step}
            required
            value={quantityRaw}
            onChange={(event) => setQuantityRaw(event.target.value)}
            error={errors.quantity}
            disabled={isSaving}
          />
          <Select
            label="Unit"
            required
            value={unit}
            onChange={(event) => setUnit(event.target.value)}
            options={unitOptions}
            error={errors.unit}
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
            required={canViewCost}
            value={costRaw}
            onChange={(event) => setCostRaw(event.target.value)}
            error={errors.cost}
            hint={canViewCost ? undefined : "Leave blank to keep the current cost."}
            disabled={isSaving}
          />
          <Input
            label="Minimum Quantity"
            type="number"
            inputMode="decimal"
            min="0"
            step={step}
            required
            value={minimumQuantityRaw}
            onChange={(event) => setMinimumQuantityRaw(event.target.value)}
            error={errors.minimumQuantity}
            disabled={isSaving}
          />
        </div>

        <div className="flex w-full flex-col gap-1.5">
          <label htmlFor={`${formId}-reason`} className="text-[12px] font-bold text-ink">
            Reason
            <span className="text-danger" aria-hidden="true">
              {" "}
              *
            </span>
          </label>
          <textarea
            id={`${formId}-reason`}
            required
            maxLength={500}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            disabled={isSaving}
            aria-invalid={errors.reason ? true : undefined}
            aria-describedby={errors.reason ? `${formId}-reason-error` : undefined}
            className={`min-h-[88px] w-full rounded-[9px] border px-3 py-2 text-[15px] text-ink placeholder:text-[#6e7d71] focus-visible:outline-[3px] focus-visible:outline-[#4e8064] focus-visible:outline-offset-[3px] ${
              errors.reason ? "border-danger bg-dangerSoft" : "border-line bg-white"
            }`}
            placeholder="Explain why this correction is needed."
          />
          {errors.reason ? (
            <p
              id={`${formId}-reason-error`}
              role="alert"
              className="text-[12px] font-semibold text-danger"
            >
              {errors.reason}
            </p>
          ) : null}
        </div>

        {!hasChanges ? (
          <p className="text-[12px] text-muted">
            Change at least one field to enable saving.
          </p>
        ) : null}
      </form>
    </Modal>
  );
}
