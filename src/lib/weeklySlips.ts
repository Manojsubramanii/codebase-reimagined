import type { WeeklySlipData } from "@/components/Payslip";
import { fourWeekRange, leaveDeduction as calcLeaveDeduction, resolveEmployeeBaseSalary, round2 } from "@/lib/calc";
import type { EmergencyRepayment } from "@/lib/types";
import type { AdvanceRecord } from "@/services/advanceService";
import type { AttendanceRecord } from "@/services/attendanceService";
import type { EmergencyRecord } from "@/services/emergencyService";
import type { EmployeeRecord } from "@/services/employeeService";
import { type LeaveLine, type PayrollRecord } from "@/services/payrollService";

const pad2 = (n: number) => String(n).padStart(2, "0");

export function computeWeeklyDeductionCalc(opts: {
  rec: EmployeeRecord;
  month: string;
  dim: number;
  week: number;
  attRecords: AttendanceRecord[];
  advRecords: AdvanceRecord[];
  emgAdvances?: EmergencyRecord[];
  emgRepayments?: EmergencyRepayment[];
  saved?: PayrollRecord | undefined;
}) {
  const { rec, month, dim, week, attRecords, advRecords } = opts;
  const e = rec.employee;
  const [y, m] = month.split("-").map(Number) as [number, number];
  const wr = fourWeekRange(week, dim, month);
  const fromDay = wr.from;
  const toDay = wr.to;
  const wStart = `${month}-${pad2(fromDay)}`;
  const wEnd = `${month}-${pad2(toDay)}`;

  const joining = e.joiningDate.slice(0, 10);
  const leaving = e.leavingDate ? e.leavingDate.slice(0, 10) : null;
  const lo = joining > wStart ? joining : wStart;
  const hi = leaving && leaving < wEnd ? leaving : wEnd;
  const days = lo <= hi ? Math.round((Date.parse(hi) - Date.parse(lo)) / 86400000) + 1 : 0;

  const baseSalary = resolveEmployeeBaseSalary(rec.settings, dim);
  const leaveLines: LeaveLine[] = attRecords
    .filter((r) => r.employeeId === e.id && r.date >= wStart && r.date <= wEnd && r.status !== "full")
    .map((r) => ({
      date: r.date,
      kind: r.status === "leave" ? ("full" as const) : ("half" as const),
    }))
    .sort((a, b) => a.date.localeCompare(b.date));
  const fullLeave = leaveLines.filter((l) => l.kind === "full").length;
  const halfLeave = leaveLines.length - fullLeave;
  const leaveDeduction = days > 0 ? calcLeaveDeduction(baseSalary, y, m, fullLeave, halfLeave) : 0;

  const gotLines = advRecords
    .filter((a) => a.employeeId === e.id && a.date >= wStart && a.date <= wEnd)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((a) => ({ id: a.id, date: a.date, amount: a.amount, note: a.note }));
  const gotTotal = round2(gotLines.reduce((t, l) => t + l.amount, 0));
  const total = round2(leaveDeduction + gotTotal);

  const slip: WeeklySlipData = {
    month,
    monthDays: dim,
    week,
    fromDay,
    toDay,
    name: e.name,
    role: rec.role,
    phone: e.phone,
    fullLeave,
    halfLeave,
    leaveDeduction,
    leaveLines,
    gotLines,
    gotTotal,
    total,
  };

  return {
    fromDay,
    toDay,
    days,
    fullLeave,
    halfLeave,
    leaveDeduction,
    leaveLines,
    gotLines,
    gotTotal,
    total,
    slip,
  };
}
