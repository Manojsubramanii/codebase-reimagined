import { useEffect, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  updateDoc,
  where,
} from "firebase/firestore";
import { auth, db } from "../lib/firebase";

export type WageType = "daily" | "weekly";

export type WageRecord = {
  id: string;
  employeeId: string;
  type: WageType;
  period: string; // daily: the date, weekly: the Monday of that week (YYYY-MM-DD)
  paid: boolean;
  amount: number | null;
  baseRate: number | null;
  deduction: number;
  days: number | null;
  absentDays: number;
  halfDays: number;
  weekStart: string;
  weekEnd: string;
  date: string;
  paidDate: string;
  status?: string;
};

export function isWagePaidRecord(w: { paid?: boolean; status?: string }) {
  return w.paid !== false && (w.status ?? "paid") === "paid";
}

export function isWeeklyWageRecord(w: { type?: string; weekEnd?: string }) {
  return w.type === "weekly" || Boolean(w.weekEnd);
}

export function wageDisplayDate(w: {
  paidDate?: string | null;
  weekEnd?: string | null;
  date?: string | null;
  period?: string | null;
}) {
  return w.paidDate || w.weekEnd || w.date || w.period || "";
}

export async function updateWagePaymentDate(id: string, newDate: string, isWeekly: boolean) {
  await updateDoc(
    doc(db, "wages", id),
    isWeekly ? { paidDate: newDate } : { date: newDate, period: newDate, paidDate: newDate },
  );
}

export async function deleteWageRecord(id: string) {
  await deleteDoc(doc(db, "wages", id));
}

/** Live wage marks (set by the manager) for one day or one week. */
export function useWages(period: string) {
  const [records, setRecords] = useState<WageRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    setLoading(true);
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
        query(collection(db, "wages"), where("period", "==", period)),
        (snap) => {
          const list: WageRecord[] = [];
          snap.docs.forEach((d) => {
            const v = d.data();
            const type = v["type"];
            if (type !== "daily" && type !== "weekly") return;
            list.push({
              id: d.id,
              employeeId: String(v["employeeId"] ?? ""),
              type,
              period: String(v["period"] ?? ""),
              paid: v["paid"] === true,
              amount: v["amount"] != null ? Number(v["amount"]) : null,
              baseRate: v["baseRate"] != null ? Number(v["baseRate"]) : null,
              deduction: Number(v["deduction"] ?? 0),
              days: v["days"] != null ? Number(v["days"]) : null,
              absentDays: Number(v["absentDays"] ?? 0),
              halfDays: Number(v["halfDays"] ?? 0),
              weekStart: String(v["weekStart"] ?? ""),
              weekEnd: String(v["weekEnd"] ?? ""),
              date: String(v["date"] ?? ""),
              paidDate: String(v["paidDate"] ?? ""),
              status: v["status"] ? String(v["status"]) : undefined,
            });
          });
          setRecords(list);
          setError("");
          setLoading(false);
        },
        (err) => {
          console.error("wages listener error:", err);
          const code = "code" in err ? String(err.code) : "";
          setError(
            code.includes("permission-denied")
              ? "Firestore blocked this. Check your Firestore rules."
              : err.message,
          );
          setLoading(false);
        },
      );
    });

    return () => {
      unsubAuth();
      unsubSnap?.();
    };
  }, [period]);

  return { records, loading, error };
}
