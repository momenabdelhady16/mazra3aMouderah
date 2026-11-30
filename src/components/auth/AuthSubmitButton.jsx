/**
 * Renders the primary login action and its loading state.
 * isSubmitting and localized labels come from the auth controller and AuthView.
 * Output submits LoginForm when idle and prevents duplicate clicks while Firebase responds.
 */
export default function AuthSubmitButton({
  isSubmitting,
  copy
}) {
  return <button className="mt-[18px] flex min-h-[46px] w-full items-center justify-center gap-4 border-0 rounded-[9px] bg-greenDeep px-5 text-sm font-bold text-white shadow-none transition-[background-color,transform,box-shadow] duration-150 hover:bg-green active:scale-[.985] disabled:cursor-wait disabled:bg-greenDeep/70 disabled:shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green focus-visible:ring-offset-2 desktop-pointer:cursor-[url('/leaf-cursor.svg')_7_4,_pointer]" type="submit" disabled={isSubmitting}>
 {isSubmitting && <span className="flex items-center gap-2.5">
 <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white motion-reduce:animate-none" aria-hidden="true" />
 {copy.signingIn}
 </span>}
 {!isSubmitting && <span>{copy.signIn}</span>}
 </button>;
}
