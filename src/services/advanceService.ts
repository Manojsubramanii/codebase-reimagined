import { useEffect, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  serverTimestamp,
} from "firebase/firestore";
// @ts-ignore -- the JavaScript Firebase module has no declaration file.
import { auth, db } from "../lib/firebase";

export type AdvanceRecord = {
  id: string;
  employeeId: string;
  employeeName: string;
  amount: number;
  date: string; // YYYY-MM-DD
  note: string;
  deducted: boolean; // payroll sets this to true once it takes the money from salary
  createdMs: number;
};

export function advanceError(err: unknown) {
  const code =
    typeof err === "object" && err !== null && "code" in err ? String(err.code) : "";
  if (code.includes("permission-denied")) {
    return "Firestore blocked this. Check your Firestore rules.";
  }
  return err instanceof Error ? err.message : "Something went wrong.";
}

/** Live list of all advances (newest first). Updates by itself. */
export function useAdvances() {
  const [records, setRecords] = useState<AdvanceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let unsubSnap: (() => void) | undefined;

    // Wait for Firebase to restore the signed-in user before reading
    const unsubAuth = onAuthStateChanged(auth, (user: unknown) => {
      unsubSnap?.();
      unsubSnap = undefined;

      if (!user) {
        setRecords([]);
        setError("You are signed out. Please log in again.");
        setLoading(false);
        return;
      }

      unsubSnap = onSnapshot(
        collection(db, "advances"),
        (snap) => {
          const list: AdvanceRecord[] = snap.docs.map((d) => {
            const v = d.data();
            return {
              id: d.id,
              employeeId: String(v["employeeId"] ?? ""),
              employeeName: String(v["employeeName"] ?? ""),
              amount: Number(v["amount"] ?? 0),
              date: String(v["date"] ?? ""),
              note: String(v["note"] ?? ""),
              deducted: v["deducted"] === true,
              createdMs: v["createdAt"]?.toMillis?.() ?? 0,
            };
          });
          list.sort((a, b) => b.date.localeCompare(a.date) || b.createdMs - a.createdMs);
          setRecords(list);
          setError("");
          setLoading(false);
        },
        (err) => {
          console.error("advances listener error:", err);
          setError(advanceError(err));
          setLoading(false);
        },
      );
    });

    return () => {
      unsubAuth();
      unsubSnap?.();
    };
  }, []);

  return { records, loading, error };
}

/** Same document shape the manager page saves. */
export async function addAdvance(input: {
  employeeId: string;
  employeeName: string;
  amount: number;
  date: string;
  note: string;
}) {
  await addDoc(collection(db, "advances"), {
    ...input,
    deducted: false,
    givenBy: auth.currentUser?.uid ?? null,
    createdAt: serverTimestamp(),
  });
}

export async function removeAdvance(id: string) {
  await deleteDoc(doc(db, "advances", id));
}