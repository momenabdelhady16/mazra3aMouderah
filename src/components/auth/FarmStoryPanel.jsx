/** Farm identity panel beside the sign-in form. */
import arabicLogo from "/public/al-moudira-logo-ar.webp";
import englishLogo from "/public/al-moudira-logo-en.webp";
export default function FarmStoryPanel({
  copy
}) {
  return <aside className="auth-story relative flex min-h-[520px] items-center justify-center overflow-hidden p-[clamp(22px,_3.4vw,_44px)] max-[980px]:min-h-[600px] max-[700px]:min-h-[480px]" aria-label={copy.growWithFarm}>
 <div className="flex w-full max-w-[502px] flex-col items-center gap-12">
 <img src={arabicLogo} alt="" className="h-auto w-5/6 object-contain filter-[brightness(0)_saturate(100%)_invert(100%)_drop-shadow(-1px_-1px_1px_#ffffffde)_drop-shadow(2px_2px_2px_#0a271f99)_drop-shadow(0_0_1px_#173d3266)]" />
 <img src={englishLogo} alt="" className="h-15 w-2/3 scale-x-[1.3] object-contain filter-[brightness(0)_saturate(100%)_invert(100%)_drop-shadow(-1px_-1px_1px_#ffffffde)_drop-shadow(2px_2px_2px_#0a271f99)_drop-shadow(0_0_1px_#173d3266)]" />
 </div>
 </aside>;
}
