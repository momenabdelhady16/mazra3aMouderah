/**
 * Presents a localized authentication error returned by the auth controller.
 * The message originates in AuthView after translating the Firebase error code.
 * Output is an alert announced to the login form user; it does not change auth state.
 */
export default function AuthErrorMessage({
  message
}) {
  return <div className={`${message ? "flex" : "hidden"} mt-4 items-start gap-2 rounded-[8px] border border-honey bg-honeySoft p-3 text-xs leading-6 text-ink`} role="alert" aria-live="polite">
 <span className="mt-1 grid h-3 w-3 shrink-0 place-items-center rounded-full border border-current font-sans text-[8px]" aria-hidden="true">!</span>
 <span>{message}</span>
 </div>;
}
