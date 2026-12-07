import { ListIcon, PlusIcon, SearchIcon } from "../shared/Icons";

/** Search and inventory actions, grouped in an opaque, high-contrast control surface. */
export default function NavBar({ language, onAddClick, canAddItem, searchTerm, onSearchChange, onViewAllClick }) {
  const isArabic = language === "ar";

  return (
    <nav aria-label={isArabic ? "أدوات المخزون" : "Inventory tools"} className="relative z-10 grid grid-cols-[minmax(180px,_1fr)_auto] items-center gap-3 rounded-[15px] border border-white/65 bg-surface-raised p-2.5 shadow-[0_10px_28px_#173d3230] max-[700px]:grid-cols-1 max-[700px]:gap-2 max-[700px]:p-2">
      <div className="relative min-w-0">
        <label htmlFor="category-search" className="sr-only">{isArabic ? "ابحث عن فئة" : "Search categories"}</label>
        <SearchIcon className="absolute start-3.5 top-1/2 h-[17px] w-[17px] -translate-y-1/2 text-muted" />
        <input
          id="category-search"
          type="search"
          value={searchTerm}
          onChange={event => onSearchChange(event.target.value)}
          placeholder={isArabic ? "ابحث عن فئة" : "Search categories"}
          className="min-h-[46px] w-full rounded-[10px] border border-line bg-white py-2 ps-10 pe-3 text-[14px] text-ink outline-offset-2 placeholder:text-muted/80 focus-visible:outline-2 focus-visible:outline-green max-[700px]:min-h-[44px]"
        />
      </div>
      <div className="flex gap-2 max-[700px]:grid max-[700px]:grid-cols-[1fr_1fr]">
        <button type="button" onClick={onAddClick} disabled={!canAddItem} className="inline-flex min-h-[46px] min-w-[142px] items-center justify-center gap-2 rounded-[10px] bg-greenDeep px-4 text-[13px] font-bold text-white transition-colors hover:bg-green-active active:scale-[.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green disabled:cursor-not-allowed disabled:opacity-50 max-[700px]:min-h-[44px] max-[700px]:min-w-0 max-[700px]:px-2.5 max-[700px]:text-[12px]">
          <PlusIcon className="h-4 w-4 shrink-0" />
          {isArabic ? "إضافة صنف" : "Add item"}
        </button>
        <a href="#categories" onClick={onViewAllClick} className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-[10px] border border-line bg-surface px-4 text-[13px] font-bold text-greenDeep no-underline transition-colors hover:bg-surface2 active:scale-[.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green max-[700px]:min-h-[44px] max-[700px]:px-2.5 max-[700px]:text-[12px]">
          <ListIcon className="h-4 w-4 shrink-0" />
          {isArabic ? "عرض كل الفئات" : "Show all categories"}
        </a>
      </div>
    </nav>
  );
}
