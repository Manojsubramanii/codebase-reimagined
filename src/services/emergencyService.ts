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
import { round2 } from "@/lib/calc";
import type { EmergencyAdvance, EmergencyRepayment } from "@/lib/types";

/** Extra money given later on the same advance. */
export type TopUp = { id: string; date: string; amount: number };

export type EmergencyRecord = EmergencyAdvance & {
  employeeName: string;
  /** YYYY-MM-DD of the first amount given. */
  givenDate: string;
  /** YYYY-MM-DD of the first deduction. Its month = first payroll month, its day repeats every month. */
  firstDeductionDate: string;
  /** The first amount only. `amount` (from EmergencyAdvance) = baseAmount + all top-ups. */
  baseAmount: number;
  topUps: TopUp[];
  /** YYYY-MM months that payroll must NOT deduct. */
  pausedMonths: string[];
};

export type RepaymentRecord = EmergencyRepayment & {
  /** YYYY-MM-DD the owner picked on the calendar ("" for old records). */
  date: string;
};

export function emergencyError(err: unknown) {
  const code = typeof err === "object" && err !== null && "code" in err ? String(err.code) : "";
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
  const [repayments, setRepayments] = useState<RepaymentRecord[]>([]);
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
                const baseAmount = Number(v["amount"] ?? 0);
                const startMonth = String(v["startMonth"] ?? "");
                const topUps: TopUp[] = Array.isArray(v["topUps"])
                  ? v["topUps"].map((t: Record<string, unknown>) => ({
                      id: String(t["id"] ?? ""),
                      date: String(t["date"] ?? ""),
                      amount: Number(t["amount"] ?? 0),
                    }))
                  : [];
                const total = round2(baseAmount + topUps.reduce((s, t) => s + t.amount, 0));
                return {
                  id: d.id,
                  employeeId: String(v["employeeId"] ?? ""),
                  employeeName: String(v["employeeName"] ?? ""),
                  amount: total, // total given, so every other calc keeps working
                  baseAmount,
                  topUps,
                  monthlyRepayment: Number(v["monthlyRepayment"] ?? 0),
                  durationMonths: Number(v["durationMonths"] ?? 0),
                  startMonth,
                  givenDate: String(v["givenDate"] ?? ""),
                  firstDeductionDate:
                    String(v["firstDeductionDate"] ?? "") || (startMonth ? `${startMonth}-01` : ""),
                  pausedMonths: Array.isArray(v["pausedMonths"])
                    ? v["pausedMonths"].map(String)
                    : [],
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
                  date: String(v["date"] ?? ""),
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
  startMonth: string; // YYYY-MM, the payroll month of the first deduction
  givenDate: string; // YYYY-MM-DD
  firstDeductionDate: string; // YYYY-MM-DD
}) {
  await addDoc(collection(db, "emergencyAdvances"), {
    ...input,
    topUps: [],
    pausedMonths: [],
    givenBy: auth.currentUser?.uid ?? null,
    createdAt: serverTimestamp(),
  });
}

/** Give more money on an existing advance (adds to "Given"). */
export async function addTopUp(advanceId: string, date: string, amount: number) {
  const topUp: TopUp = { id: crypto.randomUUID(), date, amount };
  await updateDoc(doc(db, "emergencyAdvances", advanceId), { topUps: arrayUnion(topUp) });
}

/** Remove a top-up added by mistake. */
export async function removeTopUp(advanceId: string, topUp: TopUp) {
  await updateDoc(doc(db, "emergencyAdvances", advanceId), { topUps: arrayRemove(topUp) });
}

/**
 * One repayment per advance per month: the id makes duplicates overwrite instead of double-count.
 * The month always comes from the date picked on the calendar, so the repayment shows in that month.
 * `month` is only used if no date is given.
 */
export async function recordRepayment(
  advanceId: string,
  employeeId: string,
  month: string,
  amount: number,
  date: string,
) {
  const paidMonth = date ? date.slice(0, 7) : month;
  await setDoc(doc(db, "emergencyRepayments", `${advanceId}_${paidMonth}`), {
    advanceId,
    employeeId,
    month: paidMonth,
    date,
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
 * For payroll: how much emergency repayment to deduct from this employee for this
 * salary month (YYYY-MM). Each month stands on its own:
 *  - month already has a saved repayment -> that amount, even before the start month
 *  - otherwise, paused month or before the start month -> 0
 *  - otherwise -> monthly repayment, capped at what was owed BEFORE this month
 *    (money given up to this month, minus repayments of earlier months)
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

    const mine = repayments.filter((r) => r.advanceId === a.id);
    const saved = mine.filter((r) => r.month === month);
    if (saved.length > 0) {
      total += saved.reduce((s, r) => s + r.amount, 0);
      continue;
    }
    // The start month only limits AUTOMATIC deductions
    if (month < a.startMonth || a.pausedMonths.includes(month)) continue;

    const givenByNow = round2(
      a.baseAmount +
        a.topUps.filter((t) => t.date.slice(0, 7) <= month).reduce((s, t) => s + t.amount, 0),
    );
    const paidBefore = round2(
      mine.filter((r) => r.month < month).reduce((s, r) => s + r.amount, 0),
    );
    const owedBefore = round2(Math.max(0, givenByNow - paidBefore));
    if (owedBefore <= 0) continue;
    total += Math.min(a.monthlyRepayment, owedBefore);
  }
  return round2(total);
}
