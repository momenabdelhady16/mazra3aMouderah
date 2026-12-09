import Badge from "../ui/Badge";
import Button from "../ui/Button";
import Input from "../ui/Input";
import { AlertIcon, CheckIcon } from "../ui/Icons";
import { MAX_STOCKTAKE_BATCH_SIZE } from "../../services/inventoryCommands";
import { MAX_REASON_LENGTH } from "../../models/inventoryValidation";

export default function StocktakeBar({
  changedCount = 0,
  maxBatchSize = MAX_STOCKTAKE_BATCH_SIZE,
  sessionReason = "",
  onSessionReasonChange,
  sessionReasonError = "",
  summaryError = "",
  isConflictMode = false,
  conflictCount = 0,
  errorCount = 0,
  isSaving = false,
  canSubmit = true,
  onSave,
  onCancel
}) {
  const isOverLimit = changedCount > maxBatchSize;
  const remainingCount = conflictCount + errorCount;

  const counterTone = isOverLimit ? "danger" : changedCount > 0 ? "mint" : "neutral";

  return (
    <section
      aria-label={isConflictMode ? "Stocktake conflict review" : "Stocktake controls"}
      className="sticky top-2 z-20 flex flex-col gap-3 rounded-[14px] border border-greenDeep/25 bg-surface-raised p-3 shadow-[0_18px_54px_#18392a16] sm:p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-[16px] font-extrabold leading-tight text-greenDeep sm:text-[18px]">
            {isConflictMode ? "Conflict Review — Retry Failed Rows" : "Stocktake Mode"}
          </h2>
          <p className="mt-0.5 text-[12px] text-muted sm:text-[13px]">
            {isConflictMode
              ? `${remainingCount} ${remainingCount === 1 ? "row needs" : "rows need"} attention. Review live balances and retry remaining changes.`
              : "Update actual quantities inline. Unit, cost, and minimum threshold stay locked."}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <Badge
            tone={counterTone}
            aria-label={`${changedCount} of ${maxBatchSize} changed rows`}
          >
            {changedCount} / {maxBatchSize}
          </Badge>
        </div>
      </div>

      {isOverLimit ? (
        <p role="alert" className="text-[12px] font-semibold text-danger">
          Batch limit exceeded: you can save at most {maxBatchSize} changed items at once.
        </p>
      ) : null}

      {summaryError ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-[10px] border border-danger/40 bg-dangerSoft px-3 py-2.5 text-[13px] font-semibold text-danger"
        >
          <AlertIcon className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{summaryError}</span>
        </div>
      ) : null}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <Input
          label="Session Reason"
          required
          value={sessionReason}
          onChange={(event) => onSessionReasonChange?.(event.target.value)}
          maxLength={MAX_REASON_LENGTH}
          placeholder="e.g., Monthly physical inventory count"
          error={sessionReasonError || undefined}
          hint={
            !sessionReasonError
              ? "Applies to all changed items unless overridden per row (1–500 chars)."
              : undefined
          }
          disabled={isSaving}
          wrapperClassName="min-w-0 flex-1"
        />

        <div className="flex flex-col-reverse gap-2 sm:shrink-0 sm:flex-row sm:items-center sm:pb-[22px]">
          <Button
            variant="secondary"
            onClick={onCancel}
            disabled={isSaving}
            className="w-full sm:w-auto"
          >
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={onSave}
            isLoading={isSaving}
            disabled={isSaving || isOverLimit || !canSubmit}
            leftIcon={<CheckIcon className="h-4 w-4" />}
            className="w-full sm:w-auto"
          >
            {isConflictMode ? "Retry Failed Rows" : "Save Stocktake"}
          </Button>
        </div>
      </div>
    </section>
  );
}
