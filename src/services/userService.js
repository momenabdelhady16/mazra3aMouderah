import { collection, doc, getDoc, getDocs } from "firebase/firestore";
import { db } from "./firebaseConfig.js";
import { InventoryModelError } from "../models/inventoryModel.js";

export const USER_PERMISSIONS = [
  "read",
  "create",
  "restock",
  "dispense",
  "edit",
  "adjust",
  "delete",
  "reports",
  "viewCost"
];

function mapUserProfile(uid, data) {
  const permissions = Array.isArray(data?.permissions)
    ? [
        ...new Set(
          data.permissions.filter(
            permission =>
              typeof permission === "string" && USER_PERMISSIONS.includes(permission)
          )
        )
      ]
    : [];

  return {
    uid,
    displayName: typeof data?.displayName === "string" ? data.displayName.trim() : "",
    email: typeof data?.email === "string" ? data.email.trim() : "",
    disabled: data?.disabled !== false,
    isRoot: data?.isRoot === true,
    permissions
  };
}

export async function getUserProfile(uid) {
  if (typeof uid !== "string" || !uid.trim()) {
    throw new InventoryModelError("inventory/user-uid-required");
  }
  const snapshot = await getDoc(doc(db, "users", uid));
  if (!snapshot.exists()) return null;
  return mapUserProfile(snapshot.id, snapshot.data());
}

export async function listUsersForReports() {
  const snapshot = await getDocs(collection(db, "users"));
  return snapshot.docs
    .map(userDoc => mapUserProfile(userDoc.id, userDoc.data()))
    .sort((a, b) => a.displayName.localeCompare(b.displayName, "en"));
}
