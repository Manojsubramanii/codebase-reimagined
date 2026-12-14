import { useEffect, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { auth, db } from "../lib/firebase";
import { nextMonth, round2, todayISO } from "@/lib/calc";
import type { EmergencyRepayment } from "@/lib/types";
import type { AdvanceRecord } from "@/services/advanceService";
import type { EmergencyRecord } from "@/services/emergencyService";

export type AdvanceLine = { id: string; date: string; amount: number; note: string };
export type EmergencyLine = {
  advanceId: string;
  givenOn: string; // YYYY-MM-DD
  total: number; // emergency amount given up to this month (first amount + added amounts)
  amount: number; // deducted this month (0 when paused)
  balanceAfter: number;
  paused: boolean;
  recorded?: boolean; // true = the repayment already existed before this payroll was saved
};
export type LeaveLine = { date: string; kind: "full" | "half" };

export type PayrollRecord = {
  id: string; // `${month}_${employeeId}`
  employeeId: string;
  employeeName: string;
  role: string;
  month: string;
  baseSalary: number;
  eligibleDays: number;
  eligibleBase: number;
  incentive: number;
  pf: number;
  fullLeave: number;
  halfLeave: number;
  leaveDeduction: number;
  previousDeduction: number;
  emergencyDeduction: number;
  netSalary: number;
  carryIn: number; // shortfall brought from the previous month
  shortfall: number; // shortfall carried to the next month
  advanceLines: AdvanceLine[];
  emergencyLines: EmergencyLine[];
  leaveLines: LeaveLine[];
  status: "published" | "paid";
  paidOn: string | null;
  savedOn: string;
  refNo: string | null;
  startedWeeks: number[];
  paidWeeks: number[];
};

export function payrollError(err: unknown) {
  const code = typeof err === "object" && err !== null && "code" in err ? String(err.code) : "";
  if (code.includes("permission-denied")) {
    return "Firestore blocked this. Only the owner can run payroll. Check your Firestore rules.";
  }
  return err instanceof Error ? err.message : "Something went wrong.";
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function fromDoc(id: string, v: Record<string, any>): PayrollRecord {
  const arr = (x: unknown) => (Array.isArray(x) ? x : []);
  return {
    id,
    employeeId: String(v["employeeId"] ?? ""),
    employeeName: String(v["employeeName"] ?? ""),
    role: String(v["role"] ?? ""),
    month: String(v["month"] ?? ""),
    baseSalary: Number(v["baseSalary"] ?? 0),
    eligibleDays: Number(v["eligibleDays"] ?? 0),
    eligibleBase: Number(v["eligibleBase"] ?? 0),
    incentive: Math.max(0, round2(Number(v["incentive"] ?? 0))),
    pf: Number(v["pf"] ?? 0),
    fullLeave: Number(v["fullLeave"] ?? 0),
    halfLeave: Number(v["halfLeave"] ?? 0),
    leaveDeduction: Number(v["leaveDeduction"] ?? 0),
    previousDeduction: Number(v["previousDeduction"] ?? 0),
    emergencyDeduction: Number(v["emergencyDeduction"] ?? 0),
    netSalary: Number(v["netSalary"] ?? 0),
    // Older saved records have neither field, so they read as 0
    carryIn: Number(v["carryIn"] ?? 0),
    shortfall: Number(v["shortfall"] ?? 0),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    advanceLines: arr(v["advanceLines"]).map((l: any) => ({
      id: String(l.id ?? ""),
      date: String(l.date ?? ""),
      amount: Number(l.amount ?? 0),
      note: String(l.note ?? ""),
    })),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    emergencyLines: arr(v["emergencyLines"]).map((l: any) => ({
      advanceId: String(l.advanceId ?? ""),
      givenOn: String(l.givenOn ?? ""),
      total: Number(l.total ?? 0),
      amount: Number(l.amount ?? 0),
      balanceAfter: Number(l.balanceAfter ?? 0),
      paused: l.paused === true,
      recorded: l.recorded === true,
    })),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    leaveLines: arr(v["leaveLines"]).map((l: any) => ({
      date: String(l.date ?? ""),
      kind: l.kind === "half" ? ("half" as const) : ("full" as const),
    })),
    status: v["status"] === "paid" ? "paid" : "published",
    paidOn: v["paidOn"] ? String(v["paidOn"]) : null,
    savedOn: String(v["savedOn"] ?? ""),
    refNo: v["refNo"] ? String(v["refNo"]) : null,
    startedWeeks: Array.isArray(v["startedWeeks"])
      ? v["startedWeeks"].map(Number).filter((n) => n >= 1 && n <= 4)
      : [1, 2, 3, 4],
    paidWeeks: Array.isArray(v["paidWeeks"])
      ? v["paidWeeks"].map(Number).filter((n) => n >= 1 && n <= 4)
      : v["status"] === "paid"
        ? [1, 2, 3, 4]
        : [],
  };
}

/** Live payroll records saved for one month. */
export function usePayroll(month: string) {
  const [records, setRecords] = useState<PayrollRecord[]>([]);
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
        query(collection(db, "payroll"), where("month", "==", month)),
        (snap) => {
          setRecords(snap.docs.map((d) => fromDoc(d.id, d.data())));
          setError("");
          setLoading(false);
        },
        (err) => {
          console.error("payroll listener error:", err);
          setError(payrollError(err));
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

/** Advances still waiting to be taken from salary, dated on or before the end of the month. */
export function advanceLinesFor(
  advances: AdvanceRecord[],
  employeeId: string,
  monthEnd: string,
): AdvanceLine[] {
  return advances
    .filter((a) => a.employeeId === employeeId && !a.deducted && a.date <= monthEnd)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((a) => ({ id: a.id, date: a.date, amount: a.amount, note: a.note }));
}

/**
 * Emergency installments for this payroll month. Uses the same month-by-month rules as the
 * Emergency page, so the payroll, the payslip and the Emergency card always agree:
 *  - a repayment already recorded for this month is ALWAYS shown in this month, even when it is
 *    earlier than the start month of the automatic deductions
 *  - "total"   = money given up to THIS month (first amount + added amounts dated up to this month)
 *  - owed before this month = total - repayments of EARLIER months only
 *    (a later month's repayment never changes an earlier month)
 *  - otherwise, from the start month onwards: the monthly amount, capped at what is owed;
 *    paused months show a line with amount 0
 */
export function emergencyLinesFor(
  advances: EmergencyRecord[],
  repayments: EmergencyRepayment[],
  employeeId: string,
  month: string,
): EmergencyLine[] {
  const lines: EmergencyLine[] = [];
  for (const a of advances) {
    if (a.employeeId !== employeeId) continue;

    const mine = repayments.filter((r) => r.advanceId === a.id);
    const thisMonthPaid = mine.filter((r) => r.month === month);
    const isRecorded = thisMonthPaid.length > 0;

    // The start month only limits AUTOMATIC deductions, never a repayment that really happened
    if (!isRecorded && month < a.startMonth) continue;

    const given = round2(
      a.baseAmount +
        a.topUps.filter((t) => t.date.slice(0, 7) <= month).reduce((s, t) => s + t.amount, 0),
    );
    const paidBefore = round2(
      mine.filter((r) => r.month < month).reduce((s, r) => s + r.amount, 0),
    );
    const owedBefore = round2(Math.max(0, given - paidBefore));

    const base = {
      advanceId: a.id,
      givenOn: a.givenDate || a.createdAt.slice(0, 10),
      total: given,
    };

    if (isRecorded) {
      const amount = round2(thisMonthPaid.reduce((s, r) => s + r.amount, 0));
      lines.push({
        ...base,
        amount,
        balanceAfter: round2(Math.max(0, owedBefore - amount)),
        paused: false,
        recorded: true,
      });
      continue;
    }

    if (owedBefore <= 0) continue;

    if (a.pausedMonths.includes(month)) {
      lines.push({ ...base, amount: 0, balanceAfter: owedBefore, paused: true, recorded: false });
      continue;
    }

    const amount = round2(Math.min(a.monthlyRepayment, owedBefore));
    lines.push({
      ...base,
      amount,
      balanceAfter: round2(owedBefore - amount),
      paused: false,
      recorded: false,
    });
  }
  return lines;
}

export type SavePayrollInput = Omit<
  PayrollRecord,
  "status" | "paidOn" | "savedOn" | "refNo" | "startedWeeks" | "paidWeeks" | "incentive"
> & {
  incentive?: number;
  refNo?: string | null;
  startedWeeks?: number[];
  paidWeeks?: number[];
};

/** Save payroll, mark the advances as deducted, and record the emergency installments, all together. */
export async function savePayroll(p: SavePayrollInput) {
  const batch = writeBatch(db);
  const { startedWeeks = [1, 2, 3, 4], paidWeeks = [], refNo = null, incentive = 0, ...rest } = p;

  batch.set(doc(db, "payroll", p.id), {
    ...rest,
    incentive: Math.max(0, round2(incentive)),
    startedWeeks,
    paidWeeks,
    refNo,
    status: "published",
    paidOn: null,
    savedOn: new Date().toISOString(),
  });

  p.advanceLines.forEach((l) =>
    batch.update(doc(db, "advances", l.id), { deducted: true, deductedInPayrollId: p.id }),
  );

  // Same document id the Emergency page uses (advanceId_month). A repayment that was already
  // recorded is left exactly as it is, so it is not counted twice or changed.
  p.emergencyLines
    .filter((l) => l.amount > 0 && !l.recorded)
    .forEach((l) =>
      batch.set(
        doc(db, "emergencyRepayments", `${l.advanceId}_${p.month}`),
        {
          advanceId: l.advanceId,
          employeeId: p.employeeId,
          month: p.month,
          amount: l.amount,
          payrollId: p.id,
          createdAt: serverTimestamp(),
        },
        { merge: true },
      ),
    );

  await batch.commit();
}

export async function markPaid(id: string, refNo?: string | null, paidOn?: string) {
  await updateDoc(doc(db, "payroll", id), {
    status: "paid",
    paidOn: paidOn || todayISO(),
    startedWeeks: [1, 2, 3, 4],
    paidWeeks: [1, 2, 3, 4],
    ...(refNo !== undefined ? { refNo } : {}),
  });
}

/** Sync an existing unpaid payroll document with freshly fetched employee salary and deductions. */
export async function syncUnpaidPayroll(p: SavePayrollInput, alreadyDeductedAdvanceIds: string[]) {
  const batch = writeBatch(db);
  const { startedWeeks: _sw, paidWeeks: _pw, refNo: _rn, ...rest } = p;
  batch.update(doc(db, "payroll", p.id), {
    ...rest,
    savedOn: new Date().toISOString(),
  });

  const existingSet = new Set(alreadyDeductedAdvanceIds);
  p.advanceLines
    .filter((l) => !existingSet.has(l.id))
    .forEach((l) =>
      batch.update(doc(db, "advances", l.id), { deducted: true, deductedInPayrollId: p.id }),
    );

  p.emergencyLines
    .filter((l) => l.amount > 0 && !l.recorded)
    .forEach((l) =>
      batch.set(
        doc(db, "emergencyRepayments", `${l.advanceId}_${p.month}`),
        {
          advanceId: l.advanceId,
          employeeId: p.employeeId,
          month: p.month,
          amount: l.amount,
          payrollId: p.id,
          createdAt: serverTimestamp(),
        },
        { merge: true },
      ),
    );

  await batch.commit();
}

export async function setWeekStarted(id: string, startedWeeks: number[]) {
  await updateDoc(doc(db, "payroll", id), { startedWeeks });
}

export async function setWeekPaidState(
  id: string,
  opts: {
    startedWeeks: number[];
    paidWeeks: number[];
    allPaid: boolean;
    refNo?: string | null;
    paidOn?: string;
  },
) {
  await updateDoc(doc(db, "payroll", id), {
    startedWeeks: opts.startedWeeks,
    paidWeeks: opts.paidWeeks,
    status: opts.allPaid ? "paid" : "published",
    paidOn: opts.allPaid ? opts.paidOn || todayISO() : null,
    ...(opts.refNo !== undefined ? { refNo: opts.refNo } : {}),
  });
}

export async function updatePaymentMeta(
  id: string,
  opts: { refNo?: string | null; paidOn?: string | null },
) {
  await updateDoc(doc(db, "payroll", id), opts);
}

export async function rollbackPayrollBatch(
  items: { id: string; startedWeeks: number[]; paidWeeks: number[] }[],
) {
  if (items.length === 0) return;
  for (let i = 0; i < items.length; i += 450) {
    const batch = writeBatch(db);
    for (const item of items.slice(i, i + 450)) {
      batch.update(doc(db, "payroll", item.id), {
        startedWeeks: item.startedWeeks,
        paidWeeks: item.paidWeeks,
        status: "published",
        paidOn: null,
      });
    }
    await batch.commit();
  }
}

export async function updateIncentive(record: PayrollRecord, nextIncentive: number) {
  const incentive = Math.max(0, round2(nextIncentive || 0));
  const raw = round2(
    record.eligibleBase +
      incentive -
      record.pf -
      record.leaveDeduction -
      record.previousDeduction -
      record.emergencyDeduction -
      record.carryIn,
  );
  const netSalary = Math.max(0, raw);
  const shortfall = round2(Math.max(0, -raw));
  await updateDoc(doc(db, "payroll", record.id), {
    incentive,
    netSalary,
    shortfall,
    savedOn: new Date().toISOString(),
  });
}

/** Remove a payroll record and put its advances and emergency installments back. */
export async function undoPayroll(p: PayrollRecord) {
  // If next month already picked up this shortfall, removing this month would leave it wrong
  if (p.shortfall > 0) {
    const next = await getDoc(doc(db, "payroll", `${nextMonth(p.month)}_${p.employeeId}`));
    if (next.exists()) {
      throw new Error(
        "Remove next month's payroll for this employee first, because it carries this month's shortfall.",
      );
    }
  }

  const batch = writeBatch(db);
  batch.delete(doc(db, "payroll", p.id));

  p.advanceLines.forEach((l) =>
    batch.update(doc(db, "advances", l.id), { deducted: false, deductedInPayrollId: null }),
  );
  // Only remove repayments that this payroll created. One recorded earlier stays in its month.
  p.emergencyLines
    .filter((l) => l.amount > 0 && !l.recorded)
    .forEach((l) => batch.delete(doc(db, "emergencyRepayments", `${l.advanceId}_${p.month}`)));

  await batch.commit();
}
