import { useEffect, useState } from "react";
import { observeAuthState, signInWithEmail, signOutUser } from "../services/authService";
export function useAuthController() {
  const [user, setUser] = useState(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => observeAuthState(nextUser => {
    setUser(nextUser);
    setIsAuthLoading(false);
  }), []);
  const runAuthAction = async action => {
    setError("");
    setIsSubmitting(true);
    try {
      await action();
    } catch (authError) {
      setError(authError.code ?? "generic");
    } finally {
      setIsSubmitting(false);
    }
  };
  return {
    user,
    isAuthLoading,
    isSubmitting,
    error,
    onUsernamePasswordSignIn: (email, password) => runAuthAction(() => signInWithEmail(email, password)),
    onSignOut: signOutUser
  };
}
