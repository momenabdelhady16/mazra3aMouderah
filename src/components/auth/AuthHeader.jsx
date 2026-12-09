/** English LTR sign-in masthead with the farm identity. No language switch. */
export default function AuthHeader({
  title = "Farm Manager's Inventory",
  subtitle = "Farm inventory"
}) {
  return (
    <header className="mb-[22px] flex min-h-16 items-center justify-between gap-[18px] border-b border-white/22 text-white sm:min-h-[78px]">
      <div className="flex min-w-0 items-center gap-3">
        <span className="min-w-0">
          <strong className="block max-w-[29ch] truncate text-[12px] leading-[1.3] sm:text-[15px]">
            {title}
          </strong>
          <small className="mt-[3px] block text-[10px] text-[#d6e2d6] sm:text-[11px]">
            {subtitle}
          </small>
        </span>
      </div>
    </header>
  );
}
