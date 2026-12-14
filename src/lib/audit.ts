import { addDoc, collection, doc, getDoc, serverTimestamp } from "firebase/firestore";
import type { User } from "firebase/auth";
import { auth, db } from "@/lib/firebase";

let cached: { uid: string; name: string } | null = null;

async function currentName(u: User) {
  if (cached?.uid === u.uid) return cached.name;
  let name = u.displayName ?? u.email ?? "Unknown";
  try {
    const snap = await getDoc(doc(db, "users", u.uid)); // reading your own user doc is allowed
    const n = snap.data()?.["name"];
    if (n) name = n;
  } catch {
    /* fall back to email */
  }
  cached = { uid: u.uid, name };
  return name;
}

/** Call without await: `void logAudit("Advance given", "Ravi · ₹2,000")` */
export async function logAudit(action: string, detail = "") {
  const u = auth.currentUser;
  if (!u) return;
  try {
    await addDoc(collection(db, "auditLogs"), {
      action,
      detail,
      userId: u.uid,
      userName: await currentName(u),
      createdAt: serverTimestamp(),
    });
  } catch (e) {
    console.error("Audit log failed", e);
  }
}
