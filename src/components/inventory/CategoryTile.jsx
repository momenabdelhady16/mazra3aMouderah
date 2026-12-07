import { ArrowLeftIcon } from "../shared/Icons";

/** A keyboard-accessible category row with its live item count. */
export default function CategoryTile({ category, language }) {
  const isArabic = language === "ar";
  const title = isArabic ? category.title : category.titleEn || category.title;
  const countLabel = isArabic ? "صنف" : category.count === 1 ? "item" : "items";

  return (
    <li className="border-b border-line last:border-b-0">
      <a
        href={`#category/${encodeURIComponent(category.id)}`}
        className="group flex min-h-[76px] w-full items-center justify-between gap-4 py-3.5 text-start no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green max-[700px]:min-h-[68px] max-[700px]:py-3"
        aria-label={isArabic ? `فتح فئة ${title}، ${category.count} صنف` : `Open ${title}, ${category.count} items`}
      >
        <span className="min-w-0 text-[15px] font-bold text-ink text-balance transition-colors group-hover:text-greenDeep max-[700px]:text-[14px]">
          {title}
        </span>
        <span className="flex shrink-0 items-center gap-3">
          <span className="flex min-w-[92px] items-baseline justify-center gap-1.5 rounded-[10px] bg-surface px-3 py-1.5 text-greenDeep max-[700px]:min-w-[82px] max-[700px]:px-2.5">
            <strong className="text-[18px] font-extrabold leading-none tabular-nums max-[700px]:text-[16px]">
              {Number(category.count).toLocaleString(isArabic ? "ar-EG" : "en")}
            </strong>
            <span className="text-[11px] font-semibold text-muted">{countLabel}</span>
          </span>
          <ArrowLeftIcon className={`h-4 w-4 shrink-0 text-muted transition-transform group-hover:text-greenDeep ${isArabic ? "rotate-180" : ""}`} />
        </span>
      </a>
    </li>
  );
}
