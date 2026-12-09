import { useState } from "react";
import Input from "../ui/Input";
import Button from "../ui/Button";
import { UserIcon } from "../ui/Icons";
import AuthAccountNote from "./AuthAccountNote";
import AuthErrorMessage from "./AuthErrorMessage";
import AuthSubmitButton from "./AuthSubmitButton";
import PasswordField from "./PasswordField";

const NEUTRAL_RESET_MESSAGE =
  "If an account exists for this email, a password reset link has been sent.";

const ACTIONABLE_RESET_CODES = new Set([
  "auth/invalid-email",
  "auth/too-many-requests",
  "auth/network-request-failed"
]);

/**
 * Owns the email/password and inline password-reset form state.
 * Sign-in and reset callbacks come from AuthContext via LoginPage.
 */
export default function LoginForm({ onSignIn, onSendPasswordReset }) {
  const [mode, setMode] = useState("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errorCode, setErrorCode] = useState("");
  const [resetMessage, setResetMessage] = useState("");
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [isResetting, setIsResetting] = useState(false);

  const isResetMode = mode === "reset";
  const isSubmitting = isSigningIn || isResetting;

  const goToReset = () => {
    setMode("reset");
    setErrorCode("");
    setResetMessage("");
    setPassword("");
  };

  const goToSignIn = () => {
    setMode("signin");
    setErrorCode("");
    setResetMessage("");
  };

  const handleSignIn = async (event) => {
    event.preventDefault();
    if (isSubmitting) return;
    setErrorCode("");
    setResetMessage("");
    setIsSigningIn(true);
    try {
      await onSignIn(email, password);
    } catch (error) {
      setErrorCode(error?.code ?? "generic");
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleReset = async (event) => {
    event.preventDefault();
    if (isSubmitting) return;
    setErrorCode("");
    setResetMessage("");
    if (!email.trim() || !email.includes("@")) {
      setErrorCode("auth/invalid-email");
      return;
    }
    setIsResetting(true);
    try {
      await onSendPasswordReset(email);
      setResetMessage(NEUTRAL_RESET_MESSAGE);
    } catch (error) {
      const code = error?.code ?? "generic";
      if (code === "app/missing-credentials" || code === "auth/missing-email") {
        setErrorCode("auth/invalid-email");
      } else if (ACTIONABLE_RESET_CODES.has(code)) {
        setErrorCode(code);
      } else {
        setResetMessage(NEUTRAL_RESET_MESSAGE);
      }
    } finally {
      setIsResetting(false);
    }
  };

  return (
    <form
      className="mt-6"
      onSubmit={isResetMode ? handleReset : handleSignIn}
      noValidate
    >
      <div>
        <label htmlFor="email" className="mb-2 block text-[14px] font-bold text-white">
          Email
        </label>
        <Input
          id="email"
          name="email"
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="Enter your email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          required
          disabled={isSubmitting}
          className="text-[16px]"
          style={{ minHeight: 46 }}
          leadingIcon={<UserIcon className="h-4 w-4" />}
        />
      </div>

      {isResetMode ? (
        <>
          <p className="mt-4 text-[13px] leading-relaxed text-[#d6e2d6]">
            Enter your account email and we will send a password reset link.
          </p>
          <AuthErrorMessage code={errorCode} mode="reset" />
          {resetMessage ? (
            <div
              role="status"
              className="mt-4 rounded-[8px] border border-green/40 bg-surface-raised p-3 text-[12px] leading-6 text-greenDeep"
            >
              {resetMessage}
            </div>
          ) : null}
          <Button
            type="submit"
            size="lg"
            isLoading={isResetting}
            className="mt-[18px] w-full"
            style={{ minHeight: 46 }}
          >
            {isResetting ? "Sending reset link…" : "Send Reset Link"}
          </Button>
          <button
            type="button"
            onClick={goToSignIn}
            disabled={isSubmitting}
            className="mt-3 inline-flex min-h-11 w-full items-center justify-center text-center text-[12px] font-bold text-[#d6e2d6] underline-offset-2 hover:text-white hover:underline disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-[3px] focus-visible:outline-[#4e8064] focus-visible:outline-offset-[3px] sm:min-h-9"
          >
            Back to Sign In
          </button>
        </>
      ) : (
        <>
          <PasswordField value={password} onChange={setPassword} disabled={isSubmitting} />
          <AuthAccountNote />
          <AuthErrorMessage code={errorCode} mode="signin" />
          <AuthSubmitButton isSubmitting={isSubmitting} />
          <button
            type="button"
            onClick={goToReset}
            disabled={isSubmitting}
            className="mt-3 inline-flex min-h-11 w-full items-center justify-center text-center text-[12px] font-bold text-[#d6e2d6] underline-offset-2 hover:text-white hover:underline disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-[3px] focus-visible:outline-[#4e8064] focus-visible:outline-offset-[3px] sm:min-h-9"
          >
            Forgot password?
          </button>
        </>
      )}
    </form>
  );
}
