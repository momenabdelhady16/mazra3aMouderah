import { onAuthStateChanged, signInWithEmailAndPassword, signOut } from "firebase/auth";
import { auth } from "./firebaseApp";
export const observeAuthState = onChange => onAuthStateChanged(auth, onChange);
export async function signInWithUsername(username, password) {
  const normalizedUsername = username.trim();
  const isEmail = normalizedUsername.includes("@");
  const isRootUsername = normalizedUsername.toLowerCase() === "root";
  if (!isEmail && !isRootUsername) {
    const error = new Error("Only the root account can sign in with a username.");
    error.code = "app/unsupported-username";
    throw error;
  }
  const email = isEmail ? normalizedUsername : import.meta.env.VITE_ROOT_AUTH_EMAIL;
  if (!email) {
    const error = new Error("The root Firebase email is not configured.");
    error.code = "app/root-auth-email-not-configured";
    throw error;
  }
  const credential = await signInWithEmailAndPassword(auth, email, password);
  return credential.user;
}
export function signOutUser() {
  return signOut(auth);
}
