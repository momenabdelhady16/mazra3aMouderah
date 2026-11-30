import { UserIcon } from "../shared/Icons";

/**
 * Renders the single manager username field.
 * Value and onChange originate in LoginForm; localized labels and placeholders come from AuthView.
 * Output is the controlled username value returned to LoginForm for Firebase credential handling.
 */
export default function UsernameField({
  value,
  onChange,
  copy,
  previewState
}) {
  const errorState = previewState === "error";
  const focusPreview = previewState === "focus";
  return <div>
 <label htmlFor="username" className="mb-2 block text-md font-bold text-white">{copy.username}</label>
 <div className="relative flex items-center text-muted">
 <UserIcon className="pointer-events-none absolute start-4 h-4 w-4" />
 <input id="username" name="username" type="text" value={value} onChange={event => onChange(event.target.value)} placeholder={copy.usernamePlaceholder} dir={value ? "ltr" : undefined} autoComplete="username" required spellCheck="false" className={`min-h-[46px] w-full border border-white rounded-[9px] bg-white px-11 text-lg text-gray-900 transition placeholder:text-sm placeholder:text-muted/80 focus:border-green focus:shadow-[0_0_0_3px_#4e806426] focus:outline-none focus:ring-2 focus:ring-green/15 desktop-pointer:cursor-text ${value ? "text-right" : ""} ${errorState ? "border-honey" : focusPreview ? "border-green ring-2 ring-green/15" : "border-white"}`} />
 </div>
 </div>;
}
