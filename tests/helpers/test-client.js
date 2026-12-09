import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut
} from "firebase/auth";
import { terminate } from "firebase/firestore";

const readEnv = (key) =>
  import.meta.env?.[key] ?? globalThis.process?.env?.[key] ?? "";

const EMULATOR_PROJECT_ID =
  readEnv("VITE_FIREBASE_PROJECT_ID") || "demo-mazra3a";
const EMULATOR_DATABASE_ID = "inventory";

export function isEmulatorActive() {
  return (
    readEnv("VITE_USE_FIREBASE_EMULATOR") === "true"
    || Boolean(globalThis.process?.env?.FIRESTORE_EMULATOR_HOST)
  );
}

export function assertEmulatorActive() {
  if (!isEmulatorActive()) {
    throw new Error(
      "Refusing to run tests: an active Firestore emulator is required. "
        + "Set FIRESTORE_EMULATOR_HOST or VITE_USE_FIREBASE_EMULATOR=true."
    );
  }
}

assertEmulatorActive();

const { auth, db } = await import("../../src/services/firebaseConfig.js");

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

function emulatorDocumentsUrl() {
  const host = globalThis.process?.env?.FIRESTORE_EMULATOR_HOST;
  if (!host) {
    throw new Error(
      "FIRESTORE_EMULATOR_HOST is not set; admin seeding requires the emulator."
    );
  }
  return `http://${host}/v1/projects/${EMULATOR_PROJECT_ID}`
    + `/databases/${EMULATOR_DATABASE_ID}/documents`;
}

function encodeDocumentPath(path) {
  return path
    .split("/")
    .filter(Boolean)
    .map(segment => encodeURIComponent(segment))
    .join("/");
}

function toFirestoreValue(value) {
  if (value === null) return { nullValue: null };
  if (value instanceof Date) return { timestampValue: value.toISOString() };
  if (typeof value === "string") return { stringValue: value };
  if (typeof value === "boolean") return { booleanValue: value };
  if (typeof value === "number") {
    return Number.isInteger(value)
      ? { integerValue: String(value) }
      : { doubleValue: value };
  }
  if (Array.isArray(value)) {
    return { arrayValue: { values: value.map(toFirestoreValue) } };
  }
  if (typeof value === "object") {
    return {
      mapValue: {
        fields: Object.fromEntries(
          Object.entries(value)
            .filter(([, entry]) => entry !== undefined)
            .map(([key, entry]) => [key, toFirestoreValue(entry)])
        )
      }
    };
  }
  throw new Error(`Unsupported Firestore seed value: ${String(value)}`);
}

function fromFirestoreValue(value) {
  if (!value || typeof value !== "object") return null;
  if ("nullValue" in value) return null;
  if ("timestampValue" in value) return new Date(value.timestampValue);
  if ("stringValue" in value) return value.stringValue;
  if ("booleanValue" in value) return value.booleanValue;
  if ("integerValue" in value) return Number(value.integerValue);
  if ("doubleValue" in value) return Number(value.doubleValue);
  if ("arrayValue" in value) {
    return (value.arrayValue?.values ?? []).map(fromFirestoreValue);
  }
  if ("mapValue" in value) {
    return fromFirestoreFields(value.mapValue?.fields ?? {});
  }
  if ("referenceValue" in value) return value.referenceValue;
  return null;
}

function fromFirestoreFields(fields) {
  return Object.fromEntries(
    Object.entries(fields ?? {}).map(([key, entry]) => [
      key,
      fromFirestoreValue(entry)
    ])
  );
}

export async function adminSetDocument(path, data) {
  const response = await fetch(
    `${emulatorDocumentsUrl()}/${encodeDocumentPath(path)}`,
    {
      method: "PATCH",
      headers: {
        Authorization: "Bearer owner",
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        fields: Object.fromEntries(
          Object.entries(data)
            .filter(([, value]) => value !== undefined)
            .map(([key, value]) => [key, toFirestoreValue(value)])
        )
      })
    }
  );

  if (!response.ok) {
    throw new Error(
      `Admin seed failed for ${path}: ${response.status} ${await response.text()}`
    );
  }
}

export async function adminGetDocument(path) {
  const response = await fetch(
    `${emulatorDocumentsUrl()}/${encodeDocumentPath(path)}`,
    {
      headers: { Authorization: "Bearer owner" }
    }
  );

  if (response.status === 404) return null;

  if (!response.ok) {
    throw new Error(
      `Admin read failed for ${path}: ${response.status} ${await response.text()}`
    );
  }

  const body = await response.json();
  return fromFirestoreFields(body.fields ?? {});
}

export async function createTestAuthUser({
  email,
  password,
  displayName,
  permissions = [],
  isRoot = false,
  disabled = false
}) {
  const credential = await createUserWithEmailAndPassword(auth, email, password);
  const uid = credential.user.uid;

  await adminSetDocument(`users/${uid}`, {
    displayName,
    email,
    disabled,
    isRoot,
    permissions
  });

  return { uid, email, password, displayName };
}

export async function signInTestUser(email, password) {
  const credential = await signInWithEmailAndPassword(auth, email, password);
  return credential.user;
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
