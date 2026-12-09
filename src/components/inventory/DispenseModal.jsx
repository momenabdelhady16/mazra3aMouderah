import { useEffect, useId, useRef, useState } from "react";
import { usePermissions } from "../../contexts/PermissionsContext";
import {
  MAX_INVENTORY_NUMBER,
  UNIT_LABELS,
  formatItemLabel,
  inventoryCategoryConfig,
  inventoryCategorySchemas
} from "../../models/inventoryModel";
import { isValidUnitStep, normalizeText } from "../../models/inventoryValidation";
import { dispenseItem } from "../../services/inventoryCommands";
import { searchCategory } from "../../services/inventoryQueries";
import Button from "../ui/Button";
import Input from "../ui/Input";
import Modal from "../ui/Modal";
import Select from "../ui/Select";
import { useToast } from "../ui/Toast";

const ERROR_MESSAGES = {
  "inventory/item-not-found": "This item no longer exists.",
  "inventory/insufficient-stock": "There is not enough stock to dispense that quantity.",
  "inventory/invalid-quantity": "Enter a quantity greater than 0.",
  "inventory/concurrency-conflict":
    "Stock changed while this dialog was open. Review the latest balance and confirm again.",
  "inventory/auth-required": "Your session expired. Sign in again.",
  "inventory/user-not-found": "Your account is not authorized to dispense stock.",
  "inventory/user-disabled": "Your account is disabled.",
  "inventory/user-profile-invalid": "Your account profile is incomplete."
};

function resolveErrorMessage(error) {
  const code = error?.code;
  if (typeof code === "string" && ERROR_MESSAGES[code]) return ERROR_MESSAGES[code];
  if (code === "permission-denied") return "You do not have permission to dispense stock.";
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

export default function DispenseModal({
  isOpen,
  onClose,
  onSuccess,
  initialItem = null,
  initialSchema = null,
  initialCategoryId = ""
}) {
  const { can } = usePermissions();
  const { showToast } = useToast();
  const formId = useId();
  const searchSeq = useRef(0);

  const isLocked = Boolean(initialItem && initialSchema);

  const [categoryId, setCategoryId] = useState(
    () =>
      initialSchema?.id
      ?? (inventoryCategoryConfig[initialCategoryId] ? initialCategoryId : "")
  );
  const [selectedItem, setSelectedItem] = useState(initialItem);
  const [quantityRaw, setQuantityRaw] = useState("");
  const [rawQuery, setRawQuery] = useState("");
  const [searchItems, setSearchItems] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [conflictWarning, setConflictWarning] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const schema = inventoryCategoryConfig[selectedItem?.categoryId ?? categoryId] ?? null;
  const quantityToDispense = parseNumber(quantityRaw);
  const step = stepFor(selectedItem?.unit);
  const hasStock = selectedItem ? Number(selectedItem.quantity) > 0 : false;

  const categoryOptions = inventoryCategorySchemas.map((category) => ({
    value: category.id,
    label: category.title
  }));

  useEffect(() => {
    if (isLocked) return undefined;

    const normalized = normalizeText(rawQuery);
    if (!categoryId || normalized.length < 2) {
      searchSeq.current += 1;
      setSearchItems([]);
      setIsSearching(false);
      setSearchError("");
      return undefined;
    }

    let active = true;
    const seq = ++searchSeq.current;
    setIsSearching(true);
    setSearchError("");

    const timer = setTimeout(() => {
      searchCategory({ category: categoryId, rawQuery: normalized })
        .then((items) => {
          if (!active || seq !== searchSeq.current) return;
          setSearchItems(items.filter((item) => Number(item.quantity) > 0));
        })
        .catch(() => {
          if (!active || seq !== searchSeq.current) return;
          setSearchError("Could not search items. Try again.");
          setSearchItems([]);
        })
        .finally(() => {
          if (active && seq === searchSeq.current) setIsSearching(false);
        });
    }, 350);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [rawQuery, categoryId, isLocked]);

  const handleCategoryChange = (event) => {
    setCategoryId(event.target.value);
    setSelectedItem(null);
    setQuantityRaw("");
    setRawQuery("");
    setSearchItems([]);
    setErrors({});
    setFormError("");
    setConflictWarning("");
  };

  const handleSelectItem = (item) => {
    setSelectedItem(item);
    setQuantityRaw("");
    setErrors({});
    setFormError("");
    setConflictWarning("");
  };

  const handleDispense = async ({ dispenseAll = false } = {}) => {
    if (!selectedItem) {
      setFormError("Select an item to dispense.");
      return;
    }

    const itemCategory = selectedItem.categoryId ?? categoryId;
    const amount = dispenseAll ? selectedItem.quantity : quantityToDispense;
    const nextErrors = {};

    if (!dispenseAll) {
      if (!Number.isFinite(amount) || amount <= 0) {
        nextErrors.quantity = "Enter a quantity greater than 0.";
      } else if (amount > Number(selectedItem.quantity)) {
        nextErrors.quantity = "Cannot dispense more than the available balance.";
      } else if (amount > MAX_INVENTORY_NUMBER) {
        nextErrors.quantity = "Quantity is too large.";
      } else if (!isValidUnitStep(amount, selectedItem.unit)) {
        nextErrors.quantity = `Use increments of ${step} ${
          UNIT_LABELS[selectedItem.unit]?.short ?? ""
        }.`;
      }
    } else if (Number(selectedItem.quantity) <= 0) {
      setFormError("This item has no stock to dispense.");
      return;
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    if (!selectedItem.lastEventId) {
      setFormError("Refresh the item and try again.");
      return;
    }

    setErrors({});
    setFormError("");
    setIsSaving(true);

    try {
      const result = await dispenseItem({
        category: itemCategory,
        itemId: selectedItem.id,
        quantityToDispense: amount,
        isDispenseAll: dispenseAll,
        expectedLastEventId: selectedItem.lastEventId
      });

      const merged = { ...selectedItem, quantity: result.quantity };
      showToast({
        tone: "success",
        title: dispenseAll ? "All stock dispensed" : "Stock dispensed",
        description: `${formatItemLabel(itemCategory, merged)} now holds ${formatNumber(
          result.quantity
        )} ${UNIT_LABELS[merged.unit]?.short ?? ""}.`
      });
      onSuccess?.({ action: "dispense", item: merged });
      onClose();
    } catch (error) {
      if (error?.code === "inventory/concurrency-conflict" && error.details?.liveItem) {
        const live = error.details.liveItem;
        setSelectedItem(live);
        setSearchItems((previous) =>
          previous.map((entry) => (entry.id === live.id ? { ...entry, ...live } : entry))
        );
        setQuantityRaw("");
        setConflictWarning(
          "Stock changed while this dialog was open. Review the latest balance and confirm again."
        );
        setErrors({});
      } else {
        setFormError(resolveErrorMessage(error));
      }
    } finally {
      setIsSaving(false);
    }
  };

  if (!can("dispense")) return null;

  const identityLabel = selectedItem && schema ? formatItemLabel(schema.id, selectedItem) : "";

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      isSaving={isSaving}
      title="Dispense Stock"
      description={
        isLocked
          ? "Remove stock from the selected item."
          : "Choose an in-stock item, then dispense part or all of its balance."
      }
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={isSaving}>
            Cancel
          </Button>
          <Button
            variant="secondary"
            onClick={() => handleDispense({ dispenseAll: true })}
            disabled={isSaving || !selectedItem || !hasStock}
            title={selectedItem && !hasStock ? "This item has no stock to dispense" : undefined}
          >
            Dispense All
          </Button>
          <Button
            type="submit"
            form={formId}
            isLoading={isSaving}
            disabled={isSaving || !selectedItem || !hasStock}
          >
            Dispense
          </Button>
        </>
      }
    >
      <form
        id={formId}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          handleDispense();
        }}
        className="flex flex-col gap-4"
      >
        {!isLocked ? (
          <Select
            label="Category"
            required
            value={categoryId}
            onChange={handleCategoryChange}
            options={categoryOptions}
            placeholder="Select a category"
            disabled={isSaving}
          />
        ) : null}

        {!isLocked ? (
          <div className="flex flex-col gap-2">
            <Input
              label="Search items"
              type="search"
              value={rawQuery}
              onChange={(event) => setRawQuery(event.target.value)}
              placeholder="Search by name, type, or ingredient…"
              hint={
                normalizeText(rawQuery).length > 0 && normalizeText(rawQuery).length < 2
                  ? "Type at least 2 characters to search."
                  : undefined
              }
              disabled={!categoryId || isSaving}
            />
            {searchError ? (
              <p role="alert" className="text-[13px] font-semibold text-danger">
                {searchError}
              </p>
            ) : null}
            {isSearching ? (
              <p role="status" className="text-[13px] text-muted">
                Searching in-stock items…
              </p>
            ) : searchItems.length > 0 ? (
              <ul className="max-h-56 list-none overflow-y-auto rounded-[10px] border border-line p-0">
                {searchItems.map((item) => {
                  const isSelected = selectedItem?.id === item.id;
                  return (
                    <li key={item.id} className="border-b border-line last:border-b-0">
                      <button
                        type="button"
                        onClick={() => handleSelectItem(item)}
                        aria-pressed={isSelected}
                        disabled={isSaving}
                        className={`flex min-h-11 w-full items-center justify-between gap-3 px-3 py-2 text-left text-[13px] transition-colors hover:bg-surface-hover focus-visible:outline-[3px] focus-visible:outline-[#4e8064] focus-visible:outline-offset-[-3px] ${
                          isSelected ? "bg-surface3" : "bg-surface-raised"
                        }`}
                      >
                        <span className="min-w-0 truncate font-bold text-ink">
                          {formatItemLabel(categoryId, item)}
                        </span>
                        <span className="shrink-0 tabular-nums text-muted">
                          {formatNumber(item.quantity)} {UNIT_LABELS[item.unit]?.short ?? ""}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : null}
            {normalizeText(rawQuery).length >= 2
            && !isSearching
            && !searchError
            && searchItems.length === 0 ? (
              <p role="status" className="text-[13px] text-muted">
                No in-stock items match “{rawQuery.trim()}”.
              </p>
            ) : null}
          </div>
        ) : null}

        {selectedItem && schema ? (
          <div className="rounded-[12px] border border-line bg-surface p-4">
            <p className="text-[15px] font-extrabold text-ink">{identityLabel}</p>
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-[13px]">
              <div>
                <dt className="text-muted">Available balance</dt>
                <dd className="font-extrabold tabular-nums text-ink">
                  {formatNumber(selectedItem.quantity)}{" "}
                  {UNIT_LABELS[selectedItem.unit]?.short ?? ""}
                </dd>
              </div>
              <div>
                <dt className="text-muted">Locked unit</dt>
                <dd className="font-extrabold text-ink">
                  {UNIT_LABELS[selectedItem.unit]?.plural ?? selectedItem.unit}
                </dd>
              </div>
            </dl>

            <div className="mt-3">
              <Input
                label="Quantity to Dispense"
                type="number"
                inputMode="decimal"
                min="0"
                max={selectedItem.quantity}
                step={step}
                value={quantityRaw}
                onChange={(event) => setQuantityRaw(event.target.value)}
                error={errors.quantity}
                disabled={isSaving || !hasStock}
              />
            </div>
          </div>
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
      </form>
    </Modal>
  );
}
