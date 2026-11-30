import LanguageToggle from "../shared/LanguageToggle";

/** Sign-in masthead with farm identity and language control. */
export default function AuthHeader({
  copy,
  onLanguageChange
}) {
  return <header className="auth-header flex min-h-[78px] items-center justify-between gap-[18px] mb-[22px] border-b border-[#ffffff38] text-white max-[700px]:min-h-16 max-[700px]:mb-[13px]">
 <div className="auth-brand flex min-w-0 items-center gap-3 [&_img]:w-12 [&_img]:h-12 [&_img]:flex-none [&_img]:rounded-[12px] [&_img]:bg-white [&_img]:object-contain [&_strong]:block [&_small]:block [&_strong]:text-[15px] [&_strong]:leading-[1.3] [&_small]:mt-[3px] [&_small]:text-[#d6e2d6] [&_small]:text-[11px] max-[700px]:gap-2 max-[700px]:[&_img]:w-10 max-[700px]:[&_img]:h-10 max-[700px]:[&_img]:rounded-[10px] max-[700px]:[&_strong]:max-w-[29ch] max-[700px]:[&_strong]:text-[12px] max-[700px]:[&_small]:text-[10px]" aria-label={copy.brand}>
 <span><strong>{copy.brand}</strong><small>{copy.brandDescription}</small></span>
 </div>
 <div className="auth-header-actions flex items-center gap-[14px] max-[700px]:gap-[7px]">
        <LanguageToggle label={copy.languageAction} onChange={onLanguageChange} variant="onDark" />
 </div>
 </header>;
}
