import type { EmergencyAdvance, EmergencyRepayment } from "./types";

/** Days in a month. month is 1-12. */
export const daysInMonth = (year: number, month: number) =>
  new Date(Date.UTC(year, month, 0)).getUTCDate();

const toUTC = (iso: string) => {
  const [y = 1970, m = 1, d = 1] = iso.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};
const DAY = 86400000;

/** Inclusive count of employment days within a month (month 1-12). */
export function eligibleDays(joining: string, leaving: string | null, year: number, month: number) {
  const start = Date.UTC(year, month - 1, 1);
  const end = Date.UTC(year, month - 1, daysInMonth(year, month));
  const from = Math.max(start, toUTC(joining));
  const to = Math.min(end, leaving ? toUTC(leaving) : end);
  if (to < from) return 0;
  return Math.round((to - from) / DAY) + 1;
}

export const round2 = (n: number) => Math.round(n * 100) / 100;

export function eligibleBaseSalary(
  base: number,
  joining: string,
  leaving: string | null,
  year: number,
  month: number,
) {
  return round2((base / daysInMonth(year, month)) * eligibleDays(joining, leaving, year, month));
}

export function leaveDeduction(
  base: number,
  year: number,
  month: number,
  fullLeave: number,
  halfLeave: number,
) {
  return round2((base / daysInMonth(year, month)) * (fullLeave + 0.5 * halfLeave));
}

export const isEmployedOn = (joining: string, leaving: string | null, date: string) =>
  joining <= date && (!leaving || leaving >= date);

export function emergencyStatus(adv: EmergencyAdvance, repayments: EmergencyRepayment[]) {
  const repaid = round2(
    repayments.filter((r) => r.advanceId === adv.id).reduce((s, r) => s + r.amount, 0),
  );
  const outstanding = round2(Math.max(0, adv.amount - repaid));
  return { repaid, outstanding, status: outstanding <= 0 ? "Completed" : "Active" } as const;
}

/** Scheduled deduction for a month, capped at outstanding; 0 before start month or if already deducted. */
export function scheduledEmergency(
  adv: EmergencyAdvance,
  repayments: EmergencyRepayment[],
  month: string,
) {
  if (month < adv.startMonth) return 0;
  if (repayments.some((r) => r.advanceId === adv.id && r.month === month)) return 0;
  const { outstanding } = emergencyStatus(adv, repayments);
  return Math.min(adv.monthlyRepayment, outstanding);
}

export const inr = (n: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(n || 0);

export const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export const thisMonth = () => todayISO().slice(0, 7);

export const fmtDate = (iso: string | null) =>
  iso
    ? new Date(iso + (iso.length === 10 ? "T00:00:00" : "")).toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      })
    : "—";

/** Attendance counts for an employee within a month (YYYY-MM). */
export function leaveCounts(
  att: { employeeId: string; date: string; type: string }[],
  employeeId: string,
  month: string,
) {
  const rows = att.filter((a) => a.employeeId === employeeId && a.date.startsWith(month));
  return {
    full: rows.filter((a) => a.type === "leave").length,
    half: rows.filter((a) => a.type === "half_day").length,
    present: rows.filter((a) => a.type === "full_day").length,
  };
}

/** Wage days from attendance: full day = 1, half day = 0.5, leave = 0. */
export const wageDays = (type: string | undefined) =>
  type === "full_day" ? 1 : type === "half_day" ? 0.5 : 0;

export interface PayrollInput {
  base: number;
  pf: number;
  joining: string;
  leaving: string | null;
  month: string;
  fullLeave: number;
  halfLeave: number;
  previous: number;
  emergency: number;
  /** Optional monthly incentive added to earnings. */
  incentive?: number;
  /** Shortfall brought forward from last month. */
  carry?: number;
}
/**
 * Net = eligible base + incentive − PF − leave − previous amounts − emergency − carried shortfall, never below 0.
 * Anything the salary cannot cover is returned as `shortfall` and carried to next month.
 */
export function computePayroll(i: PayrollInput) {
  const [y, m] = i.month.split("-").map(Number) as [number, number];
  const days = eligibleDays(i.joining, i.leaving, y, m);
  const eligibleBase = eligibleBaseSalary(i.base, i.joining, i.leaving, y, m);
  const incentive = Math.max(0, round2(i.incentive ?? 0));
  const pf = days > 0 ? i.pf : 0;
  const leave = leaveDeduction(i.base, y, m, i.fullLeave, i.halfLeave);
  const raw = round2(
    eligibleBase + incentive - pf - leave - i.previous - i.emergency - (i.carry ?? 0),
  );
  const net = Math.max(0, raw);
  const shortfall = round2(Math.max(0, -raw));
  return {
    eligibleDays: days,
    eligibleBase,
    incentive,
    pf,
    leaveDeduction: leave,
    netSalary: net,
    shortfall,
  };
}

/** Monday (ISO) of the week containing date. */
export function weekStart(iso: string) {
  const t = toUTC(iso);
  const dow = (new Date(t).getUTCDay() + 6) % 7;
  return new Date(t - dow * DAY).toISOString().slice(0, 10);
}
export const addDays = (iso: string, n: number) =>
  new Date(toUTC(iso) + n * DAY).toISOString().slice(0, 10);

/** Sunday-to-Saturday 7-day payout week containing `iso` (payout every Saturday). */
export function saturdayWeekRange(iso: string) {
  const t = toUTC(iso);
  const dow = new Date(t).getUTCDay(); // 0 = Sunday .. 6 = Saturday
  const start = new Date(t - dow * DAY).toISOString().slice(0, 10);
  const end = addDays(start, 6);
  return { start, end };
}

/** Count full and half leaves for an employee within [start, end] inclusive. */
export function countWeekLeaves(
  att: readonly { employeeId: string; date: string; status?: string; type?: string }[],
  employeeId: string,
  start: string,
  end: string,
) {
  let fullLeave = 0;
  let halfLeave = 0;
  for (const a of att) {
    if (a.employeeId !== employeeId || a.date < start || a.date > end) continue;
    const st = a.status ?? a.type;
    if (st === "leave") fullLeave++;
    else if (st === "half" || st === "half_day") halfLeave++;
  }
  return { fullLeave, halfLeave };
}

/** Compute weekly wage payable after deducting full (1 day) and half (0.5 day) leaves from a 7-day week. */
export function computeWeeklyWage(weeklyRate: number, fullLeave: number, halfLeave: number) {
  const rate = Math.max(0, round2(weeklyRate));
  const full = Math.max(0, fullLeave);
  const half = Math.max(0, halfLeave);
  const leaveDays = round2(full + 0.5 * half);
  const deduction = Math.min(rate, round2((rate / 7) * leaveDays));
  const payable = Math.max(0, round2(rate - deduction));
  return { weeklyRate: rate, fullLeave: full, halfLeave: half, leaveDays, deduction, payable };
}
export const fmtMonth = (m: string) =>
  new Date(m + "-01T00:00:00").toLocaleDateString("en-IN", { month: "long", year: "numeric" });

/** Previous month as YYYY-MM. */
export const prevMonth = (m: string) => {
  const [y = 1970, mo = 1] = m.split("-").map(Number);
  return mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, "0")}`;
};

/** Next month as YYYY-MM. */
export const nextMonth = (m: string) => {
  const [y = 1970, mo = 1] = m.split("-").map(Number);
  return mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, "0")}`;
};

export type SplitNumber = 1 | 2 | 3 | 4;
export const SPLIT_PARTS = [1, 2, 3, 4] as const;

export interface SalaryRateInput {
  monthlyBase?: number | null | undefined;
  weeklyRate?: number | null | undefined;
  dailyRate?: number | null | undefined;
}

/**
 * Resolves the monthly base salary from an employee's salary settings:
 * prefers monthlyBase (Types A/B/C), and falls back to weeklyRate * 4 (Type E)
 * or dailyRate * monthDays (Type D) so every salaried employee has a base amount.
 */
export function resolveEmployeeBaseSalary(
  settings: SalaryRateInput | null | undefined,
  monthDays: number,
): number {
  if (!settings) return 0;
  const monthly = Number(settings.monthlyBase ?? 0);
  if (Number.isFinite(monthly) && monthly > 0) return round2(monthly);

  const weekly = Number(settings.weeklyRate ?? 0);
  if (Number.isFinite(weekly) && weekly > 0) return round2(weekly * 4);

  const daily = Number(settings.dailyRate ?? 0);
  if (Number.isFinite(daily) && daily > 0) return round2(daily * Math.max(1, monthDays));

  return 0;
}

/**
 * Day bounds (1-based) for splitting a month into 4 Saturday-ending weeks:
 * - Week 1: Day 1 through the 1st Saturday of the month
 * - Week 2: Day after 1st Saturday through the 2nd Saturday
 * - Week 3: Day after 2nd Saturday through the 3rd Saturday
 * - Week 4: Day after 3rd Saturday through the last day of the month
 * Falls back to 1-7, 8-14, 15-21, 22-dim when `month` is omitted.
 */
export function fourWeekRange(week: number, dim: number, month?: string) {
  if (!month || !/^\d{4}-\d{2}$/.test(month)) {
    return {
      from: Math.min((week - 1) * 7 + 1, dim),
      to: week >= 4 ? dim : Math.min(week * 7, dim),
    };
  }
  const [y = 1970, m = 1] = month.split("-").map(Number);
  const firstDow = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(); // 0=Sun..6=Sat
  const firstSat = 1 + ((6 - firstDow + 7) % 7);
  if (week <= 1) return { from: 1, to: Math.min(firstSat, dim) };
  if (week === 2) return { from: Math.min(firstSat + 1, dim), to: Math.min(firstSat + 7, dim) };
  if (week === 3) return { from: Math.min(firstSat + 8, dim), to: Math.min(firstSat + 14, dim) };
  return { from: Math.min(firstSat + 15, dim), to: dim };
}

/** Splits an amount evenly across active weeks (up to 4), keeping the exact rounded total. */
export function splitSalaryIntoFour(
  amount: number,
  activeWeeks: readonly SplitNumber[],
): Record<SplitNumber, number | null> {
  const result: Record<SplitNumber, number | null> = { 1: null, 2: null, 3: null, 4: null };
  if (activeWeeks.length === 0) return result;
  const count = activeWeeks.length;
  const baseShare = round2(amount / count);
  let assigned = 0;
  activeWeeks.forEach((w, idx) => {
    if (idx === count - 1) {
      result[w] = round2(amount - assigned);
    } else {
      result[w] = baseShare;
      assigned = round2(assigned + baseShare);
    }
  });
  return result;
}
