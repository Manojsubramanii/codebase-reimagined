import type { EmergencyAdvance, EmergencyRepayment, SalarySettings } from "./types";

/** Days in a month. month is 1-12. */
export const daysInMonth = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();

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

export function eligibleBaseSalary(base: number, joining: string, leaving: string | null, year: number, month: number) {
  return round2((base / daysInMonth(year, month)) * eligibleDays(joining, leaving, year, month));
}

export function leaveDeduction(base: number, year: number, month: number, fullLeave: number, halfLeave: number) {
  return round2((base / daysInMonth(year, month)) * (fullLeave + 0.5 * halfLeave));
}

export const isEmployedOn = (joining: string, leaving: string | null, date: string) =>
  joining <= date && (!leaving || leaving >= date);

export function emergencyStatus(adv: EmergencyAdvance, repayments: EmergencyRepayment[]) {
  const repaid = round2(repayments.filter((r) => r.advanceId === adv.id).reduce((s, r) => s + r.amount, 0));
  const outstanding = round2(Math.max(0, adv.amount - repaid));
  return { repaid, outstanding, status: outstanding <= 0 ? "Completed" : "Active" } as const;
}

/** Scheduled deduction for a month, capped at outstanding; 0 before start month or if already deducted. */
export function scheduledEmergency(adv: EmergencyAdvance, repayments: EmergencyRepayment[], month: string) {
  if (month < adv.startMonth) return 0;
  if (repayments.some((r) => r.advanceId === adv.id && r.month === month)) return 0;
  const { outstanding } = emergencyStatus(adv, repayments);
  return Math.min(adv.monthlyRepayment, outstanding);
}

export const inr = (n: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(n || 0);

export const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export const thisMonth = () => todayISO().slice(0, 7);

export const fmtDate = (iso: string | null) =>
  iso ? new Date(iso + (iso.length === 10 ? "T00:00:00" : "")).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—";

/** Attendance counts for an employee within a month (YYYY-MM). */
export function leaveCounts(att: { employeeId: string; date: string; type: string }[], employeeId: string, month: string) {
  const rows = att.filter((a) => a.employeeId === employeeId && a.date.startsWith(month));
  return {
    full: rows.filter((a) => a.type === "leave").length,
    half: rows.filter((a) => a.type === "half_day").length,
    present: rows.filter((a) => a.type === "full_day").length,
  };
}

/** Wage days from attendance: full day = 1, half day = 0.5, leave = 0. */
export const wageDays = (type: string | undefined) => (type === "full_day" ? 1 : type === "half_day" ? 0.5 : 0);

export interface PayrollInput {
  base: number; pf: number; joining: string; leaving: string | null; month: string;
  fullLeave: number; halfLeave: number; previous: number; emergency: number;
  /** Shortfall brought forward from last month. */
  carry?: number;
}
/**
 * Net = eligible base − PF − leave − previous amounts − emergency − carried shortfall, never below 0.
 * Anything the salary cannot cover is returned as `shortfall` and carried to next month.
 */
export function computePayroll(i: PayrollInput) {
  const [y, m] = i.month.split("-").map(Number) as [number, number];
  const days = eligibleDays(i.joining, i.leaving, y, m);
  const eligibleBase = eligibleBaseSalary(i.base, i.joining, i.leaving, y, m);
  const pf = days > 0 ? i.pf : 0;
  const leave = leaveDeduction(i.base, y, m, i.fullLeave, i.halfLeave);
  const raw = round2(eligibleBase - pf - leave - i.previous - i.emergency - (i.carry ?? 0));
  const net = Math.max(0, raw);
  const shortfall = round2(Math.max(0, -raw));
  return { eligibleDays: days, eligibleBase, pf, leaveDeduction: leave, netSalary: net, shortfall };
}

/** Monday (ISO) of the week containing date. */
export function weekStart(iso: string) {
  const t = toUTC(iso);
  const dow = (new Date(t).getUTCDay() + 6) % 7;
  return new Date(t - dow * DAY).toISOString().slice(0, 10);
}
export const addDays = (iso: string, n: number) => new Date(toUTC(iso) + n * DAY).toISOString().slice(0, 10);
export const fmtMonth = (m: string) => new Date(m + "-01T00:00:00").toLocaleDateString("en-IN", { month: "long", year: "numeric" });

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

export const SPLIT_PARTS = [1, 2, 3, 4] as const;
export type SplitNumber = (typeof SPLIT_PARTS)[number];

/**
 * 4-week split for a month: Week 1 starts Day 1 -> first Saturday,
 * Weeks 2 & 3 run Sun -> Sat, Week 4 runs to Month End.
 */
export function fourWeekRange(w: number, dim: number, month?: string): { from: number; to: number } {
  const week = Math.min(4, Math.max(1, Math.trunc(w || 1)));
  if (month && /^\d{4}-\d{2}$/.test(month)) {
    const [y = 1970, m = 1] = month.split("-").map(Number);
    const firstDow = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
    const firstSat = 1 + (6 - firstDow);
    if (week === 1) return { from: 1, to: Math.min(dim, firstSat) };
    if (week === 2) return { from: Math.min(dim, firstSat + 1), to: Math.min(dim, firstSat + 7) };
    if (week === 3) return { from: Math.min(dim, firstSat + 8), to: Math.min(dim, firstSat + 14) };
    return { from: Math.min(dim, firstSat + 15), to: dim };
  }
  return {
    from: Math.min(dim, (week - 1) * 7 + 1),
    to: week === 4 ? dim : Math.min(dim, week * 7),
  };
}

export function resolveEmployeeBaseSalary(
  s: Pick<SalarySettings, "monthlyBase" | "dailyRate" | "weeklyRate"> | undefined,
  dim: number,
): number {
  if (!s) return 0;
  if (s.monthlyBase != null) return s.monthlyBase;
  if (s.dailyRate != null && s.dailyRate > 0) return round2(s.dailyRate * dim);
  if (s.weeklyRate != null && s.weeklyRate > 0) return round2(s.weeklyRate * 4);
  return 0;
}

export function splitSalaryIntoFour(
  netSalary: number,
  activeWeeks: readonly SplitNumber[],
): Record<SplitNumber, number | null> {
  const result: Record<SplitNumber, number | null> = { 1: null, 2: null, 3: null, 4: null };
  const active = SPLIT_PARTS.filter((w) => activeWeeks.includes(w));
  if (active.length === 0) return result;
  const total = round2(netSalary);
  const each = round2(total / active.length);
  active.forEach((w, idx) => {
    result[w] = idx === active.length - 1 ? round2(total - each * (active.length - 1)) : each;
  });
  return result;
}