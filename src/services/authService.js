import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
} from "firebase/auth";
import { auth } from "./firebaseConfig";

function createAuthError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

export function observeAuthState(onChange) {
  return onAuthStateChanged(auth, onChange);
}

export async function signInWithUsername(username, password) {
  const normalizedUsername = typeof username === "string" ? username.trim() : "";

  if (!normalizedUsername || typeof password !== "string" || !password) {
    throw createAuthError(
      "app/missing-credentials",
      "Username/email and password are required."
    );
  }

  const isEmail = normalizedUsername.includes("@");
  const isRootUsername = normalizedUsername.toLowerCase() === "root";

  if (!isEmail && !isRootUsername) {
    throw createAuthError(
      "app/unsupported-username",
      "Only the root account can sign in with a username."
    );
  }

  const rootEmail =
    typeof import.meta.env.VITE_ROOT_AUTH_EMAIL === "string"
      ? import.meta.env.VITE_ROOT_AUTH_EMAIL.trim()
      : "";

  const email = isEmail ? normalizedUsername : rootEmail;

  if (!email) {
    throw createAuthError(
      "app/root-auth-email-not-configured",
      "The root Firebase email is not configured."
    );
  }

  const credential = await signInWithEmailAndPassword(auth, email, password);
  return credential.user;
}

export function signOutUser() {
  return signOut(auth);
}