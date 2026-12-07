import { useEffect, useRef, useState } from "react";
import { ChevronDownIcon, CloseIcon, PlusIcon } from "../shared/Icons";
import { inventoryCategoryConfig } from "../../models/inventoryModel";

const unitLabels = {
  kg: { ar: "كجم", en: "kg" },
  seedling: { ar: "شتلة", en: "seedling" },
  g: { ar: "جم", en: "g" },
  pack: { ar: "عبوة", en: "pack" },
  l: { ar: "لتر", en: "L" },
  eq: { ar: "معدة", en: "eq" },
  piece: { ar: "قطعة", en: "piece" }
};

const identityFieldLabels = {
  type: { ar: "النوع", en: "Type" },
  strain: { ar: "السلالة", en: "Variety" },
  tradeName: { ar: "الاسم التجاري", en: "Trade name" },
  activeIngredient: { ar: "المادة الفعالة", en: "Active ingredient" },
  concentration: { ar: "التركيز", en: "Concentration" },
  specialty: { ar: "التخصص", en: "Specialty" },
  model: { ar: "الطراز", en: "Model" },
  property: { ar: "الخاصية", en: "Property" }
};

function getSaveErrorMessage(error, isArabic) {
  const code = typeof error?.code === "string" ? error.code.replace(/^firestore\//, "") : "";

  if (code === "permission-denied") {
    return isArabic
      ? "رفضت صلاحيات Firestore الحفظ. راجع قواعد قاعدة البيانات (permission-denied)."
      : "Firestore rules rejected the save. Check the database rules (permission-denied).";
  }
  if (code === "unauthenticated") {
    return isArabic ? "انتهت جلسة الدخول؛ سجّل الدخول مجددًا (unauthenticated)." : "Your sign-in expired. Sign in again (unauthenticated).";
  }
  if (code === "unavailable" || code === "deadline-exceeded") {
    return isArabic ? "تعذر الاتصال بـ Firestore الآن. تحقق من الاتصال وحاول مجددًا." : "Firestore is temporarily unreachable. Check your connection and try again.";
  }
  if (code === "inventory/item-already-exists") {
    return isArabic ? "هذا الصنف مسجل بالفعل بنفس بيانات التعريف." : "An item with the same identity already exists.";
  }
  if (code === "inventory/unit-not-allowed") {
    return isArabic ? "وحدة القياس غير مسموحة لهذه الفئة." : "This unit is not allowed for the selected category.";
  }
  if (code === "inventory/unit-required") {
    return isArabic ? "اختر وحدة القياس." : "Choose a unit.";
  }

  return code
    ? `${isArabic ? "تعذّر حفظ الصنف" : "Could not save this item"} (${code}).`
    : isArabic
      ? "تعذّر حفظ الصنف. افتح وحدة تحكم المتصفح لمعرفة السبب."
      : "Could not save this item. Check the browser console for details.";
}

const fieldClass = "item-field min-w-0 [&_label]:block [&_label]:mb-[5px] [&_label]:text-ink [&_label]:text-[12px] [&_label]:font-bold [&_input]:w-full [&_input]:min-h-[46px] [&_input]:border [&_input]:border-line [&_input]:rounded-[8px] [&_input]:bg-white [&_input]:p-[9px_12px] [&_input]:text-ink [&_input]:text-[14px] [&_select]:w-full [&_select]:min-h-[46px] [&_select]:border [&_select]:border-line [&_select]:rounded-[8px] [&_select]:bg-white [&_select]:p-[9px_12px] [&_select]:text-ink [&_select]:text-[14px] [&_input:focus]:border-green [&_input:focus]:outline-[2px] [&_input:focus]:outline-[#4e806426] [&_input:focus]:outline-offset-[1px] [&_select:focus]:border-green [&_select:focus]:outline-[2px] [&_select:focus]:outline-[#4e806426] [&_select:focus]:outline-offset-[1px]";
const wideFieldClass = `${fieldClass} col-span-full max-[390px]:col-auto`;

/**
 * Collects item details and returns them to the inventory controller for Firestore persistence.
 * The dashboard supplies the close/save callbacks and current UI language; category IDs remain stable across languages.
 * Output is a normalized item record with category, identity, unit, quantity, cost, and minimumQuantity.
 */
export default function AddItemModal({
  onClose,
  onSaveItem,
  language = "ar",
  categoryList = [],
  initialCategoryId = ""
}) {
  const isArabic = language === "ar";
  const [category, setCategory] = useState(initialCategoryId);
  const [unitChoice, setUnitChoice] = useState(
    () => categoryList.find(item => item.id === initialCategoryId)?.details?.unitOptions?.[0] ?? ""
  );
  const [identity, setIdentity] = useState({});
  const [quantity, setQuantity] = useState("");
  const [cost, setCost] = useState("");
  const [minimumQuantity, setMinimumQuantity] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const firstFieldRef = useRef(null);
  useEffect(() => {
    const wasScrollLocked = document.body.classList.contains("overflow-hidden");
    document.body.classList.add("overflow-hidden");
    const handleKeyDown = event => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    const focusTimer = window.setTimeout(() => firstFieldRef.current?.focus(), 0);
    return () => {
      if (!wasScrollLocked) document.body.classList.remove("overflow-hidden");
      document.removeEventListener("keydown", handleKeyDown);
      window.clearTimeout(focusTimer);
    };
  }, [onClose]);
  const handleCategoryChange = event => {
    const nextCategory = event.target.value;
    setCategory(nextCategory);
    setIdentity({});
    const nextUnits = categoryList.find(item => item.id === nextCategory)?.details?.unitOptions ?? [];
    setUnitChoice(nextUnits[0] ?? "");
  };
  const handleIdentityChange = (fieldName, value) => {
    setIdentity(current => ({ ...current, [fieldName]: value }));
  };
  const selectedCategory = categoryList.find(item => item.id === category);
  const unitOptions = selectedCategory?.details?.unitOptions ?? [];
  const hasUnitChooser = unitOptions.length > 1;
  const identityFields = inventoryCategoryConfig[category]?.identityFields ?? [];
  const unit = unitOptions.includes(unitChoice) ? unitChoice : unitOptions[0] ?? "";
  const handleSubmit = async event => {
    event.preventDefault();
    if (!onSaveItem || !category) return;
    setIsSaving(true);
    setSaveError("");
    try {
      const trimmedIdentity = {};
      for (const fieldName of identityFields) {
        trimmedIdentity[fieldName] = (identity[fieldName] ?? "").trim();
      }
      await onSaveItem({
        category,
        identity: trimmedIdentity,
        quantity: Number(quantity),
        unit,
        cost: Number(cost),
        minimumQuantity: Number(minimumQuantity)
      });
    } catch (error) {
      console.error("Failed to save inventory item to Firestore", error);
      setSaveError(getSaveErrorMessage(error, isArabic));
    } finally {
      setIsSaving(false);
    }
  };
  return <div dir={isArabic ? "rtl" : "ltr"} lang={language} className="item-overlay fixed z-50 inset-0 grid place-items-center overflow-y-auto bg-[#102b23a8] p-[18px] backdrop-blur-[8px] max-[700px]:items-end max-[700px]:p-0 reduce-transparency:backdrop-blur-none " onClick={onClose}>
 <div role="dialog" aria-modal="true" aria-labelledby="add-item-title" className="item-dialog w-[min(100%,_590px)] max-h-[min(90vh,_800px)] overflow-y-auto border border-white rounded-[16px] bg-surface-raised p-[clamp(20px,_4vw,_32px)] shadow-[0_22px_70px_#0a1f193b] max-[700px]:w-full max-[700px]:max-h-[92vh] max-[700px]:rounded-[16px_16px_0_0] max-[700px]:p-[20px_18px_max(20px,_env(safe-area-inset-bottom))]" onClick={event => event.stopPropagation()}>
 <div className="dialog-head flex items-center justify-between gap-4 pb-[17px] border-b border-line [&_h2]:m-0 [&_h2]:text-greenDeep [&_h2]:text-[21px] [&_h2]:font-extrabold max-[700px]:[&_h2]:text-[19px]">
 <div className="flex items-center gap-2">
 <PlusIcon className="h-5 w-5" />
 <h2 id="add-item-title">
 {isArabic ? "إضافة صنف جديد" : "Add a new item"}
 </h2>
 </div>
 <button type="button" onClick={onClose} aria-label={isArabic ? "إغلاق" : "Close"} className="dialog-close grid w-[42px] h-[42px] flex-none place-items-center border border-line rounded-[9px] bg-white text-muted [&:hover]:bg-surface">
 <CloseIcon className="h-5 w-5" />
 </button>
 </div>
 
 <form className="item-form mt-[18px]" onSubmit={handleSubmit}>
 <div className="item-fields grid grid-cols-[repeat(2,_minmax(0,_1fr))] gap-[15px_13px] max-[700px]:gap-[12px_10px] max-[390px]:grid-cols-[1fr]">
 <div className={wideFieldClass}>
 <label htmlFor="item-category">
 {isArabic ? "الفئة" : "Category"}
 </label>
 <div className="item-select-wrap relative [&_select]:appearance-none [&_select]:pe-[38px] [&_svg]:absolute [&_svg]:end-[12px] [&_svg]:top-1/2 [&_svg]:w-4 [&_svg]:h-4 [&_svg]-translate-y-1/2 [&_svg]:text-muted [&_svg]:pointer-events-none">
 <select id="item-category" value={category} onChange={handleCategoryChange} required>
 <option value="" disabled>
 {isArabic ? "اختر فئة" : "Choose a category"}
 </option>
 {categoryList.map(item => <option key={item.id} value={item.id}>
 {isArabic ? item.title : item.titleEn || item.title}
 </option>)}
 </select>
 <ChevronDownIcon />
 </div>
 </div>
 
 {identityFields.map((fieldName, index) => {
              const label = identityFieldLabels[fieldName]?.[isArabic ? "ar" : "en"] ?? fieldName;
              return <div key={fieldName} className={fieldClass}>
 <label htmlFor={`item-identity-${fieldName}`}>
 {label}
 </label>
 <input ref={index === 0 ? firstFieldRef : undefined} id={`item-identity-${fieldName}`} type="text" maxLength={120} value={identity[fieldName] ?? ""} onChange={event => handleIdentityChange(fieldName, event.target.value)} required />
 </div>;
            })}
 
 <div className={fieldClass}>
 <label htmlFor="item-quantity">
 {isArabic ? "الكمية الافتتاحية" : "Opening quantity"}
 </label>
 <div className="item-unit-wrap relative [&_input]:pe-[70px]">
  <input id="item-quantity" type="number" value={quantity} onChange={event => setQuantity(event.target.value)} min="0" max="1000000000" step="0.01" required />
 {unit && <span className="item-unit absolute end-[6px] top-1/2 -translate-y-1/2 rounded-[5px] bg-surface2 p-[4px_8px] text-muted text-[10px]">
 {unitLabels[unit]?.[isArabic ? "ar" : "en"] ?? unit}
 </span>}
 </div>
 </div>
 
 <div className={fieldClass}>
 <label htmlFor="item-cost">
 {isArabic ? "التكلفة" : "Cost"}
 </label>
 <div className="item-unit-wrap relative [&_input]:pe-[70px]">
 <input id="item-cost" type="number" value={cost} onChange={event => setCost(event.target.value)} min="0" max="1000000000" step="0.01" required />
 <span className="item-unit absolute end-[6px] top-1/2 -translate-y-1/2 rounded-[5px] bg-surface2 p-[4px_8px] text-muted text-[10px]">
 {isArabic ? "جنيه" : "EGP"}
 </span>
 </div>
 </div>
 
 <div className={wideFieldClass}>
 <label htmlFor="item-minimum-quantity">
 {isArabic ? "الحد الأدنى" : "Minimum quantity"}
 </label>
 <div className="item-unit-wrap relative [&_input]:pe-[70px]">
 <input id="item-minimum-quantity" type="number" value={minimumQuantity} onChange={event => setMinimumQuantity(event.target.value)} min="0" max="1000000000" step="0.01" required />
 {unit && <span className="item-unit absolute end-[6px] top-1/2 -translate-y-1/2 rounded-[5px] bg-surface2 p-[4px_8px] text-muted text-[10px]">
 {unitLabels[unit]?.[isArabic ? "ar" : "en"] ?? unit}
 </span>}
 </div>
 </div>
 
 {hasUnitChooser && <div className={wideFieldClass}>
 <span className="block mb-[5px] text-ink text-xs font-bold">{isArabic ? "الوحدة" : "Unit"}</span>
 <div className="unit-options flex overflow-hidden border border-line rounded-[8px] bg-white [&_button]:min-h-[43px] [&_button]:flex-1 [&_button]:border-0 [&_button]:border-e [&_button]:border-line [&_button]:bg-white [&_button]:text-ink [&_button:last-child]:border-e-0 [&_button[aria-pressed=true]]:bg-greenDeep [&_button[aria-pressed=true]]:text-white [&_button[aria-pressed=true]]:font-bold">
 {unitOptions.map(option => {
                const selected = unitChoice === option;
                return <button key={option} type="button" onClick={() => setUnitChoice(option)} aria-pressed={selected} className="unit-choice">
 {unitLabels[option]?.[isArabic ? "ar" : "en"] ?? option}
 </button>;
              })}
 </div>
 </div>}
 </div>
 
 {saveError && <p role="alert" className="item-save-error m-[15px_0_0] border border-danger/30 rounded-[8px] bg-dangerSoft p-[9px_11px] text-danger text-[12px]">{saveError}</p>}
 
 <div className="dialog-actions flex gap-2.5 mt-5 [&_.button]:min-h-[46px] [&_.button-primary]:flex-[2] [&_.button-primary]:bg-greenDeep [&_.button-primary]:text-white [&_.button-primary:hover]:bg-green [&_.button-cancel]:flex-1 [&_.button-cancel]:border-line [&_.button-cancel]:bg-surface2 [&_.button-cancel]:text-ink">
 <button type="submit" disabled={isSaving} className="button button-primary inline-flex min-h-[42px] items-center justify-center gap-2 border border-transparent rounded-[10px] p-[8px_15px] text-[13px] font-bold leading-[1.35] transition-[background-color,border-color,color,transform] duration-150 [&:active]:scale-[.98] max-[700px]:min-h-[42px] max-[700px]:p-[8px_10px] max-[700px]:text-[12px]">
 {isSaving ? isArabic ? "جارٍ الحفظ…" : "Saving…" : isArabic ? "حفظ الصنف" : "Save item"}
 </button>
 <button type="button" onClick={onClose} className="button button-cancel inline-flex min-h-[42px] items-center justify-center gap-2 border border-transparent rounded-[10px] p-[8px_15px] text-[13px] font-bold leading-[1.35] transition-[background-color,border-color,color,transform] duration-150 [&:active]:scale-[.98] max-[700px]:min-h-[42px] max-[700px]:p-[8px_10px] max-[700px]:text-[12px]">
 {isArabic ? "إلغاء" : "Cancel"}
 </button>
 </div>
 </form>
 </div>
 </div>;
}
