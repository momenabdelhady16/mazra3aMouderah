/** Closing line below the sign-in workspace. */
export default function AuthPageFooter({
  copyright = "© 2026 Farm Manager's Inventory. All rights reserved.",
  footerLine = "Farm inventory portal"
}) {
  return (
    <footer className="flex flex-col gap-0.5 pt-2.5 text-center text-[10px] text-[#e0e9df] sm:flex-row sm:justify-between sm:gap-[15px] sm:pt-[13px] sm:text-left">
      <span>{copyright}</span>
      <span>{footerLine}</span>
    </footer>
  );
}
