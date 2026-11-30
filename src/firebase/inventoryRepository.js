import { addDoc, collection, serverTimestamp } from "firebase/firestore";
import { execute, field } from "firebase/firestore/pipelines";
import { db } from "./firebaseApp";
const inventoryItems = collection(db, "inventoryItems");
export async function listInventoryItems(ownerUid) {
  const snapshot = await execute({
    pipeline: db.pipeline().collection(inventoryItems).where(field("ownerUid").equal(ownerUid))
  });
  return snapshot.results.map(result => ({
    id: result.id,
    ...result.data()
  }));
}
export async function addInventoryItem(ownerUid, item) {
  const reference = await addDoc(inventoryItems, {
    ...item,
    ownerUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });
  return reference.id;
}
