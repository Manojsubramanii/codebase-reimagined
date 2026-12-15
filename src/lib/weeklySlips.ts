import type { WeeklySlipData } from "@/components/Payslip";
import { computePayroll, fourWeekRange, resolveEmployeeBaseSalary, round2 } from "@/lib/calc";
import type { EmergencyRepayment } from "@/lib/types";
import type { AdvanceRecord } from "@/services/advanceService";
import type { AttendanceRecord } from "@/services/attendanceService";
import type { EmergencyRecord } from "@/services/emergencyService";
import type { EmployeeRecord } from "@/services/employeeService";
import {
  advanceLinesFor,
  emergencyLinesFor,
  type EmergencyLine,
  type LeaveLine,
  type PayrollRecord,
} from "@/services/payrollService";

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
  carryIn?: number;
}) {
  const {
    rec,
    month,
    dim,
    week,
    attRecords,
    advRecords,
    emgAdvances = [],
    emgRepayments = [],
    saved,
    carryIn: carryProp = 0,
  } = opts;
  const e = rec.employee;
  const monthStart = `${month}-01`;
  const monthEnd = `${month}-${pad2(dim)}`;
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

  const gotLines = advRecords
    .filter((a) => a.employeeId === e.id && a.date >= wStart && a.date <= wEnd)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((a) => ({ id: a.id, date: a.date, amount: a.amount, note: a.note }));
  const gotTotal = round2(gotLines.reduce((t, l) => t + l.amount, 0));

  let pf = 0;
  let fullLeave = 0;
  let halfLeave = 0;
  let leaveDeduction = 0;
  let leaveLines: LeaveLine[] = [];
  let emergencyLines: EmergencyLine[] = [];
  let emergencyDeduction = 0;
  let carryIn = 0;

  if (week === 1) {
    if (saved) {
      pf = saved.pf;
      fullLeave = saved.fullLeave;
      halfLeave = saved.halfLeave;
      leaveDeduction = saved.leaveDeduction;
      leaveLines = saved.leaveLines;
      emergencyLines = saved.emergencyLines;
      emergencyDeduction = saved.emergencyDeduction;
      carryIn = saved.carryIn;
    } else {
      const s = rec.settings;
      const baseSalary = resolveEmployeeBaseSalary(s, dim);
      leaveLines = attRecords
        .filter((r) => r.employeeId === e.id && r.status !== "full")
        .map((r) => ({
          date: r.date,
          kind: r.status === "leave" ? ("full" as const) : ("half" as const),
        }))
        .sort((a, b) => a.date.localeCompare(b.date));
      fullLeave = leaveLines.filter((l) => l.kind === "full").length;
      halfLeave = leaveLines.length - fullLeave;
      const advanceLines = advanceLinesFor(advRecords, e.id, monthEnd);
      emergencyLines = emergencyLinesFor(emgAdvances, emgRepayments, e.id, month);
      const previous = round2(advanceLines.reduce((t, l) => t + l.amount, 0));
      emergencyDeduction = round2(emergencyLines.reduce((t, l) => t + l.amount, 0));
      carryIn = carryProp;
      const r = computePayroll({
        base: baseSalary,
        pf: s?.pfApplicable ? (s.pfAmount ?? 0) : 0,
        joining: e.joiningDate || monthStart,
        leaving: e.leavingDate,
        month,
        fullLeave,
        halfLeave,
        previous,
        emergency: emergencyDeduction,
        carry: carryIn,
      });
      pf = r.pf;
      leaveDeduction = r.leaveDeduction;
    }
  }

  const total = round2(gotTotal + pf + leaveDeduction + emergencyDeduction + carryIn);

  const slip: WeeklySlipData = {
    month,
    monthDays: dim,
    week,
    fromDay,
    toDay,
    name: e.name,
    role: rec.role,
    phone: e.phone,
    pf,
    fullLeave,
    halfLeave,
    leaveDeduction,
    leaveLines,
    gotLines,
    gotTotal,
    emergencyLines,
    emergencyDeduction,
    carryIn,
    total,
  };

  return {
    fromDay,
    toDay,
    days,
    pf,
    fullLeave,
    halfLeave,
    leaveDeduction,
    leaveLines,
    gotLines,
    gotTotal,
    emergencyLines,
    emergencyDeduction,
    carryIn,
    total,
    slip,
  };
}
