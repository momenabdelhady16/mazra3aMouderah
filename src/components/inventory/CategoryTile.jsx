/** A category name and its live Firestore-derived item count. */
export default function CategoryTile({ category, language }) {
  const title = language === "ar" ? category.title : category.titleEn;
  const countLabel = language === "ar" ? "صنف" : category.count === 1 ? "item" : "items";

  return (
    <li className="flex min-h-[72px] items-center justify-between gap-4 border-b border-line py-3.5 first:border-t-0 max-[700px]:min-h-[64px] max-[700px]:py-3">
      <span className="min-w-0 text-[15px] font-bold text-ink text-balance max-[700px]:text-[14px]">{title}</span>
      <span className="flex min-w-[92px] shrink-0 items-baseline justify-center gap-1.5 rounded-[10px] bg-surface px-3 py-1.5 text-greenDeep max-[700px]:min-w-[82px] max-[700px]:px-2.5">
        <strong className="text-[18px] font-extrabold leading-none tabular-nums max-[700px]:text-[16px]">{Number(category.count).toLocaleString("en")}</strong>
        <span className="text-[11px] font-semibold text-muted">{countLabel}</span>
      </span>
    </li>
  );
}
