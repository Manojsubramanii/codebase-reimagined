import { useEffect, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { collection, doc, onSnapshot, query, setDoc, where } from "firebase/firestore";
// @ts-ignore -- the JavaScript Firebase module has no declaration file.
import { auth, db } from "../lib/firebase";

export type WeeklyPayment = {
  id: string; // `${month}_${employeeId}_w${week}`
  employeeId: string;
  month: string;
  week: number;
  amount: number;
};

export const weeklyId = (month: string, employeeId: string, week: number) =>
  `${month}_${employeeId}_w${week}`;

/** Live weekly amounts saved for one month. */
export function useWeeklyPayments(month: string) {
  const [records, setRecords] = useState<WeeklyPayment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    setLoading(true);
    let unsubSnap: (() => void) | undefined;
    const unsubAuth = onAuthStateChanged(auth, (user: unknown) => {
      unsubSnap?.();
      unsubSnap = undefined;
      if (!user) {
        setRecords([]);
        setLoading(false);
        return;
      }
      unsubSnap = onSnapshot(
        query(collection(db, "weeklyPayments"), where("month", "==", month)),
        (snap) => {
          setRecords(
            snap.docs.map((d) => {
              const v = d.data();
              return {
                id: d.id,
                employeeId: String(v["employeeId"] ?? ""),
                month: String(v["month"] ?? ""),
                week: Number(v["week"] ?? 0),
                amount: Number(v["amount"] ?? 0),
              };
            }),
          );
          setError("");
          setLoading(false);
        },
        (err) => {
          console.error("weekly listener error:", err);
          setError("Could not load weekly payments.");
          setLoading(false);
        },
      );
    });
    return () => {
      unsubAuth();
      unsubSnap?.();
    };
  }, [month]);

  return { records, loading, error };
}

export async function saveWeeklyPayment(p: Omit<WeeklyPayment, "id">) {
  await setDoc(doc(db, "weeklyPayments", weeklyId(p.month, p.employeeId, p.week)), {
    ...p,
    savedOn: new Date().toISOString(),
  });
}
