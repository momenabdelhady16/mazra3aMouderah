/** Waiting state while Firebase restores the current session. */
export default function AuthLoadingScreen({
  language = localStorage.getItem("mazra3a-language") || "ar"
}) {
  const isArabic = language === "ar";
  return <main className="loading-screen grid min-h-screen place-items-center bg-surface p-6 text-greenDeep [&_div]:flex [&_div]:items-center [&_div]:gap-3 [&_div]:border [&_div]:border-line [&_div]:rounded-[12px] [&_div]:bg-white [&_div]:p-[18px_22px] [&_span]:w-[18px] [&_span]:h-[18px] [&_span]:border [&_span]:border-[#4e806455] [&_span]:border-green [&_span]:rounded-full [&_span]:animate-spin" dir={isArabic ? "rtl" : "ltr"}>
 <div role="status">
 <span aria-hidden="true" />
 <strong>{isArabic ? "جارٍ التحقق من تسجيل الدخول…" : "Checking your sign-in…"}</strong>
 </div>
 </main>;
}
