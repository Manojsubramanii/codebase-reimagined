import type { SlipData } from "@/components/Payslip";
import { fmtDate, fmtMonth, inr, round2 } from "@/lib/calc";
import type { EmployeeRecord } from "@/services/employeeService";
import type { PayrollRecord } from "@/services/payrollService";

export const WEEKS = [1, 2, 3, 4] as const;
export type WeekNumber = (typeof WEEKS)[number];

export type WeekStatus = "paid" | "pending" | "not_started";
export type RowStatus = "paid" | "pending" | "partial" | "not_started";

export type PayrollEmployeeRow = {
  index: number;
  rec: EmployeeRecord;
  slip: SlipData;
  saved: PayrollRecord | undefined;
  activeWeeks: WeekNumber[];
  weekAmounts: Record<WeekNumber, number | null>;
  startedWeeks: WeekNumber[];
  paidWeeks: WeekNumber[];
  status: RowStatus;
  paymentDate: string | null;
  refNo: string | null;
};

export type WeekSummary = {
  week: WeekNumber;
  label: string;
  fromDay: number;
  toDay: number;
  total: number;
  status: WeekStatus;
  employeeCount: number;
  paidCount: number;
};

export function weekRange(w: number, dim: number) {
  return {
    from: (w - 1) * 7 + 1,
    to: w === 4 ? dim : w * 7,
  };
}

const pad2 = (n: number) => String(n).padStart(2, "0");

export function computeActiveWeeks(
  joiningDate: string,
  leavingDate: string | null,
  month: string,
  dim: number,
): WeekNumber[] {
  const join = joiningDate.slice(0, 10);
  const leave = leavingDate ? leavingDate.slice(0, 10) : null;
  const active: WeekNumber[] = [];
  for (const w of WEEKS) {
    const { from, to } = weekRange(w, dim);
    const wStart = `${month}-${pad2(from)}`;
    const wEnd = `${month}-${pad2(to)}`;
    if (join <= wEnd && (!leave || leave >= wStart)) {
      active.push(w);
    }
  }
  return active.length > 0 ? active : [1, 2, 3, 4];
}

export function splitNetAcrossWeeks(
  netSalary: number,
  activeWeeks: WeekNumber[],
): Record<WeekNumber, number | null> {
  const result: Record<WeekNumber, number | null> = {
    1: null,
    2: null,
    3: null,
    4: null,
  };
  if (activeWeeks.length === 0) return result;
  const count = activeWeeks.length;
  const baseShare = Math.floor((netSalary / count) * 100) / 100;
  let assigned = 0;
  activeWeeks.forEach((w, idx) => {
    if (idx === count - 1) {
      result[w] = round2(netSalary - assigned);
    } else {
      result[w] = baseShare;
      assigned = round2(assigned + baseShare);
    }
  });
  return result;
}

export function computeRowStatus(
  saved: PayrollRecord | undefined,
  activeWeeks: WeekNumber[],
): { status: RowStatus; paidWeeks: WeekNumber[]; startedWeeks: WeekNumber[] } {
  if (!saved) {
    return { status: "not_started", paidWeeks: [], startedWeeks: [] };
  }
  const activeSet = new Set(activeWeeks);
  const startedWeeks = (saved.startedWeeks?.length ? saved.startedWeeks : [...WEEKS]).filter(
    (w): w is WeekNumber => activeSet.has(w as WeekNumber),
  );
  const paidWeeks = (
    saved.status === "paid" ? activeWeeks : (saved.paidWeeks ?? [])
  ).filter((w): w is WeekNumber => activeSet.has(w as WeekNumber));

  if (saved.status === "paid" || (activeWeeks.length > 0 && paidWeeks.length >= activeWeeks.length)) {
    return { status: "paid", paidWeeks: [...activeWeeks], startedWeeks: [...activeWeeks] };
  }
  if (paidWeeks.length > 0) {
    return { status: "partial", paidWeeks, startedWeeks };
  }
  return { status: "pending", paidWeeks: [], startedWeeks };
}

export function computeWeekSummaries(
  rows: PayrollEmployeeRow[],
  dim: number,
): WeekSummary[] {
  return WEEKS.map((week) => {
    const { from, to } = weekRange(week, dim);
    const eligible = rows.filter((r) => r.weekAmounts[week] !== null);
    const total = round2(
      eligible.reduce((sum, r) => sum + (r.weekAmounts[week] ?? 0), 0),
    );
    const paidCount = eligible.filter(
      (r) => r.status === "paid" || r.paidWeeks.includes(week),
    ).length;
    const startedCount = eligible.filter(
      (r) => r.saved && (r.startedWeeks.includes(week) || r.paidWeeks.includes(week) || r.status === "paid"),
    ).length;

    let status: WeekStatus = "not_started";
    if (eligible.length > 0 && paidCount === eligible.length) {
      status = "paid";
    } else if (startedCount > 0 || paidCount > 0) {
      status = "pending";
    }

    return {
      week,
      label: `Week ${week}`,
      fromDay: from,
      toDay: to,
      total,
      status,
      employeeCount: eligible.length,
      paidCount,
    };
  });
}

export function defaultRefNo(month: string, index: number) {
  const ym = month.replace("-", "").slice(2); // e.g. 2612
  return `TXN${ym}${String(index).padStart(3, "0")}`;
}

export function formatPaymentDate(iso: string | null) {
  if (!iso) return "—";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return fmtDate(iso);
  return `${m[3]}-${m[2]}-${m[1]}`;
}

export function formatCompactInr(n: number) {
  if (n >= 100000) {
    return `₹${(n / 100000).toFixed(2)}L`;
  }
  if (n >= 1000) {
    const k = n / 1000;
    return `₹${Number.isInteger(k) ? k : k.toFixed(1)}k`;
  }
  return `₹${Math.round(n)}`;
}

export function cleanWhatsAppPhone(raw: string) {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

export function buildWhatsAppMessage(opts: {
  template: string;
  includeDetails: boolean;
  row: PayrollEmployeeRow;
  month: string;
}) {
  const { template, includeDetails, row, month } = opts;
  const personalized = template.replace(/\bEmployee\b/g, row.rec.employee.name);
  if (!includeDetails) return personalized;

  const lines = [
    personalized,
    "",
    `Payroll Summary — ${fmtMonth(month)}`,
    `Employee: ${row.rec.employee.name}${row.rec.role ? ` (${row.rec.role})` : ""}`,
    `Net Salary: ${inr(row.slip.netSalary)}`,
    `Status: ${
      row.status === "paid"
        ? "Paid"
        : row.status === "partial"
          ? "Partial"
          : row.status === "pending"
            ? "Pending"
            : "Not Started"
    }`,
  ];
  if (row.paymentDate) lines.push(`Payment Date: ${formatPaymentDate(row.paymentDate)}`);
  if (row.refNo) lines.push(`Ref No.: ${row.refNo}`);
  return lines.join("\n");
}
