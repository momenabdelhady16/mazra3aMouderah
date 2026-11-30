/**
 * States that access is limited to the farm manager account.
 * Its localized text is passed by LoginPanel from AuthView's copy dictionary.
 * Output is a compact informational note immediately before the form actions.
 */
export default function AuthAccountNote({
  children
}) {
  return <div className="mt-4 flex items-center gap-2 text-xs text-gray-300">
 <span className="grid h-4 w-4 shrink-0 place-items-center border border-current font-sans text-[10px]" aria-hidden="true">i</span>
 {children}
 </div>;
}
