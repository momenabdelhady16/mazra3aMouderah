import { useState } from "react";
import AuthAccountNote from "./AuthAccountNote";
import AuthErrorMessage from "./AuthErrorMessage";
import AuthSubmitButton from "./AuthSubmitButton";
import PasswordField from "./PasswordField";
import UsernameField from "./UsernameField";

/**
 * Owns the login form's local field state and submit event.
 * Copy comes from AuthView; submit callback and loading/error state come from the auth controller.
 * On submit it sends username and password to the controller, which forwards them to Firebase Auth.
 */
export default function LoginForm({
  copy,
  error,
  isSubmitting,
  onSubmit,
  previewState
}) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const visibleError = error || (previewState === "error" ? copy.errors["auth/invalid-credential"] : "");
  const handleSubmit = event => {
    event.preventDefault();
    onSubmit(username, password);
  };
  return <form className="mt-6" onSubmit={handleSubmit}>
 <UsernameField value={username} onChange={setUsername} copy={copy} previewState={previewState} />
 <PasswordField value={password} onChange={setPassword} copy={copy} previewState={previewState} />
 <AuthAccountNote>{copy.accountNote}</AuthAccountNote>
 <AuthErrorMessage message={visibleError} />
 <AuthSubmitButton isSubmitting={isSubmitting} copy={copy} />
 </form>;
}
