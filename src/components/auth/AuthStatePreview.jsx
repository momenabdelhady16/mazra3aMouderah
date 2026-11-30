/**
 * Exposes development-only visual states for reviewing the login form.
 * The selected state and localized labels come from AuthView; the callback returns the selection there.
 * Output changes presentation only and never submits credentials or calls Firebase.
 */
export default function AuthStatePreview({
  value,
  copy,
  onChange
}) {
  const states = [["default", copy.previewDefault], ["focus", copy.previewFocus], ["error", copy.previewError], ["loading", copy.previewLoading]];
  return <details className="mx-auto mt-6 w-fit max-w-full text-xs text-muted">
 <summary className="list-none cursor-pointer text-center marker:hidden">{copy.previewTitle}</summary>
 <div className="mt-3.5 flex flex-wrap justify-center gap-x-[15px] gap-y-1.5">
 {states.map(([state, label]) => <label key={state} className="flex min-h-8 cursor-pointer items-center gap-1.5">
 <input className="accent-green desktop-pointer:cursor-pointer" type="radio" name="auth-preview-state" value={state} checked={value === state} onChange={() => onChange(state)} />
 {label}
 </label>)}
 </div>
 <p className="mt-2 text-center leading-[1.8]">{copy.previewDescription}</p>
 </details>;
}
