import { db } from "@/lib/firebase";
import { collection, getDocs } from "firebase/firestore";

export async function testFirebaseConnection() {
  try {
    await getDocs(collection(db, "users"));
    console.log("✅ Firebase Firestore connected successfully!");
  } catch (error) {
    console.error("❌ Firebase connection failed:", error);
  }
}
