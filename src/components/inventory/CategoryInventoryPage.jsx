import { useState } from "react";
import { ArrowLeftIcon, PlusIcon } from "../shared/Icons";

function formatNumber(value, language) {
  return Number(value).toLocaleString(language === "ar" ? "ar-EG" : "en-EG", {
    maximumFractionDigits: 2
  });
}

export default function CategoryInventoryPage({
  category,
  items,
  isLoadingItems,
  itemsError,
  language,
  onAddItem,
  onDeleteItem,
  onRetryLoad
}) {
  const isArabic = language === "ar";
  const [pendingDeleteId, setPendingDeleteId] = useState("");
  const [deletingItemId, setDeletingItemId] = useState("");
  const [deleteError, setDeleteError] = useState(false);
  const title = isArabic ? category.title : category.titleEn || category.title;
  const detailLabel = isArabic ? category.details?.detailLabel || "النوع" : category.details?.detailLabelEn || "Type";

  const handleDelete = async itemId => {
    setDeleteError(false);
    setDeletingItemId(itemId);
    try {
      await onDeleteItem(itemId);
      setPendingDeleteId("");
    } catch {
      setDeleteError(true);
    } finally {
      setDeletingItemId("");
    }
  };

  return (
    <section aria-labelledby="category-inventory-title" className="mt-8">
      <a
        href="#categories"
        className="inline-flex min-h-10 items-center gap-2 rounded-lg text-[13px] font-bold text-greenDeep no-underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-green"
      >
        <ArrowLeftIcon className={`h-4 w-4 ${isArabic ? "rotate-180" : ""}`} />
        {isArabic ? "كل الفئات" : "All categories"}
      </a>

      <div className="mt-4 flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
        <div>
          <h2 id="category-inventory-title" className="m-0 text-[28px] font-extrabold leading-tight tracking-[-.025em] text-greenDeep max-[700px]:text-[23px]">
            {title}
          </h2>
          {!itemsError && (
            <p className="mb-0 mt-1.5 text-[13px] text-muted">
              {isArabic
                ? `${formatNumber(items.length, language)} ${items.length === 1 ? "صنف مسجل" : "أصناف مسجلة"}`
                : `${formatNumber(items.length, language)} ${items.length === 1 ? "item" : "items"}`}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onAddItem}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-[10px] bg-greenDeep px-4 text-[13px] font-bold text-white transition-colors hover:bg-green-active focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green active:scale-[.98]"
        >
          <PlusIcon className="h-4 w-4" />
          {isArabic ? "إضافة صنف" : "Add item"}
        </button>
      </div>

      {deleteError && (
        <p role="alert" className="mb-0 mt-4 rounded-[10px] border border-danger/25 bg-dangerSoft px-4 py-3 text-[13px] text-danger">
          {isArabic ? "تعذر حذف الصنف. حاول مرة أخرى." : "Could not delete this item. Try again."}
        </p>
      )}

      {itemsError ? (
        <div role="alert" className="mt-5 rounded-[14px] border border-danger/25 bg-dangerSoft px-5 py-6 text-center">
          <strong className="block text-[14px] text-danger">
            {isArabic ? "تعذر تحميل أصناف الفئة من Firestore." : "Could not load this category's items from Firestore."}
          </strong>
          <span className="mt-1 block text-[12px] text-muted">
            {isArabic ? "لم نعرض أصنافًا لأن قراءة البيانات لم تنجح." : "No items are shown because the data could not be read."}
          </span>
          <code dir="ltr" className="mt-2 block text-[11px] text-danger">{itemsError}</code>
          <button type="button" onClick={onRetryLoad} className="mt-3 min-h-10 rounded-[9px] bg-danger px-4 text-[12px] font-bold text-white transition-colors hover:bg-danger/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger">
            {isArabic ? "إعادة المحاولة" : "Try again"}
          </button>
        </div>
      ) : isLoadingItems ? (
        <ul aria-label={isArabic ? "جارٍ تحميل أصناف الفئة" : "Loading category items"} aria-busy="true" className="mt-5 list-none divide-y divide-line rounded-[14px] bg-surface-raised px-5">
          {Array.from({ length: 3 }, (_, index) => (
            <li key={index} className="flex min-h-[68px] items-center justify-between gap-5" aria-hidden="true">
              <span className="h-3 w-[min(220px,_45%)] animate-pulse rounded bg-skeleton motion-reduce:animate-none" />
              <span className="h-3 w-[min(160px,_30%)] animate-pulse rounded bg-skeleton motion-reduce:animate-none" />
            </li>
          ))}
        </ul>
      ) : items.length > 0 ? (
        <div className="mt-5 overflow-hidden rounded-[14px] bg-surface-raised shadow-[0_6px_24px_#2549360a]">
          <div className="hidden grid-cols-[minmax(0,_1fr)_minmax(110px,_auto)_minmax(110px,_auto)_auto] gap-5 border-b border-line bg-surface2 px-5 py-3 text-[11px] font-bold text-muted min-[701px]:grid">
            <span>{isArabic ? "الصنف" : "Item"}</span>
            <span>{isArabic ? "الكمية" : "Quantity"}</span>
            <span>{isArabic ? "التكلفة" : "Cost"}</span>
            <span className="sr-only">{isArabic ? "إجراءات" : "Actions"}</span>
          </div>
          <ul className="m-0 list-none divide-y divide-line p-0">
            {items.map(item => {
              const isPendingDelete = pendingDeleteId === item.id;
              const isDeleting = deletingItemId === item.id;
              return (
                <li key={item.id} className="grid grid-cols-[minmax(0,_1fr)_auto] items-center gap-x-4 gap-y-2 px-5 py-4 min-[701px]:grid-cols-[minmax(0,_1fr)_minmax(110px,_auto)_minmax(110px,_auto)_auto] min-[701px]:gap-5">
                  <div className="min-w-0">
                    <strong className="block truncate text-[14px] font-bold text-ink">{item.name}</strong>
                    {item.type && (
                      <span className="mt-1 block truncate text-[12px] text-muted">
                        {detailLabel}: {item.type}
                      </span>
                    )}
                  </div>
                  <div className="text-end text-[13px] font-semibold text-ink">
                    <span className="text-muted min-[701px]:sr-only">{isArabic ? "الكمية: " : "Quantity: "}</span>
                    {formatNumber(item.quantity, language)} {item.unit}
                  </div>
                  <div className="row-start-2 text-[12px] text-muted min-[701px]:row-auto min-[701px]:text-[13px] min-[701px]:text-ink">
                    <span className="min-[701px]:sr-only">{isArabic ? "التكلفة: " : "Cost: "}</span>
                    {formatNumber(item.cost, language)} {isArabic ? "جنيه" : "EGP"}
                  </div>
                  <div className="row-start-2 flex justify-end gap-2 min-[701px]:row-auto">
                    {isPendingDelete ? (
                      <>
                        <button
                          type="button"
                          onClick={() => handleDelete(item.id)}
                          disabled={isDeleting}
                          className="min-h-9 rounded-[8px] bg-danger px-3 text-[11px] font-bold text-white transition-colors hover:bg-danger/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger disabled:cursor-wait disabled:opacity-60"
                        >
                          {isDeleting ? isArabic ? "جارٍ الحذف…" : "Deleting…" : isArabic ? "تأكيد الحذف" : "Confirm delete"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingDeleteId("")}
                          disabled={isDeleting}
                          className="min-h-9 rounded-[8px] px-2 text-[11px] font-bold text-muted hover:bg-surface2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green"
                        >
                          {isArabic ? "إلغاء" : "Cancel"}
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteError(false);
                          setPendingDeleteId(item.id);
                        }}
                        className="min-h-9 rounded-[8px] px-2 text-[11px] font-bold text-danger transition-colors hover:bg-dangerSoft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger"
                        aria-label={isArabic ? `حذف ${item.name}` : `Delete ${item.name}`}
                      >
                        {isArabic ? "حذف" : "Delete"}
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        <div role="status" className="mt-5 rounded-[14px] bg-surface-raised px-5 py-10 text-center">
          <h3 className="m-0 text-[17px] font-bold text-greenDeep">
            {isArabic ? "لا توجد بيانات للعرض" : "No data to display"}
          </h3>
          <button
            type="button"
            onClick={onAddItem}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-[10px] bg-greenDeep px-4 text-[13px] font-bold text-white transition-colors hover:bg-green-active focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green active:scale-[.98]"
          >
            <PlusIcon className="h-4 w-4" />
            {isArabic ? "أضف أول صنف" : "Add the first item"}
          </button>
        </div>
      )}
    </section>
  );
}
