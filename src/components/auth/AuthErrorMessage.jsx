const SIGN_IN_MESSAGES = {
  "app/missing-credentials": "Enter your email and password to continue.",
  "auth/invalid-credential": "Sign-in failed. Check your email and password, then try again.",
  "auth/invalid-email": "Enter a valid email address.",
  "auth/user-disabled": "This account has been disabled. Contact the administrator.",
  "auth/too-many-requests": "Too many attempts. Wait a moment, then try again.",
  "auth/network-request-failed": "Network error. Check your connection and try again.",
  "auth/unauthorized-domain": "This site is not authorized to sign in. Contact the administrator.",
  "auth/operation-not-allowed": "Sign-in is not enabled for this account. Contact the administrator.",
  generic: "We couldn't sign you in. Try again. If the problem continues, contact the administrator."
};

const RESET_MESSAGES = {
  "auth/invalid-email": "Enter a valid email address to receive a reset link.",
  "auth/too-many-requests": "Too many reset requests. Wait a moment, then try again.",
  "auth/network-request-failed": "Network error. Check your connection and try again.",
  generic: "We couldn't send the reset link. Try again. If the problem continues, contact the administrator."
};

/** Accessible alert mapping Firebase/auth error codes to human-readable copy. */
export default function AuthErrorMessage({ code, mode = "signin" }) {
  if (!code) return null;

  const table = mode === "reset" ? RESET_MESSAGES : SIGN_IN_MESSAGES;
  const message = table[code] ?? table.generic;

  return (
    <div
      className="mt-4 flex items-start gap-2 rounded-[8px] border border-danger/50 bg-dangerSoft p-3 text-[12px] leading-6 text-danger"
      role="alert"
      aria-live="polite"
    >
      <span
        className="mt-1 grid h-3 w-3 shrink-0 place-items-center rounded-full border border-current font-sans text-[8px]"
        aria-hidden="true"
      >
        !
      </span>
      <span>{message}</span>
    </div>
  );
}
