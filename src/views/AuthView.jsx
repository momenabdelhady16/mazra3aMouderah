import { useEffect, useMemo, useState } from "react";
import AuthHeader from "../components/auth/AuthHeader";
import AuthPageFooter from "../components/auth/AuthPageFooter";
import AuthStatePreview from "../components/auth/AuthStatePreview";
import FarmStoryPanel from "../components/auth/FarmStoryPanel";
import LoginPanel from "../components/auth/LoginPanel";
const authCopy = {
  ar: {
    brand: "مخزن مزرعة المديرة",
    brandDescription: "إدارة مخزون المزرعة",
    languageAction: "English",
    welcome: "مرحبًا بعودتك",
    intro: "سجّل الدخول لعرض مخزون المزرعة.",
    username: "اسم المستخدم أو البريد الإلكتروني",
    usernamePlaceholder: "أدخل البريد الإلكتروني أو اسم المستخدم",
    password: "كلمة المرور",
    passwordPlaceholder: "أدخل كلمة المرور",
    showPassword: "إظهار كلمة المرور",
    hidePassword: "إخفاء كلمة المرور",
    accountNote: "الدخول متاح لحساب مدير المزرعة فقط.",
    signIn: "تسجيل الدخول",
    signingIn: "جارٍ تسجيل الدخول…",
    growWithFarm: "مخزون مزرعة المديرة",
    copyright: "© ٢٠٢٦ مخزن مزرعة المديرة. جميع الحقوق محفوظة.",
    footerLine: "بوابة مدير المزرعة",
    previewTitle: "معاينة حالات تسجيل الدخول",
    previewDefault: "الحالة الافتراضية",
    previewFocus: "تركيز الحقل",
    previewError: "خطأ تسجيل الدخول",
    previewLoading: "إرسال النموذج",
    previewDescription: "هذه معاينة شكلية؛ بيانات الدخول لا تُرسل.",
    errors: {
      "auth/invalid-credential": "تعذّر تسجيل الدخول. تحقّق من اسم المستخدم أو البريد الإلكتروني وكلمة المرور ثم حاول مرة أخرى.",
      "auth/invalid-email": "عنوان البريد الإلكتروني المرتبط بالحساب غير صالح. تواصل مع مسؤول النظام.",
      "auth/operation-not-allowed": "طريقة تسجيل الدخول غير مفعّلة لهذا الحساب. تواصل مع مسؤول النظام.",
      "auth/unauthorized-domain": "هذا الموقع غير معتمد لتسجيل الدخول. تواصل مع مسؤول النظام.",
      "app/root-auth-email-not-configured": "حساب الدخول غير مُعدّ. تواصل مع مسؤول النظام.",
      "app/unsupported-username": "اسم المستخدم غير معتمد. أدخل البريد الإلكتروني المرتبط بحساب مدير المزرعة.",
      generic: "تعذّر تسجيل الدخول. حاول مرة أخرى. إذا استمرت المشكلة، تواصل مع مسؤول النظام."
    }
  },
  en: {
    brand: "Farm Manager's Inventory",
    brandDescription: "Farm inventory",
    languageAction: "العربية",
    welcome: "Welcome back",
    intro: "Sign in to view the farm inventory.",
    username: "Username or email",
    usernamePlaceholder: "Enter the account email or username",
    password: "Password",
    passwordPlaceholder: "Enter your password",
    showPassword: "Show password",
    hidePassword: "Hide password",
    accountNote: "Only the farm manager account can sign in.",
    signIn: "Sign in",
    signingIn: "Signing in…",
    growWithFarm: "Farm Manager's Inventory",
    copyright: "© 2026 Farm Manager's Inventory. All rights reserved.",
    footerLine: "Farm manager portal",
    previewTitle: "Preview sign-in states",
    previewDefault: "Default state",
    previewFocus: "Focused field",
    previewError: "Sign-in error",
    previewLoading: "Submitting",
    previewDescription: "Visual preview only; credentials are not submitted.",
    errors: {
      "auth/invalid-credential": "Sign-in failed. Check the username or email and password, then try again.",
      "auth/invalid-email": "The email address for this account is invalid. Contact the system administrator.",
      "auth/operation-not-allowed": "Sign-in is not enabled for this account. Contact the system administrator.",
      "auth/unauthorized-domain": "This site is not authorized to sign in. Contact the system administrator.",
      "app/root-auth-email-not-configured": "The sign-in account is not configured. Contact the system administrator.",
      "app/unsupported-username": "That username is not supported. Enter the email address for the farm manager account.",
      generic: "We couldn't sign you in. Try again. If the problem continues, contact the system administrator."
    }
  }
};

/**
 * Composes the login screen from reusable page components.
 * Inputs come from App's auth controller (credentials, loading, and error state).
 * Language state is owned here and sent to the header and all copy-driven components.
 * Output is the complete login surface rendered in the SPA before authentication succeeds.
 */
export default function AuthView({
  error,
  isSubmitting,
  onUsernamePasswordSignIn,
}) {
  const [language, setLanguage] = useState(() => localStorage.getItem("mazra3a-language") || "ar");
  const [previewState, setPreviewState] = useState("default");
  const copy = useMemo(() => authCopy[language] ?? authCopy.ar, [language]);
  const direction = language === "ar" ? "rtl" : "ltr";
  const errorMessage = error ? copy.errors[error] ?? copy.errors.generic : "";
  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = direction;
    localStorage.setItem("mazra3a-language", language);
  }, [direction, language]);
  return <div className="auth-page relative isolate min-h-screen bg-greenDeep bg-[image:url(/farm-courtyard.jpg)] bg-cover bg-center bg-fixed p-[20px_clamp(16px,_4vw,_56px)_18px] before:absolute before:inset-0 before:bg-greenDeep/65 before:content-[''] reduce-transparency:before:bg-greenDeep max-[700px]:bg-scroll max-[700px]:p-[12px_12px_15px]" dir={direction} lang={language} data-preview-state={previewState}>
 <div className="auth-shell relative z-10 w-[min(100%,_1320px)] m-[0_auto]">
 <AuthHeader copy={copy} language={language} onLanguageChange={() => setLanguage(current => current === "ar" ? "en" : "ar")} />
 <main className="auth-layout grid min-h-[min(740px,_calc(100vh_-_154px))] grid-cols-[minmax(0,_.94fr)_minmax(0,_1.06fr)] overflow-hidden border border-emerald-900 rounded-[19px] bg-[#ffffff33] backdrop-blur-[28px] shadow-[0_22px_64px_#0b261e55] reduce-transparency:bg-surface-raised max-[980px]:min-h-auto max-[700px]:grid-cols-[1fr] max-[700px]:rounded-[14px]">
 <LoginPanel copy={copy} error={errorMessage} isSubmitting={isSubmitting || previewState === "loading"} previewState={previewState} onUsernamePasswordSignIn={onUsernamePasswordSignIn} />
 <FarmStoryPanel copy={copy} />
 </main>
 <AuthPageFooter copy={copy} />
 {import.meta.env.DEV && <AuthStatePreview value={previewState} copy={copy} onChange={setPreviewState} />}
 </div>
 </div>;
}
