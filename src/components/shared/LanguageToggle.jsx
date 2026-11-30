/**
 * Provides the visible Arabic/English switch for the authentication page.
 * Inputs are the current language label and change callback from AuthView.
 * Output is one accessible button that sends the user's language choice back to AuthView.
 */
export default function LanguageToggle({
  label,
  onChange,
  variant = "default"
}) {
  const appearance = variant === "onDark" ? "border-[#ffffff52] bg-[#ffffff14] text-white hover:bg-[#ffffff25]" : "border-line bg-white text-greenDeep hover:bg-surface";
  return <button type="button" className={`language-toggle min-h-10 border rounded-[9px] p-[7px_13px] text-[16px] font-bold max-[700px]:min-h-[38px] max-[700px]:p-[6px_9px] max-[700px]:text-[12px] ${appearance}`} onClick={onChange} aria-label={label}>
 {label}
 </button>;
}
