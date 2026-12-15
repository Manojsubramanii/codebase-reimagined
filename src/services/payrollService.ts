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
import {
  daysInMonth,
  isDateInWeeklySchedule,
  monthsInRange,
  nextMonth,
  round2,
  todayISO,
} from "@/lib/calc";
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
  startedWeeks: number[];
  paidWeeks: number[];
  status: "published" | "paid";
  paidOn: string | null;
  savedOn: string;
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
    incentive: Number(v["incentive"] ?? 0),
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
    startedWeeks: arr(v["startedWeeks"]).map(Number).filter(Boolean),
    paidWeeks: arr(v["paidWeeks"]).map(Number).filter(Boolean),
    status: v["status"] === "paid" ? "paid" : "published",
    paidOn: v["paidOn"] ? String(v["paidOn"]) : null,
    savedOn: String(v["savedOn"] ?? ""),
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

export function emergencyLinesForRange(
  advances: EmergencyRecord[],
  repayments: (EmergencyRepayment & { date?: string })[],
  employeeId: string,
  startDate: string,
  endDate: string,
): EmergencyLine[] {
  const months = monthsInRange(startDate, endDate);
  const lines: EmergencyLine[] = [];
  for (const ym of months) {
    const [yy, mm] = ym.split("-").map(Number) as [number, number];
    const dim = daysInMonth(yy, mm);
    const monthLines = emergencyLinesFor(advances, repayments, employeeId, ym);
    for (const l of monthLines) {
      if (l.amount <= 0 && !l.paused) continue;
      const adv = advances.find((a) => a.id === l.advanceId);
      const rep = repayments.find((r) => r.advanceId === l.advanceId && r.month === ym && r.date);
      const day =
        Number((adv?.firstDeductionDate || `${adv?.startMonth || ym}-01`).slice(8, 10)) || 1;
      const scheduledDate = `${ym}-${String(Math.min(day, dim)).padStart(2, "0")}`;
      const dueDate = rep?.date && /^\d{4}-\d{2}-\d{2}$/.test(rep.date) ? rep.date : scheduledDate;
      if (isDateInWeeklySchedule(dueDate, startDate, endDate)) {
        lines.push(l);
      }
    }
  }
  return lines;
}

/** Save payroll, mark the advances as deducted, and record the emergency installments, all together. */
export async function savePayroll(
  p: Omit<PayrollRecord, "status" | "paidOn" | "savedOn" | "startedWeeks" | "paidWeeks"> & {
    startedWeeks?: number[];
    paidWeeks?: number[];
  },
) {
  const batch = writeBatch(db);

  batch.set(doc(db, "payroll", p.id), {
    ...p,
    incentive: round2(Math.max(0, p.incentive ?? 0)),
    startedWeeks: p.startedWeeks ?? [1, 2, 3, 4],
    paidWeeks: p.paidWeeks ?? [],
    status: "published",
    paidOn: null,
    savedOn: new Date().toISOString(),
  });

  p.advanceLines.forEach((l) =>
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

export async function markPaid(id: string, paidOn = todayISO(), activeWeeks = [1, 2, 3, 4]) {
  await updateDoc(doc(db, "payroll", id), {
    status: "paid",
    paidOn,
    startedWeeks: activeWeeks,
    paidWeeks: activeWeeks,
  });
}

export async function updatePaymentDate(id: string, paidOn: string) {
  await updateDoc(doc(db, "payroll", id), { paidOn });
}

export async function updateSavedIncentive(sp: PayrollRecord, incentive: number) {
  const cleanIncentive = round2(Math.max(0, incentive));
  const raw = round2(
    sp.eligibleBase +
      cleanIncentive -
      sp.pf -
      sp.leaveDeduction -
      sp.previousDeduction -
      sp.emergencyDeduction -
      sp.carryIn,
  );
  const netSalary = Math.max(0, raw);
  const shortfall = round2(Math.max(0, -raw));
  await updateDoc(doc(db, "payroll", sp.id), {
    incentive: cleanIncentive,
    netSalary,
    shortfall,
  });
}

export async function refreshPublishedPayroll(
  sp: PayrollRecord,
  fresh: {
    employeeName: string;
    role: string;
    baseSalary: number;
    eligibleDays: number;
    eligibleBase: number;
    pf: number;
    fullLeave: number;
    halfLeave: number;
    leaveDeduction: number;
    leaveLines: LeaveLine[];
    newAdvances: AdvanceLine[];
    carryIn: number;
  },
) {
  const batch = writeBatch(db);
  const existingIds = new Set(sp.advanceLines.map((l) => l.id));
  const addedAdvances = fresh.newAdvances.filter((a) => !existingIds.has(a.id));
  const mergedAdvances = [...sp.advanceLines, ...addedAdvances].sort((a, b) =>
    a.date.localeCompare(b.date),
  );
  const previousDeduction = round2(mergedAdvances.reduce((t, l) => t + l.amount, 0));
  const raw = round2(
    fresh.eligibleBase +
      sp.incentive -
      fresh.pf -
      fresh.leaveDeduction -
      previousDeduction -
      sp.emergencyDeduction -
      fresh.carryIn,
  );
  const netSalary = Math.max(0, raw);
  const shortfall = round2(Math.max(0, -raw));

  batch.update(doc(db, "payroll", sp.id), {
    employeeName: fresh.employeeName,
    role: fresh.role,
    baseSalary: fresh.baseSalary,
    eligibleDays: fresh.eligibleDays,
    eligibleBase: fresh.eligibleBase,
    pf: fresh.pf,
    fullLeave: fresh.fullLeave,
    halfLeave: fresh.halfLeave,
    leaveDeduction: fresh.leaveDeduction,
    leaveLines: fresh.leaveLines,
    advanceLines: mergedAdvances,
    previousDeduction,
    carryIn: fresh.carryIn,
    netSalary,
    shortfall,
    savedOn: new Date().toISOString(),
  });

  addedAdvances.forEach((l) =>
    batch.update(doc(db, "advances", l.id), { deducted: true, deductedInPayrollId: sp.id }),
  );

  await batch.commit();
}

export async function updateWeekProgress(
  updates: Array<{
    id: string;
    startedWeeks: number[];
    paidWeeks: number[];
    status: "published" | "paid";
    paidOn: string | null;
  }>,
) {
  const SIZE = 400;
  for (let i = 0; i < updates.length; i += SIZE) {
    const batch = writeBatch(db);
    updates.slice(i, i + SIZE).forEach((u) => {
      batch.update(doc(db, "payroll", u.id), {
        startedWeeks: u.startedWeeks,
        paidWeeks: u.paidWeeks,
        status: u.status,
        paidOn: u.paidOn,
      });
    });
    await batch.commit();
  }
}

/** Remove a payroll record and put its advances and emergency installments back. */
export async function undoPayroll(p: PayrollRecord) {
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
  p.emergencyLines
    .filter((l) => l.amount > 0 && !l.recorded)
    .forEach((l) => batch.delete(doc(db, "emergencyRepayments", `${l.advanceId}_${p.month}`)));

  await batch.commit();
}

/* ------------------------------------------------------------------ */
/* Custom-Range Weekly Payroll (stored in `payroll` with rangeKey)    */
/* ------------------------------------------------------------------ */

export type WeeklyRangePayrollRecord = {
  id: string; // `weekly_${rangeKey}_${employeeId}`
  recordKind: "weekly_range";
  rangeKey: string; // `${startDate}_${endDate}`
  startDate: string;
  endDate: string;
  employeeId: string;
  employeeName: string;
  role: string;
  month: ""; // kept empty so monthly payroll listeners & reports ignore weekly range runs
  baseSalary: number;
  monSatWorkedUnits: number;
  sundayWorkedUnits: number;
  regularPay: number;
  sundayPay: number;
  sundayPolicyMode: "multiplier" | "fixed";
  sundayMultiplier: number;
  sundayFixedAmount: number;
  incentive: number;
  pfDeduction: number;
  carryIn: number;
  emergencyDeduction: number;
  advancesDeduction: number;
  netSalary: number;
  shortfall: number;
  status: "published" | "paid";
  paidOn: string | null;
  savedOn: string;
};

export const weeklyRangeKey = (startDate: string, endDate: string) =>
  startDate <= endDate ? `${startDate}_${endDate}` : `${endDate}_${startDate}`;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function weeklyFromDoc(id: string, v: Record<string, any>): WeeklyRangePayrollRecord {
  return {
    id,
    recordKind: "weekly_range",
    rangeKey: String(v["rangeKey"] ?? ""),
    startDate: String(v["startDate"] ?? ""),
    endDate: String(v["endDate"] ?? ""),
    employeeId: String(v["employeeId"] ?? ""),
    employeeName: String(v["employeeName"] ?? ""),
    role: String(v["role"] ?? ""),
    month: "",
    baseSalary: Number(v["baseSalary"] ?? 0),
    monSatWorkedUnits: Number(v["monSatWorkedUnits"] ?? 0),
    sundayWorkedUnits: Number(v["sundayWorkedUnits"] ?? 0),
    regularPay: Number(v["regularPay"] ?? 0),
    sundayPay: Number(v["sundayPay"] ?? 0),
    sundayPolicyMode: v["sundayPolicyMode"] === "fixed" ? "fixed" : "multiplier",
    sundayMultiplier: Number(v["sundayMultiplier"] ?? 2),
    sundayFixedAmount: Number(v["sundayFixedAmount"] ?? 0),
    incentive: Number(v["incentive"] ?? 0),
    pfDeduction: Number(v["pfDeduction"] ?? 0),
    carryIn: Number(v["carryIn"] ?? 0),
    emergencyDeduction: Number(v["emergencyDeduction"] ?? 0),
    advancesDeduction: Number(v["advancesDeduction"] ?? 0),
    netSalary: Number(v["netSalary"] ?? 0),
    shortfall: Number(v["shortfall"] ?? 0),
    status: v["status"] === "paid" ? "paid" : "published",
    paidOn: v["paidOn"] ? String(v["paidOn"]) : null,
    savedOn: String(v["savedOn"] ?? ""),
  };
}

export function useWeeklyRangePayroll(rangeKey: string) {
  const [records, setRecords] = useState<WeeklyRangePayrollRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!rangeKey) {
      setRecords([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    let unsubSnap: (() => void) | undefined;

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
        query(collection(db, "payroll"), where("rangeKey", "==", rangeKey)),
        (snap) => {
          setRecords(
            snap.docs
              .filter((d) => d.data()["recordKind"] === "weekly_range")
              .map((d) => weeklyFromDoc(d.id, d.data())),
          );
          setError("");
          setLoading(false);
        },
        (err) => {
          console.error("weekly range payroll listener error:", err);
          setError(payrollError(err));
          setLoading(false);
        },
      );
    });

    return () => {
      unsubAuth();
      unsubSnap?.();
    };
  }, [rangeKey]);

  return { records, loading, error };
}

export type SaveWeeklyRangeInput = Omit<
  WeeklyRangePayrollRecord,
  "id" | "recordKind" | "month" | "savedOn"
>;

export async function saveWeeklyRangeBatch(items: SaveWeeklyRangeInput[]) {
  const SIZE = 400;
  const now = new Date().toISOString();
  for (let i = 0; i < items.length; i += SIZE) {
    const batch = writeBatch(db);
    items.slice(i, i + SIZE).forEach((p) => {
      const id = `weekly_${p.rangeKey}_${p.employeeId}`;
      batch.set(doc(db, "payroll", id), {
        ...p,
        id,
        recordKind: "weekly_range",
        month: "",
        incentive: round2(Math.max(0, p.incentive)),
        savedOn: now,
      });
    });
    await batch.commit();
  }
}

export async function markWeeklyRangePaid(id: string, paidOn = todayISO()) {
  await updateDoc(doc(db, "payroll", id), {
    status: "paid",
    paidOn,
  });
}

export async function updateWeeklyRangeIncentive(sp: WeeklyRangePayrollRecord, incentive: number) {
  const cleanIncentive = round2(Math.max(0, incentive));
  const raw = round2(
    sp.regularPay +
      sp.sundayPay +
      cleanIncentive -
      sp.pfDeduction -
      sp.carryIn -
      sp.emergencyDeduction -
      sp.advancesDeduction,
  );
  const netSalary = Math.max(0, raw);
  const shortfall = round2(Math.max(0, -raw));
  await updateDoc(doc(db, "payroll", sp.id), {
    incentive: cleanIncentive,
    netSalary,
    shortfall,
  });
}

export async function undoWeeklyRangePayroll(id: string) {
  const batch = writeBatch(db);
  batch.delete(doc(db, "payroll", id));
  await batch.commit();
}
