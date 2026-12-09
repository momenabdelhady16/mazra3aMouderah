import {
  onAuthStateChanged,
  sendPasswordResetEmail,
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

function normalizeEmail(email) {
  return typeof email === "string" ? email.trim() : "";
}

export async function signInWithEmail(email, password) {
  const normalizedEmail = normalizeEmail(email);

  if (!normalizedEmail || typeof password !== "string" || !password) {
    throw createAuthError(
      "app/missing-credentials",
      "Email and password are required."
    );
  }

  if (!normalizedEmail.includes("@")) {
    throw createAuthError("auth/invalid-email", "Enter a valid email address.");
  }

  const credential = await signInWithEmailAndPassword(
    auth,
    normalizedEmail,
    password
  );
  return credential.user;
}

export async function sendPasswordReset(email) {
  const normalizedEmail = normalizeEmail(email);

  if (!normalizedEmail || !normalizedEmail.includes("@")) {
    throw createAuthError("auth/invalid-email", "Enter a valid email address.");
  }

  await sendPasswordResetEmail(auth, normalizedEmail);
}

export async function signOutUser() {
  try {
    await signOut(auth);
  } catch {
    return;
  }
}