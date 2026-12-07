import { signInWithEmailAndPassword, signOut } from "firebase/auth";
import { terminate } from "firebase/firestore";
import { auth, db } from "../../src/services/firebaseConfig.js";

export { auth, db };

export function hasTestCredentials() {
  return Boolean(
    typeof process.env.TEST_AUTH_EMAIL === "string"
    && process.env.TEST_AUTH_EMAIL.trim()
    && typeof process.env.TEST_AUTH_PASSWORD === "string"
    && process.env.TEST_AUTH_PASSWORD
  );
}

export async function signInTestAccount() {
  if (!hasTestCredentials()) {
    return null;
  }

  const credential = await signInWithEmailAndPassword(
    auth,
    process.env.TEST_AUTH_EMAIL,
    process.env.TEST_AUTH_PASSWORD
  );

  return { auth, db, user: credential.user };
}

export async function closeTestClient() {
  if (auth.currentUser) {
    try {
      await signOut(auth);
    } catch {
      void 0;
    }
  }

  try {
    await terminate(db);
  } catch {
    void 0;
  }
}
