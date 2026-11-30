import { useState } from "react";
import { EyeIcon, LockIcon } from "../shared/Icons";

/**
 * Renders a semantic password field with an accessible visibility toggle.
 * The value and change callback originate in LoginForm; the localized action labels come from AuthView.
 * Output returns the controlled password to LoginForm without placing it in the DOM outside the input.
 */
export default function PasswordField({
  value,
  onChange,
  copy,
  previewState
}) {
  const [isVisible, setIsVisible] = useState(false);
  const errorState = previewState === "error";
  return <div className="mt-4">
 <label htmlFor="password" className="mb-2 block text-md font-bold text-white">{copy.password}</label>
 <div className="relative flex items-center text-muted">
 <LockIcon className="pointer-events-none absolute start-4 h-4 w-4" />
 <input id="password" name="password" type={isVisible ? "text" : "password"} value={value} onChange={event => onChange(event.target.value)} placeholder={copy.passwordPlaceholder} autoComplete="current-password" autoCapitalize="off" required className={`min-h-[46px] w-full border border-white rounded-[9px] bg-white ps-11 pe-14 text-lg text-gray-900 transition placeholder:text-sm placeholder:text-muted/80 focus:border-green focus:shadow-[0_0_0_3px_#4e806426] focus:outline-none focus:ring-2 focus:ring-green/15 desktop-pointer:cursor-text ${errorState ? "border-honey" : "border-white"}`} />
 <button type="button" className="absolute end-1.5 top-1 grid h-10 w-10 place-items-center rounded-[9px] text-muted hover:bg-surface2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green desktop-pointer:cursor-[url('/leaf-cursor.svg')_7_4,_pointer]" aria-label={isVisible ? copy.hidePassword : copy.showPassword} aria-pressed={isVisible} onClick={() => setIsVisible(visible => !visible)}>
 <EyeIcon className="h-[17px] w-[17px]" isVisible={isVisible} />
 </button>
 </div>
 </div>;
}
