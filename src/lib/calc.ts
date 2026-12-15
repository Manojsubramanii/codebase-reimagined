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
  const pf = days > 0 ? i.pf : 0;
  const leave = leaveDeduction(i.base, y, m, i.fullLeave, i.halfLeave);
  const incentive = Math.max(0, round2(i.incentive ?? 0));
  const raw = round2(
    eligibleBase + incentive - pf - leave - i.previous - i.emergency - (i.carry ?? 0),
  );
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
export const addDays = (iso: string, n: number) =>
  new Date(toUTC(iso) + n * DAY).toISOString().slice(0, 10);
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

/**
 * 4-week breakdown for a month:
 * - Week 1: Day 1 to the 1st Saturday
 * - Sundays are holidays (skipped between weeks)
 * - Week 2: Monday after 1st Saturday to 2nd Saturday
 * - Week 3: Monday after 2nd Saturday to 3rd Saturday
 * - Week 4: Monday after 3rd Saturday to end of month
 */
export function fourWeekRange(week: number, dim: number, month?: string) {
  const match = month ? /^(\d{4})-(\d{2})$/.exec(month) : null;
  if (!match) {
    const from = (week - 1) * 7 + 1;
    const to = week === 4 ? dim : week * 7;
    return { from, to };
  }
  const y = Number(match[1]);
  const m = Number(match[2]);
  const firstDow = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(); // 0=Sun .. 6=Sat
  const sat1 = 1 + ((6 - firstDow + 7) % 7);
  const sat2 = Math.min(dim, sat1 + 7);
  const sat3 = Math.min(dim, sat2 + 7);

  if (week === 1) return { from: 1, to: Math.min(dim, sat1) };
  if (week === 2) return { from: Math.min(dim, sat1 + 2), to: sat2 };
  if (week === 3) return { from: Math.min(dim, sat2 + 2), to: sat3 };
  return { from: Math.min(dim, sat3 + 2), to: dim };
}

export function resolveEmployeeBaseSalary(
  s:
    | { monthlyBase?: number | null; dailyRate?: number | null; weeklyRate?: number | null }
    | undefined,
  dim: number,
) {
  if (!s) return 0;
  if (s.monthlyBase != null) return s.monthlyBase;
  if (s.dailyRate != null) return s.dailyRate * dim;
  if (s.weeklyRate != null) return s.weeklyRate * 4;
  return 0;
}

export function splitSalaryIntoFour(net: number, activeWeeks: number[]) {
  const res: Record<number, number | null> = { 1: null, 2: null, 3: null, 4: null };
  if (activeWeeks.length === 0) return res;
  const share = Math.round((net / activeWeeks.length) * 100) / 100;
  for (const w of activeWeeks) {
    res[w] = share;
  }
  return res;
}

export const isSundayISO = (iso: string) => new Date(toUTC(iso)).getUTCDay() === 0;

/** Six working dates (Monday to Saturday) for a week starting on `mondayIso`. Sunday is a holiday. */
export function workingDatesInWeek(mondayIso: string): string[] {
  return [0, 1, 2, 3, 4, 5].map((offset) => addDays(mondayIso, offset));
}

export const saturdayOfWeek = (mondayIso: string) => addDays(mondayIso, 5);

export type WeeklyAttendanceStatus = "full" | "half" | "leave" | "full_day" | "half_day";

export interface WeeklyWageInput {
  weeklyRate: number;
  joiningDate?: string | null;
  leavingDate?: string | null;
  weekStart: string; // Monday YYYY-MM-DD
  today: string; // YYYY-MM-DD
  records: { date: string; status: WeeklyAttendanceStatus }[];
}

export interface WeeklyWageResult {
  weeklyRate: number;
  dailyEquivalent: number;
  presentDays: number;
  halfDays: number;
  absentDays: number;
  workedDays: number;
  employedDays: number;
  unmarkedDates: string[];
  deduction: number;
  payable: number;
}

/**
 * Computes weekly wage for a 6-day Mon–Sat working week (Saturday payday, Sunday holiday).
 * Every absent day reduces pay by 1/6 of weeklyRate, every half day reduces by 0.5/6.
 * Advances and emergency deductions are intentionally excluded from manager weekly wages.
 */
export function computeWeeklyWage(input: WeeklyWageInput): WeeklyWageResult {
  const rate = Math.max(0, Number(input.weeklyRate) || 0);
  const perDay = rate / 6;
  const dates = workingDatesInWeek(input.weekStart);
  const byDate = new Map(input.records.map((r) => [r.date, r.status]));
  const join = input.joiningDate ?? "";
  const leave = input.leavingDate ?? null;

  let presentDays = 0;
  let halfDays = 0;
  let absentDays = 0;
  let employedDays = 0;
  let absentUnits = 0;
  let nonEmployedDays = 0;
  const unmarkedDates: string[] = [];

  for (const d of dates) {
    const employed = (!join || join <= d) && (!leave || leave >= d);
    if (!employed) {
      nonEmployedDays++;
      continue;
    }
    employedDays++;
    const status = byDate.get(d);
    if (status === "full" || status === "full_day") {
      presentDays++;
    } else if (status === "half" || status === "half_day") {
      halfDays++;
      absentUnits += 0.5;
    } else if (status === "leave") {
      absentDays++;
      absentUnits += 1;
    } else if (d <= input.today) {
      unmarkedDates.push(d);
    }
  }

  const deduction =
    employedDays === 0 ? round2(rate) : round2(perDay * (absentUnits + nonEmployedDays));
  const payable = round2(Math.max(0, rate - deduction));

  return {
    weeklyRate: round2(rate),
    dailyEquivalent: round2(perDay),
    presentDays,
    halfDays,
    absentDays,
    workedDays: round2(presentDays + 0.5 * halfDays),
    employedDays,
    unmarkedDates,
    deduction,
    payable,
  };
}

export function computeDailyWage(dailyRate: number, status?: WeeklyAttendanceStatus) {
  const rate = Math.max(0, Number(dailyRate) || 0);
  if (status === "half" || status === "half_day") {
    const half = round2(rate * 0.5);
    return { worked: 0.5, deduction: round2(rate - half), payable: half, unmarked: false };
  }
  if (status === "leave") {
    return { worked: 0, deduction: round2(rate), payable: 0, unmarked: false };
  }
  if (status === "full" || status === "full_day") {
    return { worked: 1, deduction: 0, payable: round2(rate), unmarked: false };
  }
  return { worked: 1, deduction: 0, payable: round2(rate), unmarked: true };
}

export interface UnmarkedDateSummary {
  date: string;
  unmarked: { id: string; name: string }[];
}

export function findUnmarkedAttendance(opts: {
  employees: {
    id: string;
    name: string;
    joiningDate?: string | null;
    leavingDate?: string | null;
  }[];
  records: { employeeId: string; date: string }[];
  dates: string[];
}): UnmarkedDateSummary[] {
  const marked = new Set(opts.records.map((r) => `${r.employeeId}_${r.date}`));
  const out: UnmarkedDateSummary[] = [];

  for (const date of opts.dates) {
    if (isSundayISO(date)) continue;
    const missing = opts.employees
      .filter((e) => {
        const join = e.joiningDate ?? "";
        const leave = e.leavingDate ?? null;
        const active = (!join || join <= date) && (!leave || leave >= date);
        return active && !marked.has(`${e.id}_${date}`);
      })
      .map((e) => ({ id: e.id, name: e.name }));
    if (missing.length > 0) {
      out.push({ date, unmarked: missing });
    }
  }
  return out;
}

export function datesInRange(startIso: string, endIso: string): string[] {
  if (!startIso || !endIso) return [];
  const lo = startIso <= endIso ? startIso : endIso;
  const hi = startIso <= endIso ? endIso : startIso;
  const startMs = toUTC(lo);
  const endMs = toUTC(hi);
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) return [];
  const count = Math.min(62, Math.round((endMs - startMs) / DAY) + 1);
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    out.push(new Date(startMs + i * DAY).toISOString().slice(0, 10));
  }
  return out;
}

export function monToSunWeek(iso: string): { start: string; end: string } {
  const start = weekStart(iso);
  return { start, end: addDays(start, 6) };
}

export type SundayPayPolicy = {
  mode: "multiplier" | "fixed";
  multiplier: number;
  fixedAmount: number;
};

export const DEFAULT_SUNDAY_POLICY: SundayPayPolicy = {
  mode: "multiplier",
  multiplier: 2,
  fixedAmount: 0,
};

export type WeeklyRangeDayKind = "full" | "half" | "leave" | "unmarked" | "holiday" | "off";

export interface WeeklyRangeDayBreakdown {
  date: string;
  dayOfWeek: number;
  isSunday: boolean;
  employed: boolean;
  dailyRate: number;
  rawStatus?: WeeklyAttendanceStatus;
  kind: WeeklyRangeDayKind;
  creditUnits: number;
  earned: number;
}

export function isFirstWeekRange(startDate: string, endDate: string): boolean {
  const lo = startDate <= endDate ? startDate : endDate;
  const hi = startDate <= endDate ? endDate : startDate;
  const dates = datesInRange(lo, hi);
  if (dates.some((d) => d.endsWith("-01"))) return true;
  if (lo.endsWith("-02") && isSundayISO(addDays(lo, -1))) return true;
  return false;
}

export function isDateInWeeklySchedule(
  dateIso: string,
  startDate: string,
  endDate: string,
): boolean {
  const lo = startDate <= endDate ? startDate : endDate;
  const hi = startDate <= endDate ? endDate : startDate;
  if (dateIso >= lo && dateIso <= hi) return true;
  if (dateIso.endsWith("-01") && isSundayISO(dateIso) && lo === addDays(dateIso, 1)) return true;
  return false;
}

export function monthsInRange(startDate: string, endDate: string): string[] {
  const lo = startDate <= endDate ? startDate : endDate;
  const hi = startDate <= endDate ? endDate : startDate;
  const seen = new Set<string>();
  for (const d of datesInRange(lo, hi)) {
    seen.add(d.slice(0, 7));
  }
  return Array.from(seen).sort();
}

export interface WeeklyRangePayrollInput {
  monthlyBase: number;
  joiningDate?: string | null;
  leavingDate?: string | null;
  startDate: string;
  endDate: string;
  records: { date: string; status: WeeklyAttendanceStatus }[];
  sundayPolicy?: SundayPayPolicy;
  incentive?: number;
  pfDeduction?: number;
  carryForward?: number;
  emergencyDeduction?: number;
  advancesDeduction?: number;
}

export interface WeeklyRangePayrollResult {
  startDate: string;
  endDate: string;
  totalCalendarDays: number;
  employedDays: number;
  monSatTotalDays: number;
  monSatWorkedUnits: number;
  monSatFullDays: number;
  monSatHalfDays: number;
  monSatAbsentDays: number;
  monSatUnmarkedDays: number;
  sundaysInRange: number;
  sundayWorkedUnits: number;
  sundayFullDays: number;
  sundayHalfDays: number;
  dailyRatePreview: number;
  regularPay: number;
  pfDeduction: number;
  carryForward: number;
  basePayAfterCarry: number;
  sundayPay: number;
  incentive: number;
  grossPay: number;
  emergencyDeduction: number;
  advancesDeduction: number;
  netPayable: number;
  shortfall: number;
  days: WeeklyRangeDayBreakdown[];
}

/**
 * Computes weekly payroll across a custom [startDate, endDate] calendar range.
 * - Monday–Saturday: daily rate is monthlyBase / daysInMonth of that date's month.
 *   `full` / unmarked = 1.0 day, `half` = 0.5 day, `leave` = 0 days.
 * - Sunday: Holiday by default (0 days, ₹0). If attendance is marked `full` or `half`
 *   on Sunday, Sunday pay is added at the configured multiplier (default 2×) or fixed rate.
 */
export function computeWeeklyRangePayroll(
  input: WeeklyRangePayrollInput,
): WeeklyRangePayrollResult {
  const base = Math.max(0, Number(input.monthlyBase) || 0);
  const lo = input.startDate <= input.endDate ? input.startDate : input.endDate;
  const hi = input.startDate <= input.endDate ? input.endDate : input.startDate;
  const allDates = datesInRange(lo, hi);
  const byDate = new Map(input.records.map((r) => [r.date, r.status]));
  const join = input.joiningDate ?? "";
  const leave = input.leavingDate ?? null;
  const policy = input.sundayPolicy ?? DEFAULT_SUNDAY_POLICY;
  const mult = Math.max(0, Number(policy.multiplier) || 0);
  const fixedAmt = Math.max(0, Number(policy.fixedAmount) || 0);

  let employedDays = 0;
  let monSatTotalDays = 0;
  let monSatWorkedUnits = 0;
  let monSatFullDays = 0;
  let monSatHalfDays = 0;
  let monSatAbsentDays = 0;
  let monSatUnmarkedDays = 0;
  let sundaysInRange = 0;
  let sundayWorkedUnits = 0;
  let sundayFullDays = 0;
  let sundayHalfDays = 0;
  let exactRegular = 0;
  let exactSunday = 0;

  const days: WeeklyRangeDayBreakdown[] = [];

  for (const date of allDates) {
    const [yy, mm] = date.split("-").map(Number) as [number, number];
    const dim = daysInMonth(yy, mm);
    const exactRate = dim > 0 ? base / dim : 0;
    const dailyRate = round2(exactRate);
    const dayOfWeek = new Date(toUTC(date)).getUTCDay();
    const isSunday = dayOfWeek === 0;
    const employed = (!join || join <= date) && (!leave || leave >= date);

    if (!employed) {
      days.push({
        date,
        dayOfWeek,
        isSunday,
        employed: false,
        dailyRate,
        kind: "off",
        creditUnits: 0,
        earned: 0,
      });
      continue;
    }

    employedDays++;
    const rawStatus = byDate.get(date);

    if (isSunday) {
      sundaysInRange++;
      let kind: WeeklyRangeDayKind = "holiday";
      let creditUnits = 0;
      if (rawStatus === "full" || rawStatus === "full_day") {
        kind = "full";
        creditUnits = 1;
        sundayFullDays++;
      } else if (rawStatus === "half" || rawStatus === "half_day") {
        kind = "half";
        creditUnits = 0.5;
        sundayHalfDays++;
      }
      sundayWorkedUnits += creditUnits;
      const exactEarned =
        creditUnits === 0
          ? 0
          : policy.mode === "fixed"
            ? fixedAmt * creditUnits
            : exactRate * mult * creditUnits;
      exactSunday += exactEarned;
      days.push({
        date,
        dayOfWeek,
        isSunday: true,
        employed: true,
        dailyRate,
        rawStatus,
        kind,
        creditUnits,
        earned: round2(exactEarned),
      });
      continue;
    }

    monSatTotalDays++;
    let kind: WeeklyRangeDayKind = "unmarked";
    let creditUnits = 1;
    if (rawStatus === "full" || rawStatus === "full_day") {
      kind = "full";
      creditUnits = 1;
      monSatFullDays++;
    } else if (rawStatus === "half" || rawStatus === "half_day") {
      kind = "half";
      creditUnits = 0.5;
      monSatHalfDays++;
    } else if (rawStatus === "leave") {
      kind = "leave";
      creditUnits = 0;
      monSatAbsentDays++;
    } else {
      monSatUnmarkedDays++;
    }
    monSatWorkedUnits += creditUnits;
    const exactEarned = exactRate * creditUnits;
    exactRegular += exactEarned;
    days.push({
      date,
      dayOfWeek,
      isSunday: false,
      employed: true,
      dailyRate,
      rawStatus,
      kind,
      creditUnits,
      earned: round2(exactEarned),
    });
  }

  const refDate = lo || todayISO();
  const [ry, rm] = refDate.split("-").map(Number) as [number, number];
  const dailyRatePreview = round2(base / daysInMonth(ry, rm));
  const regularPay = round2(exactRegular);
  const pfDeduction = employedDays > 0 ? Math.max(0, round2(input.pfDeduction ?? 0)) : 0;
  const carryForward = Math.max(0, round2(input.carryForward ?? 0));
  const basePayAfterCarry = round2(Math.max(0, regularPay - carryForward));
  const sundayPay = round2(exactSunday);
  const incentive = Math.max(0, round2(input.incentive ?? 0));
  const grossPay = round2(regularPay + sundayPay + incentive);
  const emergencyDeduction = Math.max(0, round2(input.emergencyDeduction ?? 0));
  const advancesDeduction = Math.max(0, round2(input.advancesDeduction ?? 0));
  const rawNet = round2(
    grossPay - pfDeduction - carryForward - emergencyDeduction - advancesDeduction,
  );
  const netPayable = Math.max(0, rawNet);
  const shortfall = round2(Math.max(0, -rawNet));

  return {
    startDate: lo,
    endDate: hi,
    totalCalendarDays: allDates.length,
    employedDays,
    monSatTotalDays,
    monSatWorkedUnits: round2(monSatWorkedUnits),
    monSatFullDays,
    monSatHalfDays,
    monSatAbsentDays,
    monSatUnmarkedDays,
    sundaysInRange,
    sundayWorkedUnits: round2(sundayWorkedUnits),
    sundayFullDays,
    sundayHalfDays,
    dailyRatePreview,
    regularPay,
    pfDeduction,
    carryForward,
    basePayAfterCarry,
    sundayPay,
    incentive,
    grossPay,
    emergencyDeduction,
    advancesDeduction,
    netPayable,
    shortfall,
    days,
  };
}
