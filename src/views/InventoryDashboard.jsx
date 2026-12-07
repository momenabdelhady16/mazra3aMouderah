import { useEffect, useState } from "react";
import AddItemModal from "../components/inventory/AddItemModal";
import CategoryInventoryPage from "../components/inventory/CategoryInventoryPage";
import CategoryTile from "../components/inventory/CategoryTile";
import Header from "../components/inventory/Header";
import NavBar from "../components/inventory/NavBar";

export default function InventoryDashboard({
  isAddItemOpen,
  searchTerm,
  categories,
  visibleCategories,
  categoryCountLabel,
  selectedCategory,
  selectedCategoryItems,
  isLoadingCategories,
  isLoadingItems,
  itemsError,
  categoriesError,
  onAddClick,
  onCloseAddItem,
  onSearchChange,
  onViewAllClick,
  onSaveItem,
  onDeleteItem,
  onRetryLoad,
  user,
  onSignOut
}) {
  const [language, setLanguage] = useState(() => localStorage.getItem("mazra3a-language") || "ar");
  const isArabic = language === "ar";
  const isPermissionDenied = itemsError === "permission-denied" || itemsError === "firestore/permission-denied";
  const inventoryError = isArabic
    ? isPermissionDenied ? "رفضت صلاحيات Firestore قراءة بيانات المخزون. راجع قواعد قاعدة البيانات." : "تعذر تحميل بيانات المخزون من Firestore."
    : isPermissionDenied ? "Firestore rules denied access to inventory data. Check the database rules." : "Could not load inventory data from Firestore.";

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = isArabic ? "rtl" : "ltr";
    localStorage.setItem("mazra3a-language", language);
  }, [isArabic, language]);

  const displayCategoryCount = isLoadingCategories && categories.length === 0
    ? isArabic ? "جارٍ التحميل…" : "Loading…"
    : isArabic
      ? categoryCountLabel
      : `${visibleCategories.length} ${visibleCategories.length === 1 ? "category" : "categories"}`;

  return (
    <div className="min-h-screen bg-page text-ink" dir={isArabic ? "rtl" : "ltr"} lang={language}>
      <Header
        user={user}
        language={language}
        onLanguageChange={() => setLanguage(current => current === "ar" ? "en" : "ar")}
        onSignOut={onSignOut}
      />

      <main id="inventory" className="mx-auto w-full max-w-[1380px] px-[clamp(16px,_4vw,_54px)] pb-14 pt-[clamp(22px,_4vw,_48px)] max-[700px]:px-4 max-[700px]:pt-5">
        {selectedCategory ? (
          <CategoryInventoryPage
            category={selectedCategory}
            items={selectedCategoryItems}
            isLoadingItems={isLoadingItems}
            itemsError={itemsError}
            language={language}
            onAddItem={onAddClick}
            onDeleteItem={onDeleteItem}
            onRetryLoad={onRetryLoad}
          />
        ) : (
          <>
            <section
              className="relative isolate flex min-h-[310px] flex-col justify-between overflow-hidden rounded-[24px] bg-greenDeep bg-[image:url(/farm-courtyard.jpg)] bg-cover bg-[center_48%] px-[clamp(24px,_5vw,_64px)] py-[clamp(25px,_4vw,_44px)] text-white shadow-[0_20px_48px_#25493624] before:absolute before:inset-0 before:bg-greenDeep/75 before:content-[''] reduce-transparency:before:bg-greenDeep max-[700px]:min-h-[350px] max-[700px]:rounded-[19px] max-[700px]:bg-[center_35%] max-[700px]:px-5 max-[700px]:py-5"
              aria-labelledby="farm-hero-title"
            >
              <div className="relative z-10 flex items-start justify-between gap-5 max-[700px]:flex-col">
                <div className="max-w-[570px] pt-2 max-[700px]:pt-0">
                  <h1 id="farm-hero-title" className="m-0 max-w-[16ch] text-[clamp(30px,_4.2vw,_52px)] font-extrabold leading-[1.17] tracking-[-.035em] text-balance max-[700px]:text-[32px]">
                    {isArabic ? "الصفحة الرئيسية" : "Home page"}
                  </h1>
                </div>
              </div>
              <NavBar
                language={language}
                onAddClick={onAddClick}
                canAddItem={categories.length > 0}
                searchTerm={searchTerm}
                onSearchChange={onSearchChange}
                onViewAllClick={onViewAllClick}
              />
            </section>

            <section className="mt-10 max-[700px]:mt-8" aria-labelledby="category-list-title">
              <div className="mb-5 flex items-end justify-between gap-4 max-[700px]:mb-3 max-[440px]:items-start">
                <div>
                  <h2 id="category-list-title" className="m-0 text-[clamp(22px,_2.2vw,_29px)] font-extrabold leading-tight tracking-[-.03em] text-greenDeep max-[700px]:text-[21px]">
                    {isArabic ? "فئات المخزون" : "Inventory categories"}
                  </h2>
                  <p className="mb-0 mt-1.5 text-[13px] text-muted max-[700px]:max-w-[31ch] max-[700px]:text-[12px]">
                    {isArabic ? "اختر فئة لمراجعة الأصناف المسجلة فيها." : "Choose a category to review its recorded items."}
                  </p>
                </div>
                <span className="shrink-0 rounded-full bg-surface2 px-3.5 py-2 text-[12px] font-bold text-greenDeep max-[390px]:px-2.5 max-[390px]:text-[10px]">
                  {displayCategoryCount}
                </span>
              </div>

              {itemsError && (
                <div role="alert" className="mb-4 rounded-[14px] border border-danger/25 bg-dangerSoft px-5 py-4 text-center">
                  <strong className="block text-[14px] text-danger">{inventoryError}</strong>
                  <span className="mt-1 block text-[12px] text-muted">
                    {isArabic ? "لم نعرض أعدادًا أو أصنافًا لأن قراءة البيانات لم تنجح." : "Counts and items are hidden because the data could not be read."}
                  </span>
                  <code dir="ltr" className="mt-2 block text-[11px] text-danger">{itemsError}</code>
                  <button type="button" onClick={onRetryLoad} className="mt-3 min-h-10 rounded-[9px] bg-danger px-4 text-[12px] font-bold text-white transition-colors hover:bg-danger/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger">
                    {isArabic ? "إعادة المحاولة" : "Try again"}
                  </button>
                </div>
              )}
              {categoriesError && (
                <div role="alert" className="mb-4 rounded-[14px] border border-danger/25 bg-dangerSoft px-5 py-3 text-center text-[12px] text-danger">
                  {isArabic ? "تعذر تحميل تعريفات الفئات من Firestore." : "Could not load category definitions from Firestore."}
                  <code dir="ltr" className="mt-1 block text-[11px]">{categoriesError}</code>
                  <button type="button" onClick={onRetryLoad} className="mt-3 min-h-10 rounded-[9px] bg-danger px-4 text-[12px] font-bold text-white transition-colors hover:bg-danger/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger">
                    {isArabic ? "إعادة المحاولة" : "Try again"}
                  </button>
                </div>
              )}

              {itemsError || categoriesError ? null : isLoadingCategories && categories.length === 0 ? (
                <ul aria-label={isArabic ? "جارٍ تحميل الفئات" : "Loading categories"} className="grid list-none grid-cols-2 gap-x-8 rounded-[16px] bg-surface-raised px-5 max-[700px]:grid-cols-1 max-[700px]:gap-x-0 max-[700px]:px-4" aria-busy="true">
                  {Array.from({ length: 6 }, (_, index) => (
                    <li key={index} className="flex min-h-[68px] items-center justify-between gap-4 border-b border-line" aria-hidden="true">
                      <span className="h-3 w-[min(180px,_55%)] animate-pulse rounded bg-skeleton motion-reduce:animate-none" />
                      <span className="h-3 w-12 animate-pulse rounded bg-skeleton motion-reduce:animate-none" />
                    </li>
                  ))}
                </ul>
              ) : visibleCategories.length > 0 ? (
                <ul className="grid list-none grid-cols-2 gap-x-8 rounded-[16px] bg-surface-raised px-5 shadow-[0_6px_24px_#2549360a] max-[700px]:grid-cols-1 max-[700px]:gap-x-0 max-[700px]:px-4">
                  {visibleCategories.map(category => (
                    <CategoryTile
                      key={category.id}
                      category={category}
                      language={language}
                    />
                  ))}
                </ul>
              ) : (
                <div role="status" className="rounded-[16px] bg-surface-raised px-5 py-8 text-center">
                  <h3 className="m-0 text-[17px] font-bold text-greenDeep">
                    {searchTerm
                      ? isArabic ? "لا توجد فئات تطابق البحث" : "No categories match your search"
                      : isArabic ? "لا توجد بيانات للعرض" : "No data to display"}
                  </h3>
                  {searchTerm && <p className="mb-4 mt-1 text-[13px] text-muted">{isArabic ? "غيّر عبارة البحث للعثور على فئة." : "Try a different search term."}</p>}
                  {searchTerm && (
                    <button type="button" onClick={onViewAllClick} className="min-h-11 rounded-[10px] bg-surface2 px-4 text-[13px] font-bold text-greenDeep transition-colors hover:bg-mint-hover active:scale-[.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green">
                      {isArabic ? "عرض كل الفئات" : "Show all categories"}
                    </button>
                  )}
                </div>
              )}
            </section>
          </>
        )}

        <footer className="pb-2 pt-7 text-[11px] text-muted">{isArabic ? "مخزن مزرعة المديرة" : "Farm Manager's Inventory"}</footer>
      </main>

      {isAddItemOpen && (
        <AddItemModal
          onClose={onCloseAddItem}
          onSaveItem={onSaveItem}
          language={language}
          categoryList={categories}
          initialCategoryId={selectedCategory?.id ?? ""}
        />
      )}
    </div>
  );
}
