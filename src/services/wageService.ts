import { useEffect, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { collection, onSnapshot, query, where } from "firebase/firestore";
// @ts-ignore -- the JavaScript Firebase module has no declaration file.
import { auth, db } from "../lib/firebase";

export type WageType = "daily" | "weekly";

export type WageRecord = {
  id: string;
  employeeId: string;
  type: WageType;
  period: string; // daily: the date, weekly: the Monday of that week (YYYY-MM-DD)
  paid: boolean;
};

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