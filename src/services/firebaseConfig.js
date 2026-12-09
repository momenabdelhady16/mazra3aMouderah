import { getApp, getApps, initializeApp } from "firebase/app";
import { connectAuthEmulator, getAuth } from "firebase/auth";
import { connectFirestoreEmulator, getFirestore } from "firebase/firestore";

const readEnv = (key) =>
  import.meta.env?.[key] ?? globalThis.process?.env?.[key] ?? "";

const emulatorHost = globalThis.process?.env?.FIRESTORE_EMULATOR_HOST ?? "";
const useEmulator =
  readEnv("VITE_USE_FIREBASE_EMULATOR") === "true" || Boolean(emulatorHost);

const firebaseConfig = useEmulator
  ? {
      apiKey: readEnv("VITE_FIREBASE_API_KEY") || "demo-key",
      authDomain: readEnv("VITE_FIREBASE_AUTH_DOMAIN") || "demo-mazra3a",
      projectId: readEnv("VITE_FIREBASE_PROJECT_ID") || "demo-mazra3a",
      storageBucket:
        readEnv("VITE_FIREBASE_STORAGE_BUCKET") || "demo-mazra3a.appspot.com",
      messagingSenderId:
        readEnv("VITE_FIREBASE_MESSAGING_SENDER_ID") || "000000000000",
      appId: readEnv("VITE_FIREBASE_APP_ID") || "1:000000000000:web:demo",
    }
  : {
      apiKey: readEnv("VITE_FIREBASE_API_KEY"),
      authDomain: readEnv("VITE_FIREBASE_AUTH_DOMAIN"),
      projectId: readEnv("VITE_FIREBASE_PROJECT_ID"),
      storageBucket: readEnv("VITE_FIREBASE_STORAGE_BUCKET"),
      messagingSenderId: readEnv("VITE_FIREBASE_MESSAGING_SENDER_ID"),
      appId: readEnv("VITE_FIREBASE_APP_ID"),
    };

const REQUIRED_KEYS = ["apiKey", "authDomain", "projectId", "appId"];

const missingConfig = REQUIRED_KEYS.filter(
  (key) => typeof firebaseConfig[key] !== "string" || !firebaseConfig[key].trim()
);

if (missingConfig.length > 0) {
  throw new Error(`Firebase config is missing: ${missingConfig.join(", ")}`);
}

export const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app, "inventory");

if (useEmulator) {
  connectAuthEmulator(auth, "http://127.0.0.1:9099", {
    disableWarnings: true,
  });
  connectFirestoreEmulator(db, "127.0.0.1", 8080);
}
