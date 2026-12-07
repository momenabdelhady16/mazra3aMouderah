import LanguageToggle from "../shared/LanguageToggle";

/** Product identity and account actions for the authenticated workspace. */
export default function Header({ user, language, onLanguageChange, onSignOut }) {
  const isArabic = language === "ar";

  return (
    <header className="border-b border-line bg-surface-raised">
      <div className="mx-auto flex min-h-[82px] w-full max-w-[1380px] items-center justify-between gap-5 px-[clamp(16px,_4vw,_54px)] max-[700px]:min-h-[68px] max-[700px]:gap-3 max-[700px]:px-4">
        <a href="#categories" className="flex min-w-0 items-center gap-3.5 rounded-lg text-greenDeep no-underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-green" aria-label={isArabic ? "مخزن مزرعة المديرة، الصفحة الرئيسية" : "Farm Manager's Inventory, home"}>
          <span className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-[13px] bg-white p-1 shadow-[0_3px_12px_#25493612] max-[700px]:h-10 max-[700px]:w-10 max-[700px]:rounded-[11px]">
            <img src={isArabic ? "/al-moudira-logo-ar.webp" : "/al-moudira-logo-en.webp"} alt="" className="h-full w-full object-contain" />
          </span>
          <span className="min-w-0">
            <strong className="block truncate text-[16px] font-extrabold leading-tight tracking-[-.02em] max-[700px]:text-[14px] max-[390px]:max-w-[150px] max-[390px]:text-[12px]">
              {isArabic ? "مخزن مزرعة المديرة" : "Farm Manager's Inventory"}
            </strong>
            <span className="mt-1 block text-[11px] text-muted max-[700px]:text-[10px]">{isArabic ? "إدارة مستلزمات المزرعة" : "Farm supply management"}</span>
          </span>
        </a>

        <div className="flex shrink-0 items-center gap-2.5 max-[700px]:gap-1.5">
          {user?.email && <span className="max-w-[210px] truncate text-[12px] text-muted max-[980px]:hidden" dir="ltr" title={user.email}>{user.email}</span>}
          <LanguageToggle label={isArabic ? "English" : "العربية"} onChange={onLanguageChange} />
          <button type="button" onClick={onSignOut} className="min-h-10 rounded-[9px] px-3 text-[13px] font-bold text-greenDeep transition-colors hover:bg-surface active:scale-[.98] max-[700px]:min-h-[38px] max-[700px]:px-2 max-[700px]:text-[11px]">
            {isArabic ? "تسجيل الخروج" : "Sign out"}
          </button>
        </div>
      </div>
    </header>
  );
}
