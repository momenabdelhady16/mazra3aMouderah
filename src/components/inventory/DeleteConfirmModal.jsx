import { useId, useState } from "react";
import { usePermissions } from "../../contexts/PermissionsContext";
import {
  UNIT_LABELS,
  formatItemLabel
} from "../../models/inventoryModel";
import { cleanDisplayText } from "../../models/inventoryValidation";
import { deleteItem } from "../../services/inventoryCommands";
import Button from "../ui/Button";
import Modal from "../ui/Modal";
import { AlertIcon } from "../ui/Icons";
import { useToast } from "../ui/Toast";

const ERROR_MESSAGES = {
  "inventory/item-not-found": "This item no longer exists.",
  "inventory/invalid-reason": "Enter a reason between 1 and 500 characters.",
  "inventory/concurrency-conflict":
    "Stock changed while this dialog was open. Review the latest balance and confirm again.",
  "inventory/auth-required": "Your session expired. Sign in again.",
  "inventory/user-not-found": "Your account is not authorized to delete inventory.",
  "inventory/user-disabled": "Your account is disabled.",
  "inventory/user-profile-invalid": "Your account profile is incomplete.",
  "inventory/expected-last-event-id-required": "Refresh the item and try again."
};

function resolveErrorMessage(error) {
  const code = error?.code;
  if (typeof code === "string" && ERROR_MESSAGES[code]) return ERROR_MESSAGES[code];
  if (code === "permission-denied") return "You do not have permission to delete items.";
  if (code === "unavailable" || code === "network-request-failed") {
    return "Network error. Check your connection and try again.";
  }
  return "Something went wrong. Please try again.";
}

function formatNumber(value, maximumFractionDigits = 2) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return "0";
  return numeric.toLocaleString("en-EG", { maximumFractionDigits });
}

export default function DeleteConfirmModal({ isOpen, onClose, onSuccess, item, schema }) {
  const { can } = usePermissions();
  const { showToast } = useToast();
  const formId = useId();

  const canViewCost = can("viewCost");

  const [liveItem, setLiveItem] = useState(item);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState("");
  const [formError, setFormError] = useState("");
  const [conflictWarning, setConflictWarning] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();

    const cleanedReason = cleanDisplayText(reason);
    if (!cleanedReason || cleanedReason.length > 500) {
      setReasonError("Enter a reason between 1 and 500 characters.");
      return;
    }

    setReasonError("");
    setFormError("");
    setIsSaving(true);

    try {
      await deleteItem({
        category: schema.id,
        itemId: liveItem.id,
        reason,
        expectedLastEventId: liveItem.lastEventId
      });

      showToast({
        tone: "success",
        title: "Item deleted",
        description: `${formatItemLabel(schema.id, liveItem)} was permanently removed.`
      });
      onSuccess?.({ action: "delete", item: liveItem });
      onClose();
    } catch (error) {
      if (error?.code === "inventory/concurrency-conflict" && error.details?.liveItem) {
        const live = error.details.liveItem;
        setLiveItem(live);
        setConflictWarning(
          "Stock changed while this dialog was open. Review the latest balance and confirm again."
        );
      } else {
        setFormError(resolveErrorMessage(error));
      }
    } finally {
      setIsSaving(false);
    }
  };

  if (!can("delete")) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      isSaving={isSaving}
      title="Delete Item"
      description="This permanently removes the item and records an immutable delete event."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={isSaving}>
            Cancel
          </Button>
          <Button type="submit" form={formId} variant="danger" isLoading={isSaving} disabled={isSaving}>
            Delete Item
          </Button>
        </>
      }
    >
      <form id={formId} noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div
          role="alert"
          className="flex items-start gap-3 rounded-[12px] border border-danger/40 bg-dangerSoft p-4 text-danger"
        >
          <AlertIcon className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="text-[13px]">
            <p className="font-extrabold">This action cannot be undone.</p>
            <p className="mt-1 leading-snug">
              The item will disappear from inventory lists, but its history events remain
              available to authorized users.
            </p>
          </div>
        </div>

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
              <dt className="text-muted">Unit</dt>
              <dd className="font-extrabold text-ink">
                {UNIT_LABELS[liveItem.unit]?.plural ?? liveItem.unit}
              </dd>
            </div>
            {canViewCost ? (
              <div>
                <dt className="text-muted">Unit cost</dt>
                <dd className="font-extrabold tabular-nums text-ink">
                  {formatNumber(liveItem.cost)} EGP
                </dd>
              </div>
            ) : null}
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
            onChange={(event) => {
              setReason(event.target.value);
              if (reasonError) setReasonError("");
            }}
            disabled={isSaving}
            aria-invalid={reasonError ? true : undefined}
            aria-describedby={reasonError ? `${formId}-reason-error` : undefined}
            className={`min-h-[88px] w-full rounded-[9px] border px-3 py-2 text-[15px] text-ink placeholder:text-[#6e7d71] focus-visible:outline-[3px] focus-visible:outline-[#4e8064] focus-visible:outline-offset-[3px] ${
              reasonError ? "border-danger bg-dangerSoft" : "border-line bg-white"
            }`}
            placeholder="Explain why this item is being deleted."
          />
          {reasonError ? (
            <p
              id={`${formId}-reason-error`}
              role="alert"
              className="text-[12px] font-semibold text-danger"
            >
              {reasonError}
            </p>
          ) : null}
        </div>
      </form>
    </Modal>
  );
}
