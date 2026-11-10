import { useEffect, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { emergencyStatus } from "@/lib/calc";
import type { EmergencyAdvance, EmergencyRepayment } from "@/lib/types";

export type EmergencyRecord = EmergencyAdvance & {
  employeeName: string;
  pausedMonths: string[]; // YYYY-MM months that payroll must NOT deduct
};

export function emergencyError(err: unknown) {
  const code =
    typeof err === "object" && err !== null && "code" in err ? String(err.code) : "";
  if (code.includes("permission-denied")) {
    return "Firestore blocked this. Only the owner can change emergency repayments. Check your Firestore rules.";
  }
  return err instanceof Error ? err.message : "Something went wrong.";
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const iso = (v: any): string => (typeof v?.toDate === "function" ? v.toDate().toISOString() : "");

/** Live emergency advances and repayments. Updates by itself. */
export function useEmergencies() {
  const [advances, setAdvances] = useState<EmergencyRecord[]>([]);
  const [repayments, setRepayments] = useState<EmergencyRepayment[]>([]);
  const [loaded, setLoaded] = useState({ adv: false, rep: false });
  const [error, setError] = useState("");

  useEffect(() => {
    let unsubs: (() => void)[] = [];
    const stop = () => {
      unsubs.forEach((u) => u());
      unsubs = [];
    };
    const fail = (err: unknown) => {
      console.error("emergency listener error:", err);
      setError(emergencyError(err));
      setLoaded({ adv: true, rep: true });
    };

    // Wait for Firebase to restore the signed-in user before reading
    const unsubAuth = onAuthStateChanged(auth, (user) => {
      stop();
      if (!user) {
        setAdvances([]);
        setRepayments([]);
        setError("You are signed out. Please log in again.");
        setLoaded({ adv: true, rep: true });
        return;
      }

      unsubs.push(
        onSnapshot(
          collection(db, "emergencyAdvances"),
          (snap) => {
            setAdvances(
              snap.docs.map((d) => {
                const v = d.data({ serverTimestamps: "estimate" });
                return {
                  id: d.id,
                  employeeId: String(v["employeeId"] ?? ""),
                  employeeName: String(v["employeeName"] ?? ""),
                  amount: Number(v["amount"] ?? 0),
                  monthlyRepayment: Number(v["monthlyRepayment"] ?? 0),
                  durationMonths: Number(v["durationMonths"] ?? 0),
                  startMonth: String(v["startMonth"] ?? ""),
                  pausedMonths: Array.isArray(v["pausedMonths"]) ? v["pausedMonths"].map(String) : [],
                  createdAt: iso(v["createdAt"]),
                };
              }),
            );
            setError("");
            setLoaded((l) => ({ ...l, adv: true }));
          },
          fail,
        ),
      );

      unsubs.push(
        onSnapshot(
          collection(db, "emergencyRepayments"),
          (snap) => {
            setRepayments(
              snap.docs.map((d) => {
                const v = d.data({ serverTimestamps: "estimate" });
                return {
                  id: d.id,
                  advanceId: String(v["advanceId"] ?? ""),
                  employeeId: String(v["employeeId"] ?? ""),
                  month: String(v["month"] ?? ""),
                  amount: Number(v["amount"] ?? 0),
                  createdAt: iso(v["createdAt"]),
                };
              }),
            );
            setError("");
            setLoaded((l) => ({ ...l, rep: true }));
          },
          fail,
        ),
      );
    });

    return () => {
      unsubAuth();
      stop();
    };
  }, []);

  return { advances, repayments, loading: !(loaded.adv && loaded.rep), error };
}

export async function addEmergencyAdvance(input: {
  employeeId: string;
  employeeName: string;
  amount: number;
  monthlyRepayment: number;
  durationMonths: number;
  startMonth: string;
}) {
  await addDoc(collection(db, "emergencyAdvances"), {
    ...input,
    pausedMonths: [],
    givenBy: auth.currentUser?.uid ?? null,
    createdAt: serverTimestamp(),
  });
}

/** One repayment per advance per month: the id makes duplicates overwrite instead of double-count. */
export async function recordRepayment(advanceId: string, employeeId: string, month: string, amount: number) {
  await setDoc(doc(db, "emergencyRepayments", `${advanceId}_${month}`), {
    advanceId,
    employeeId,
    month,
    amount,
    createdAt: serverTimestamp(),
  });
}

/** Pause (or resume) the deduction for one month. */
export async function setPaused(advanceId: string, month: string, paused: boolean) {
  await updateDoc(doc(db, "emergencyAdvances", advanceId), {
    pausedMonths: paused ? arrayUnion(month) : arrayRemove(month),
  });
}

/** Remove one repayment (used to correct a mistake). */
export async function deleteRepayment(repaymentId: string) {
  await deleteDoc(doc(db, "emergencyRepayments", repaymentId));
}

/** Remove an advance together with all of its repayments, in one batch. */
export async function deleteEmergencyAdvance(advanceId: string) {
  const reps = await getDocs(
    query(collection(db, "emergencyRepayments"), where("advanceId", "==", advanceId)),
  );
  const batch = writeBatch(db);
  reps.docs.forEach((d) => batch.delete(d.ref));
  batch.delete(doc(db, "emergencyAdvances", advanceId));
  await batch.commit();
}

/**
 * For payroll: how much emergency repayment to deduct from this employee for this month (YYYY-MM).
 * Returns 0 for a paused month, a month before the start, or an advance already repaid.
 */
export function emergencyDueForMonth(
  advances: EmergencyRecord[],
  repayments: EmergencyRepayment[],
  employeeId: string,
  month: string,
): number {
  let total = 0;
  for (const a of advances) {
    if (a.employeeId !== employeeId) continue;
    if (month < a.startMonth) continue;
    if (a.pausedMonths.includes(month)) continue; // paused: no deduction
    const { outstanding } = emergencyStatus(a, repayments);
    if (outstanding <= 0) continue;
    total += Math.min(a.monthlyRepayment, outstanding);
  }
  return Math.round(total * 100) / 100;
}