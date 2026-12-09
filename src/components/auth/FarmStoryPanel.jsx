/** Farm identity panel beside the sign-in form. */
export default function FarmStoryPanel() {
  return (
    <aside
      className="relative flex min-h-[480px] items-center justify-center overflow-hidden p-[clamp(22px,3.4vw,44px)] sm:min-h-[520px]"
      aria-label="Farm Manager's Inventory"
    >
      <div className="flex w-full max-w-[502px] flex-col items-center gap-12">
        <img
          src="/al-moudira-logo-ar.webp"
          alt=""
          className="h-auto w-5/6 object-contain filter-[brightness(0)_saturate(100%)_invert(100%)_drop-shadow(-1px_-1px_1px_#ffffffde)_drop-shadow(2px_2px_2px_#0a271f99)_drop-shadow(0_0_1px_#173d3266)]"
        />
        <img
          src="/al-moudira-logo-en.webp"
          alt=""
          className="h-15 w-2/3 scale-x-[1.3] object-contain filter-[brightness(0)_saturate(100%)_invert(100%)_drop-shadow(-1px_-1px_1px_#ffffffde)_drop-shadow(2px_2px_2px_#0a271f99)_drop-shadow(0_0_1px_#173d3266)]"
        />
      </div>
    </aside>
  );
}
