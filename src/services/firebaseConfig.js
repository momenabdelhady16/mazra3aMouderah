import { getApp, getApps, initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyDlTwW2o0jqiUCRpIAzm0N1X1mmDfOmvVg",
  authDomain: "moderah.firebaseapp.com",
  projectId: "moderah",
  storageBucket: "moderah.firebasestorage.app",
  messagingSenderId: "697196648698",
  appId: "1:697196648698:web:532708098ecd1b808e9143",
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