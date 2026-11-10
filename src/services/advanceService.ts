import { useEffect, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  where,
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

/** Thrown when an advance would push the employee over their advance limit. */
export class AdvanceLimitError extends Error {
  limit: number;
  used: number;
  constructor(limit: number, used: number) {
    super(`This goes over the advance limit of ₹${limit}. Already pending: ₹${used}.`);
    this.name = "AdvanceLimitError";
    this.limit = limit;
    this.used = used;
  }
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

/**
 * Saves an advance. Same document shape as before.
 * `limit` is the employee's advance limit (settings.advanceLimit); 0 / missing = no limit.
 * The pending total is read from Firestore right before saving, so a stale screen
 * cannot get past the limit.
 */
export async function addAdvance(
  input: {
    employeeId: string;
    employeeName: string;
    amount: number;
    date: string;
    note: string;
  },
  limit = 0,
) {
  if (!(input.amount > 0)) throw new Error("Enter an amount greater than 0.");

  if (limit > 0) {
    const snap = await getDocs(
      query(
        collection(db, "advances"),
        where("employeeId", "==", input.employeeId),
        where("deducted", "==", false),
      ),
    );
    const used = snap.docs.reduce((s, d) => s + Number(d.data()["amount"] ?? 0), 0);
    if (used + input.amount > limit) throw new AdvanceLimitError(limit, used);
  }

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