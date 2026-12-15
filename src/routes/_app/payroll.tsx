import { createFileRoute } from "@tanstack/react-router";
import {
  CheckCircle2,
  Clock,
  Eye,
  MessageCircle,
  MoreVertical,
  Play,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Trash2,
  Users,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { EmptyState, PageHeader } from "@/components/AppShell";
import { Payslip, type SlipData, type WeeklyRangeSlipData } from "@/components/Payslip";
import {
  EmployeePayrollDialog,
  IncentiveDialog,
  PaymentRefDialog,
  RollbackPaidDialog,
  WeeklyIncentiveDialog,
  type PaymentPromptState,
} from "@/components/payroll/PayrollDialogs";
import { WeeklyCalendarConsole } from "@/components/payroll/WeeklyCalendarConsole";
import {
  WeeklyEmployeeDialog,
  WeeklyPayTable,
  type WeeklyRangeEmployeeRow,
  type WeeklyRangeRowStatus,
} from "@/components/payroll/WeeklyPayTable";
import {
  computeActiveWeeks,
  computeRowStatus,
  formatPaymentDate,
  splitNetAcrossWeeks,
  type PayrollEmployeeRow,
  type RowStatus,
} from "@/components/payroll/payrollTypes";
import { Pill, pageHead } from "@/components/ui-bits";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  DEFAULT_SUNDAY_POLICY,
  addDays,
  computePayroll,
  computeWeeklyRangePayroll,
  daysInMonth,
  fmtDate,
  fmtMonth,
  inr,
  isFirstWeekRange,
  isSundayISO,
  monToSunWeek,
  prevMonth,
  round2,
  thisMonth,
  todayISO,
  type SundayPayPolicy,
} from "@/lib/calc";
import type { Lang } from "@/lib/payslipLabels";
import { matchesName } from "@/lib/tamilSearch";
import { SALARY_TYPES } from "@/lib/types";
import { saveWeeklyRangeWaHandoff } from "@/lib/weeklyWaHandoff";
import { useAdvances } from "@/services/advanceService";
import {
  attendanceDocId,
  saveAttendance,
  useAttendance,
  type AttStatus,
} from "@/services/attendanceService";
import { getDriveToken } from "@/services/driveService";
import { useEmergencies } from "@/services/emergencyService";
import { useEmployees, type EmployeeRecord } from "@/services/employeeService";
import {
  advanceLinesFor,
  emergencyLinesFor,
  emergencyLinesForRange,
  markPaid,
  markWeeklyRangePaid,
  payrollError,
  refreshPublishedPayroll,
  savePayroll,
  saveWeeklyRangeBatch,
  undoPayroll,
  undoWeeklyRangePayroll,
  updatePaymentDate,
  updateSavedIncentive,
  updateWeekProgress,
  updateWeeklyRangeIncentive,
  usePayroll,
  useWeeklyRangePayroll,
  weeklyRangeKey,
  type LeaveLine,
  type PayrollRecord,
  type SaveWeeklyRangeInput,
  type WeeklyRangePayrollRecord,
} from "@/services/payrollService";
import { backupAllPayslips } from "@/services/payslipBackup";

export const Route = createFileRoute("/_app/payroll")({
  head: pageHead("Monthly Payroll", "Calculate, save and pay monthly salaries at Maayon."),
  component: PayrollPage,
});

const pad2 = (n: number) => String(n).padStart(2, "0");

function RowStatusBadge({ status }: { status: RowStatus }) {
  if (status === "paid") {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 whitespace-nowrap">
        <CheckCircle2 className="size-3.5 text-emerald-600" />
        Paid
      </span>
    );
  }
  if (status === "partial") {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-700 whitespace-nowrap">
        <Clock className="size-3.5 text-sky-600" />
        Partial
      </span>
    );
  }
  if (status === "pending") {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700 whitespace-nowrap">
        <Clock className="size-3.5 text-amber-600" />
        Pending
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 whitespace-nowrap">
      <Play className="size-3 fill-current text-slate-500" />
      Not Started
    </span>
  );
}

function PayrollPage() {
  const { all: items, loading: empLoading, error: empError } = useEmployees();
  const adv = useAdvances();
  const emg = useEmergencies();
  const [month, setMonth] = useState(thisMonth());
  const [y, m] = month.split("-").map(Number) as [number, number];
  const dim = daysInMonth(y, m);
  const monthStart = `${month}-01`;
  const monthEnd = `${month}-${pad2(dim)}`;

  const [mode, setMode] = useState<"monthly" | "weekly">("monthly");
  const initialWeek = useMemo(() => monToSunWeek(todayISO()), []);
  const [weeklyRange, setWeeklyRange] = useState<{ start: string; end: string }>(initialWeek);
  const [sundayPolicy, setSundayPolicy] = useState<SundayPayPolicy>(DEFAULT_SUNDAY_POLICY);
  const [deductPf, setDeductPf] = useState(() =>
    isFirstWeekRange(initialWeek.start, initialWeek.end),
  );
  const [deductCarry, setDeductCarry] = useState(() =>
    isFirstWeekRange(initialWeek.start, initialWeek.end),
  );
  const isAutoFirstWeek = isFirstWeekRange(weeklyRange.start, weeklyRange.end);
  const rangeKey = weeklyRangeKey(weeklyRange.start, weeklyRange.end);

  const attStart =
    mode === "weekly" ? [monthStart, addDays(weeklyRange.start, -40)].sort()[0] : monthStart;
  const attEnd =
    mode === "weekly" ? [monthEnd, addDays(weeklyRange.end, 40)].sort().slice(-1)[0] : monthEnd;

  const att = useAttendance(attStart, attEnd);
  const pay = usePayroll(month);
  const prevPay = usePayroll(prevMonth(month));
  const prevWeeklyPay = usePayroll(prevMonth(weeklyRange.start.slice(0, 7)));
  const weeklyRangePay = useWeeklyRangePayroll(mode === "weekly" ? rangeKey : "");

  const [busy, setBusy] = useState("");
  const [slips, setSlips] = useState<SlipData[] | null>(null);
  const [weeklyRangeSlips, setWeeklyRangeSlips] = useState<WeeklyRangeSlipData[] | null>(null);
  const [lang, setLang] = useState<Lang>("en");

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | RowStatus>("all");
  const [weeklyStatusFilter, setWeeklyStatusFilter] = useState<
    "all" | WeeklyRangeRowStatus | "sunday_worked"
  >("all");
  const [draftIncentives, setDraftIncentives] = useState<Record<string, number>>({});
  const [draftWeeklyIncentives, setDraftWeeklyIncentives] = useState<Record<string, number>>({});

  const [detailEmpId, setDetailEmpId] = useState<string | null>(null);
  const [incentiveEmpId, setIncentiveEmpId] = useState<string | null>(null);
  const [weeklyDetailEmpId, setWeeklyDetailEmpId] = useState<string | null>(null);
  const [weeklyIncentiveEmpId, setWeeklyIncentiveEmpId] = useState<string | null>(null);
  const [paymentPrompt, setPaymentPrompt] = useState<PaymentPromptState>(null);
  const [rollbackOpen, setRollbackOpen] = useState(false);

  const error =
    empError ||
    adv.error ||
    emg.error ||
    att.error ||
    pay.error ||
    prevPay.error ||
    (mode === "weekly" ? prevWeeklyPay.error || weeklyRangePay.error : "");
  const ready =
    !empLoading &&
    !adv.loading &&
    !emg.loading &&
    !att.loading &&
    !pay.loading &&
    !prevPay.loading &&
    (mode === "monthly" || (!prevWeeklyPay.loading && !weeklyRangePay.loading));

  const carryMap = useMemo(
    () =>
      new Map<string, number>(
        prevPay.records.map((r) => [r.employeeId, r.shortfall] as [string, number]),
      ),
    [prevPay.records],
  );

  const weeklyCarryMap = useMemo(
    () =>
      new Map<string, number>(
        prevWeeklyPay.records.map((r) => [r.employeeId, r.shortfall] as [string, number]),
      ),
    [prevWeeklyPay.records],
  );

  const emps = useMemo(
    () =>
      items
        .filter(
          ({ employee: e, settings: s }) =>
            s?.monthlyBase != null &&
            e.joiningDate <= monthEnd &&
            (!e.leavingDate || e.leavingDate >= monthStart),
        )
        .sort((a, b) => a.employee.name.localeCompare(b.employee.name)),
    [items, monthStart, monthEnd],
  );

  const savedMap = useMemo(
    () =>
      new Map<string, PayrollRecord>(
        pay.records.map((r) => [r.employeeId, r] as [string, PayrollRecord]),
      ),
    [pay.records],
  );

  function liveCalcFor(rec: EmployeeRecord, incentiveOverride?: number) {
    const e = rec.employee;
    const s = rec.settings!;
    const leaveLines: LeaveLine[] = att.records
      .filter((r) => r.employeeId === e.id && r.status !== "full")
      .map((r) => ({
        date: r.date,
        kind: r.status === "leave" ? ("full" as const) : ("half" as const),
      }))
      .sort((a, b) => a.date.localeCompare(b.date));
    const fullLeave = leaveLines.filter((l) => l.kind === "full").length;
    const halfLeave = leaveLines.length - fullLeave;
    const advanceLines = advanceLinesFor(adv.records, e.id, monthEnd);
    const emergencyLines = emergencyLinesFor(emg.advances, emg.repayments, e.id, month);
    const previous = round2(advanceLines.reduce((t, l) => t + l.amount, 0));
    const emergency = round2(emergencyLines.reduce((t, l) => t + l.amount, 0));
    const carry = carryMap.get(e.id) ?? 0;
    const incentive = incentiveOverride ?? draftIncentives[`${month}_${e.id}`] ?? 0;

    const r = computePayroll({
      base: s.monthlyBase ?? 0,
      pf: s.pfApplicable ? (s.pfAmount ?? 0) : 0,
      joining: e.joiningDate,
      leaving: e.leavingDate,
      month,
      fullLeave,
      halfLeave,
      previous,
      emergency,
      incentive,
      carry,
    });

    return {
      baseSalary: s.monthlyBase ?? 0,
      eligibleDays: r.eligibleDays,
      eligibleBase: r.eligibleBase,
      incentive,
      pf: r.pf,
      fullLeave,
      halfLeave,
      leaveDeduction: r.leaveDeduction,
      previousDeduction: previous,
      emergencyDeduction: emergency,
      netSalary: r.netSalary,
      carryIn: carry,
      shortfall: r.shortfall,
      advanceLines,
      emergencyLines,
      leaveLines,
    };
  }

  function slipFor(rec: EmployeeRecord): SlipData {
    const e = rec.employee;
    const sp = savedMap.get(e.id);
    const head = {
      month,
      monthDays: dim,
      name: e.name,
      role: rec.role,
      phone: e.phone,
      joiningDate: e.joiningDate,
      salaryType: rec.settings ? SALARY_TYPES[rec.settings.salaryType] : "",
    };

    if (sp) {
      return {
        ...head,
        baseSalary: sp.baseSalary,
        eligibleDays: sp.eligibleDays,
        eligibleBase: sp.eligibleBase,
        incentive: sp.incentive,
        pf: sp.pf,
        fullLeave: sp.fullLeave,
        halfLeave: sp.halfLeave,
        leaveDeduction: sp.leaveDeduction,
        previousDeduction: sp.previousDeduction,
        emergencyDeduction: sp.emergencyDeduction,
        netSalary: sp.netSalary,
        carryIn: sp.carryIn,
        shortfall: sp.shortfall,
        advanceLines: sp.advanceLines,
        emergencyLines: sp.emergencyLines,
        leaveLines: sp.leaveLines,
        status: sp.status,
        paidOn: sp.paidOn,
      };
    }

    return {
      ...head,
      ...liveCalcFor(rec),
      status: "draft",
      paidOn: null,
    };
  }

  const weeklyEmps = useMemo(
    () =>
      items
        .filter(
          ({ employee: e, settings: s }) =>
            s?.monthlyBase != null &&
            e.joiningDate <= weeklyRange.end &&
            (!e.leavingDate || e.leavingDate >= weeklyRange.start),
        )
        .sort((a, b) => a.employee.name.localeCompare(b.employee.name)),
    [items, weeklyRange.start, weeklyRange.end],
  );

  const weeklySavedMap = useMemo(
    () =>
      new Map<string, WeeklyRangePayrollRecord>(
        weeklyRangePay.records.map((r) => [r.employeeId, r] as [string, WeeklyRangePayrollRecord]),
      ),
    [weeklyRangePay.records],
  );

  const sundayWorkedByDate = useMemo(() => {
    const map = new Map<string, Set<string>>();
    const activeIds = new Set(
      items.filter((x) => x.settings?.monthlyBase != null).map((x) => x.employee.id),
    );
    for (const r of att.records) {
      if (!activeIds.has(r.employeeId)) continue;
      if (!isSundayISO(r.date)) continue;
      if (r.status !== "full" && r.status !== "half") continue;
      const set = map.get(r.date) ?? new Set<string>();
      set.add(r.employeeId);
      map.set(r.date, set);
    }
    const counts = new Map<string, number>();
    for (const [d, set] of map.entries()) counts.set(d, set.size);
    return counts;
  }, [att.records, items]);

  const weeklyRows: WeeklyRangeEmployeeRow[] = useMemo(
    () =>
      weeklyEmps.map((rec, idx) => {
        const empId = rec.employee.id;
        const saved = weeklySavedMap.get(empId);
        const incentive = draftWeeklyIncentives[`${rangeKey}_${empId}`] ?? saved?.incentive ?? 0;
        const advancesInRange = adv.records
          .filter(
            (a) =>
              a.employeeId === empId && a.date >= weeklyRange.start && a.date <= weeklyRange.end,
          )
          .sort((a, b) => a.date.localeCompare(b.date));
        const advDeduction =
          saved?.status === "paid"
            ? saved.advancesDeduction
            : round2(advancesInRange.reduce((s, a) => s + a.amount, 0));

        const emergencyLines = emergencyLinesForRange(
          emg.advances,
          emg.repayments,
          empId,
          weeklyRange.start,
          weeklyRange.end,
        );
        const emergencyDeduction =
          saved?.status === "paid"
            ? saved.emergencyDeduction
            : round2(emergencyLines.reduce((s, l) => s + l.amount, 0));

        const pfDeduction =
          saved?.status === "paid"
            ? saved.pfDeduction
            : deductPf && rec.settings?.pfApplicable
              ? (rec.settings.pfAmount ?? 0)
              : 0;

        const empAtt = att.records
          .filter((r) => r.employeeId === empId)
          .map((r) => ({ date: r.date, status: r.status }));

        const carryForward =
          saved?.status === "paid"
            ? saved.carryIn
            : deductCarry
              ? (weeklyCarryMap.get(empId) ?? 0)
              : 0;

        const calc = computeWeeklyRangePayroll({
          monthlyBase: rec.settings?.monthlyBase ?? 0,
          joiningDate: rec.employee.joiningDate,
          leavingDate: rec.employee.leavingDate,
          startDate: weeklyRange.start,
          endDate: weeklyRange.end,
          records: empAtt,
          sundayPolicy,
          incentive,
          pfDeduction,
          carryForward,
          emergencyDeduction,
          advancesDeduction: advDeduction,
        });

        const status: WeeklyRangeRowStatus = saved
          ? saved.status === "paid"
            ? "paid"
            : "pending"
          : "preview";

        return {
          index: idx + 1,
          rec,
          calc,
          advancesInRange,
          emergencyLines,
          saved,
          status,
          paymentDate: saved?.paidOn ?? null,
        };
      }),
    [
      weeklyEmps,
      weeklySavedMap,
      weeklyCarryMap,
      draftWeeklyIncentives,
      rangeKey,
      adv.records,
      emg.advances,
      emg.repayments,
      deductPf,
      deductCarry,
      weeklyRange.start,
      weeklyRange.end,
      att.records,
      sundayPolicy,
    ],
  );

  const filteredWeeklyRows = useMemo(
    () =>
      weeklyRows.filter((r) => {
        if (weeklyStatusFilter === "sunday_worked" && r.calc.sundayWorkedUnits <= 0) return false;
        if (
          weeklyStatusFilter !== "all" &&
          weeklyStatusFilter !== "sunday_worked" &&
          r.status !== weeklyStatusFilter
        ) {
          return false;
        }
        if (!searchQuery.trim()) return true;
        return (
          matchesName(r.rec.employee.name, searchQuery) ||
          (r.rec.role ? matchesName(r.rec.role, searchQuery) : false)
        );
      }),
    [weeklyRows, weeklyStatusFilter, searchQuery],
  );

  const weeklyTotals = useMemo(() => {
    const first = weeklyRows[0]?.calc;
    return {
      employeeCount: weeklyRows.length,
      sundayStaffCount: weeklyRows.filter((r) => r.calc.sundayWorkedUnits > 0).length,
      monSatCount: first?.monSatTotalDays ?? 0,
      sundayCount: first?.sundaysInRange ?? 0,
      totalRegular: round2(weeklyRows.reduce((s, r) => s + r.calc.regularPay, 0)),
      totalPf: round2(weeklyRows.reduce((s, r) => s + r.calc.pfDeduction, 0)),
      totalCarryForward: round2(weeklyRows.reduce((s, r) => s + r.calc.carryForward, 0)),
      totalEmergency: round2(weeklyRows.reduce((s, r) => s + r.calc.emergencyDeduction, 0)),
      totalSunday: round2(weeklyRows.reduce((s, r) => s + r.calc.sundayPay, 0)),
      totalIncentive: round2(weeklyRows.reduce((s, r) => s + r.calc.incentive, 0)),
      totalAdvances: round2(weeklyRows.reduce((s, r) => s + r.calc.advancesDeduction, 0)),
      totalNet: round2(weeklyRows.reduce((s, r) => s + r.calc.netPayable, 0)),
      savedCount: weeklyRows.filter((r) => Boolean(r.saved)).length,
      paidCount: weeklyRows.filter((r) => r.status === "paid").length,
    };
  }, [weeklyRows]);

  const rows: PayrollEmployeeRow[] = emps.map((rec, idx) => {
    const sp = savedMap.get(rec.employee.id);
    const slip = slipFor(rec);
    const activeWeeks = computeActiveWeeks(
      rec.employee.joiningDate,
      rec.employee.leavingDate,
      month,
      dim,
    );
    const weekAmounts = splitNetAcrossWeeks(slip.netSalary, activeWeeks);
    const { status, paidWeeks, startedWeeks } = computeRowStatus(sp, activeWeeks);
    return {
      index: idx + 1,
      rec,
      slip,
      saved: sp,
      activeWeeks,
      weekAmounts,
      startedWeeks,
      paidWeeks,
      status,
      paymentDate: sp?.paidOn ?? null,
    };
  });

  const filteredRows = rows.filter((r) => {
    if (statusFilter !== "all" && r.status !== statusFilter) return false;
    if (!searchQuery.trim()) return true;
    return (
      matchesName(r.rec.employee.name, searchQuery) ||
      (r.rec.role ? matchesName(r.rec.role, searchQuery) : false)
    );
  });

  const detailRow = detailEmpId
    ? (rows.find((r) => r.rec.employee.id === detailEmpId) ?? null)
    : null;
  const incentiveRow = incentiveEmpId
    ? (rows.find((r) => r.rec.employee.id === incentiveEmpId) ?? null)
    : null;
  const weeklyDetailRow = weeklyDetailEmpId
    ? (weeklyRows.find((r) => r.rec.employee.id === weeklyDetailEmpId) ?? null)
    : null;
  const weeklyIncentiveRow = weeklyIncentiveEmpId
    ? (weeklyRows.find((r) => r.rec.employee.id === weeklyIncentiveEmpId) ?? null)
    : null;

  const toRecord = (rec: EmployeeRecord) => {
    const sl = slipFor(rec);
    return {
      id: `${month}_${rec.employee.id}`,
      employeeId: rec.employee.id,
      employeeName: sl.name,
      role: sl.role,
      month,
      baseSalary: sl.baseSalary,
      eligibleDays: sl.eligibleDays,
      eligibleBase: sl.eligibleBase,
      incentive: sl.incentive ?? 0,
      pf: sl.pf,
      fullLeave: sl.fullLeave,
      halfLeave: sl.halfLeave,
      leaveDeduction: sl.leaveDeduction,
      previousDeduction: sl.previousDeduction,
      emergencyDeduction: sl.emergencyDeduction,
      netSalary: sl.netSalary,
      carryIn: sl.carryIn,
      shortfall: sl.shortfall,
      advanceLines: sl.advanceLines,
      emergencyLines: sl.emergencyLines,
      leaveLines: sl.leaveLines,
    };
  };

  async function run(key: string, fn: () => Promise<void>, ok: string) {
    setBusy(key);
    try {
      await fn();
      toast.success(ok);
    } catch (err) {
      toast.error(payrollError(err));
    } finally {
      setBusy("");
    }
  }

  const save = (rec: EmployeeRecord) =>
    run(rec.employee.id, () => savePayroll(toRecord(rec)), "Payroll saved.");

  const handleSaveIncentive = async (row: PayrollEmployeeRow, incentive: number) => {
    const clean = round2(Math.max(0, incentive));
    if (row.saved) {
      await run(
        `inc-${row.saved.id}`,
        () => updateSavedIncentive(row.saved!, clean),
        `Incentive updated for ${row.rec.employee.name}.`,
      );
      setIncentiveEmpId(null);
      return;
    }
    setDraftIncentives((prev) => ({
      ...prev,
      [`${month}_${row.rec.employee.id}`]: clean,
    }));
    toast.success(`Incentive set for ${row.rec.employee.name}.`);
    setIncentiveEmpId(null);
  };

  /* ---------------- Google Drive backup ---------------- */

  const backupList = () =>
    emps.map((rec) => {
      const v = slipFor(rec);
      return {
        id: `${month}_${rec.employee.id}`,
        slip: { ...v, status: v.status === "draft" ? ("published" as const) : v.status },
      };
    });

  async function runBackup(list: ReturnType<typeof backupList>) {
    setBusy("drive");
    try {
      const r = await backupAllPayslips({ items: list, month, lang });
      if (r.failed.length === 0) {
        toast.success(`${r.saved.length} payslips saved to Google Drive.`);
      } else {
        toast.error(
          `${r.saved.length} saved to Google Drive, ${r.failed.length} failed. Tap "Backup to Google Drive" to try again.`,
        );
      }
    } catch (err) {
      console.error("drive backup error:", err);
      toast.error("Could not save to Google Drive. Please try again.");
    } finally {
      setBusy("");
    }
  }

  const backupNow = async () => {
    try {
      await getDriveToken();
    } catch (err) {
      console.error(err);
      toast.error("Google Drive permission was not given.");
      return;
    }
    await runBackup(backupList());
  };

  const fetchPayroll = async () => {
    setBusy("fetch");
    let created = 0;
    let updated = 0;
    try {
      for (const rec of emps) {
        const sp = savedMap.get(rec.employee.id);
        if (!sp) {
          await savePayroll(toRecord(rec));
          created++;
        } else if (sp.status !== "paid") {
          const fresh = liveCalcFor(rec, sp.incentive);
          await refreshPublishedPayroll(sp, {
            employeeName: rec.employee.name,
            role: rec.role,
            baseSalary: fresh.baseSalary,
            eligibleDays: fresh.eligibleDays,
            eligibleBase: fresh.eligibleBase,
            pf: fresh.pf,
            fullLeave: fresh.fullLeave,
            halfLeave: fresh.halfLeave,
            leaveDeduction: fresh.leaveDeduction,
            leaveLines: fresh.leaveLines,
            newAdvances: fresh.advanceLines,
            carryIn: fresh.carryIn,
          });
          updated++;
        }
      }
      if (created === 0 && updated === 0) {
        toast.success(`All ${fmtMonth(month)} payroll records are already paid and up to date.`);
      } else {
        toast.success(
          `Fetched current payroll for ${fmtMonth(month)} (${created} saved, ${updated} refreshed).`,
        );
      }
    } catch (err) {
      toast.error(payrollError(err));
    } finally {
      setBusy("");
    }
  };

  const payAll = async () => {
    setBusy("payall");

    let driveReady = true;
    try {
      await getDriveToken();
    } catch (err) {
      console.error(err);
      driveReady = false;
    }

    const today = todayISO();
    const list = rows
      .filter((r) => Boolean(r.saved))
      .map((r) => ({
        id: `${month}_${r.rec.employee.id}`,
        slip: { ...r.slip, status: "paid" as const, paidOn: r.slip.paidOn ?? today },
      }));

    try {
      for (const r of rows) {
        if (r.saved && r.saved.status !== "paid") {
          await markPaid(r.saved.id, r.saved.paidOn ?? today, r.activeWeeks);
        }
      }
      toast.success("All saved salaries marked as paid.");
    } catch (err) {
      toast.error(payrollError(err));
      setBusy("");
      return;
    }

    if (!driveReady) {
      toast.error(
        'Marked as paid, but Google Drive was not connected. Tap "Backup to Google Drive" to update the PDFs.',
      );
      setBusy("");
      return;
    }

    await runBackup(list);
  };

  const undo = (sp: PayrollRecord) => {
    if (sp.status === "paid" && !window.confirm("This salary is marked as paid. Remove it anyway?"))
      return;
    void run(
      sp.id,
      async () => {
        await undoPayroll(sp);
        setDetailEmpId(null);
      },
      "Payroll removed. Advances and repayments are back.",
    );
  };

  const sundayPolicyLabel =
    sundayPolicy.mode === "fixed"
      ? `${inr(sundayPolicy.fixedAmount)}/day`
      : `${sundayPolicy.multiplier}×`;

  const toWeeklyRecordInput = (
    r: WeeklyRangeEmployeeRow,
    status: "published" | "paid",
    paidOn: string | null,
  ): SaveWeeklyRangeInput => ({
    rangeKey,
    startDate: r.calc.startDate,
    endDate: r.calc.endDate,
    employeeId: r.rec.employee.id,
    employeeName: r.rec.employee.name,
    role: r.rec.role,
    baseSalary: r.rec.settings?.monthlyBase ?? 0,
    monSatWorkedUnits: r.calc.monSatWorkedUnits,
    sundayWorkedUnits: r.calc.sundayWorkedUnits,
    regularPay: r.calc.regularPay,
    sundayPay: r.calc.sundayPay,
    sundayPolicyMode: sundayPolicy.mode,
    sundayMultiplier: sundayPolicy.multiplier,
    sundayFixedAmount: sundayPolicy.fixedAmount,
    incentive: r.calc.incentive,
    pfDeduction: r.calc.pfDeduction,
    carryIn: r.calc.carryForward,
    emergencyDeduction: r.calc.emergencyDeduction,
    advancesDeduction: r.calc.advancesDeduction,
    netSalary: r.calc.netPayable,
    shortfall: r.calc.shortfall,
    status,
    paidOn,
  });

  const toWeeklyRangeSlip = (r: WeeklyRangeEmployeeRow): WeeklyRangeSlipData => ({
    startDate: r.calc.startDate,
    endDate: r.calc.endDate,
    name: r.rec.employee.name,
    role: r.rec.role,
    phone: r.rec.employee.phone,
    monSatWorkedUnits: r.calc.monSatWorkedUnits,
    monSatTotalDays: r.calc.monSatTotalDays,
    regularPay: r.calc.regularPay,
    sundayWorkedUnits: r.calc.sundayWorkedUnits,
    sundayPay: r.calc.sundayPay,
    sundayPolicyLabel,
    incentive: r.calc.incentive,
    pfDeduction: r.calc.pfDeduction,
    carryIn: r.calc.carryForward,
    emergencyLines: r.emergencyLines,
    emergencyDeduction: r.calc.emergencyDeduction,
    advanceLines: r.advancesInRange.map((a) => ({
      id: a.id,
      date: a.date,
      amount: a.amount,
      note: a.note,
    })),
    advancesDeduction: r.calc.advancesDeduction,
    netPayable: r.calc.netPayable,
    shortfall: r.calc.shortfall,
    status: r.saved ? r.saved.status : "draft",
    paidOn: r.paymentDate,
  });

  const handleSaveWeeklySnapshot = async () => {
    const unsavedOrPending = weeklyRows.filter((r) => r.status !== "paid");
    if (unsavedOrPending.length === 0) return;
    await run(
      "weekly-save",
      () =>
        saveWeeklyRangeBatch(
          unsavedOrPending.map((r) => toWeeklyRecordInput(r, "published", null)),
        ),
      `Saved weekly pay snapshot for ${fmtDate(weeklyRange.start)} – ${fmtDate(weeklyRange.end)}.`,
    );
  };

  const handleSaveWeeklyRow = async (r: WeeklyRangeEmployeeRow) => {
    await run(
      `wsave-${r.rec.employee.id}`,
      () => saveWeeklyRangeBatch([toWeeklyRecordInput(r, "published", null)]),
      `Saved weekly pay for ${r.rec.employee.name}.`,
    );
  };

  const handleSaveWeeklyIncentive = async (r: WeeklyRangeEmployeeRow, incentive: number) => {
    const clean = round2(Math.max(0, incentive));
    if (r.saved) {
      await run(
        `winc-${r.saved.id}`,
        () => updateWeeklyRangeIncentive(r.saved!, clean),
        `Incentive updated for ${r.rec.employee.name}.`,
      );
      setWeeklyIncentiveEmpId(null);
      return;
    }
    setDraftWeeklyIncentives((prev) => ({
      ...prev,
      [`${rangeKey}_${r.rec.employee.id}`]: clean,
    }));
    toast.success(`Incentive set for ${r.rec.employee.name}.`);
    setWeeklyIncentiveEmpId(null);
  };

  const handleMarkSundayAttendance = async (
    r: WeeklyRangeEmployeeRow,
    date: string,
    status: AttStatus,
  ) => {
    await run(
      `sun-${r.rec.employee.id}-${date}`,
      () =>
        saveAttendance(
          [
            {
              docId: attendanceDocId(date, r.rec.employee.id),
              employeeId: r.rec.employee.id,
              employeeName: r.rec.employee.name,
              date,
              status,
            },
          ],
          { isOwner: true },
        ),
      status === "leave"
        ? `Reset ${fmtDate(date)} to Holiday for ${r.rec.employee.name}.`
        : `Marked ${r.rec.employee.name} ${status === "full" ? "Present (Full)" : "Half Day"} on ${fmtDate(date)}.`,
    );
  };

  const handleUndoWeeklyRow = async (r: WeeklyRangeEmployeeRow) => {
    if (!r.saved) return;
    await run(
      `wundo-${r.saved.id}`,
      async () => {
        await undoWeeklyRangePayroll(r.saved!.id);
        setWeeklyDetailEmpId(null);
      },
      `Removed saved weekly record for ${r.rec.employee.name}.`,
    );
  };

  const handleConfirmPayment = async ({ paidOn }: { paidOn: string }) => {
    if (!paymentPrompt) return;
    const prompt = paymentPrompt;

    if (prompt.kind === "employee-pay") {
      const r = prompt.row;
      if (!r.saved) return;
      await run(
        r.saved.id,
        async () => {
          await markPaid(r.saved!.id, paidOn, r.activeWeeks);
          setPaymentPrompt(null);
        },
        `Marked ${r.rec.employee.name} as paid.`,
      );
      return;
    }

    if (prompt.kind === "employee-edit") {
      const r = prompt.row;
      if (!r.saved) return;
      await run(
        r.saved.id,
        async () => {
          await updatePaymentDate(r.saved!.id, paidOn);
          setPaymentPrompt(null);
        },
        `Payment date updated for ${r.rec.employee.name}.`,
      );
      return;
    }

    if (prompt.kind === "weekly-range-pay") {
      const r = prompt.row;
      await run(
        `wpay-${r.rec.employee.id}`,
        async () => {
          if (!r.saved) {
            await saveWeeklyRangeBatch([toWeeklyRecordInput(r, "paid", paidOn)]);
          } else {
            await markWeeklyRangePaid(r.saved.id, paidOn);
          }
          setPaymentPrompt(null);
        },
        `Marked ${r.rec.employee.name} as paid.`,
      );
      return;
    }

    if (prompt.kind === "weekly-range-edit") {
      const r = prompt.row;
      if (!r.saved) return;
      await run(
        `wedit-${r.saved.id}`,
        async () => {
          await updatePaymentDate(r.saved!.id, paidOn);
          setPaymentPrompt(null);
        },
        `Payment date updated for ${r.rec.employee.name}.`,
      );
      return;
    }

    if (prompt.kind === "weekly-range-pay-all") {
      const unpaid = weeklyRows.filter((r) => r.status !== "paid");
      await run(
        "weekly-pay-all",
        async () => {
          if (unpaid.length > 0) {
            await saveWeeklyRangeBatch(unpaid.map((r) => toWeeklyRecordInput(r, "paid", paidOn)));
          }
          setPaymentPrompt(null);
        },
        `Marked ${unpaid.length} employee${unpaid.length === 1 ? "" : "s"} as paid.`,
      );
    }
  };

  const handleRollbackPaid = async (keepFirstTwo: boolean) => {
    const paidRows = rows.filter((r) => r.saved && (r.status === "paid" || r.paidWeeks.length > 0));
    if (paidRows.length === 0) return;

    await run(
      "rollback-all",
      async () => {
        const updates = paidRows.map((r) => {
          const nextPaid = keepFirstTwo ? r.activeWeeks.filter((aw) => aw === 1 || aw === 2) : [];
          return {
            id: r.saved!.id,
            startedWeeks: r.activeWeeks,
            paidWeeks: nextPaid,
            status: "published" as const,
            paidOn: nextPaid.length > 0 ? r.saved!.paidOn : null,
          };
        });
        await updateWeekProgress(updates);
        setRollbackOpen(false);
      },
      keepFirstTwo
        ? "Rolled back to Partial (Weeks 1 & 2 kept as Paid)."
        : "Reset all saved payrolls to Pending.",
    );
  };

  const prepareWeeklyRangeHandoff = () => {
    saveWeeklyRangeWaHandoff(
      rangeKey,
      weeklyRows.map((r) => ({
        employeeId: r.rec.employee.id,
        slip: toWeeklyRangeSlip(r),
      })),
    );
  };

  const weeklyRangeWhatsAppHref = (empId?: string) =>
    `/weekly-whatsapp?start=${encodeURIComponent(weeklyRange.start)}&end=${encodeURIComponent(weeklyRange.end)}&lang=${lang}${
      empId ? `&emp=${encodeURIComponent(empId)}` : ""
    }`;

  const total = round2(rows.reduce((t, r) => t + r.slip.netSalary, 0));
  const anySaved = emps.some((rec) => savedMap.has(rec.employee.id));
  const unpaidSaved = rows.filter((r) => r.saved && r.saved.status !== "paid");
  const paidRows = rows.filter((r) => r.saved && (r.status === "paid" || r.paidWeeks.length > 0));

  return (
    <>
      <PageHeader
        title={mode === "monthly" ? "Monthly Payroll" : "Weekly Pay"}
        subtitle={
          mode === "monthly"
            ? "Fetch current payroll, add incentives, print payslips, and back up to Google Drive."
            : "Pick custom dates on the calendar. Sundays are holidays by default and paid at your chosen rate when present."
        }
      />

      {error && (
        <div className="mb-4 rounded-lg bg-danger-soft p-3 text-sm text-destructive">{error}</div>
      )}

      {/* Top toolbar: Row 1 = Month (Monthly) or Period readout (Weekly), Mode Switch, Language Switch; Row 2 = Actions */}
      <div className="mb-5 space-y-2.5 rounded-xl border border-border bg-card/70 p-3 shadow-card">
        {/* Row 1 */}
        <div className="flex flex-wrap items-center gap-2">
          {mode === "monthly" ? (
            <Input
              type="month"
              value={month}
              max={thisMonth()}
              onChange={(e) => e.target.value && setMonth(e.target.value)}
              className="h-10 w-auto bg-card font-medium"
              aria-label="Payroll month"
            />
          ) : (
            <div className="flex h-10 items-center rounded-md border border-border bg-card px-3 text-sm font-semibold text-primary tabular-nums">
              {fmtDate(weeklyRange.start)} – {fmtDate(weeklyRange.end)}
            </div>
          )}

          <div
            className="flex h-10 overflow-hidden rounded-md border border-border bg-card"
            role="group"
            aria-label="Pay type"
          >
            {(["monthly", "weekly"] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setMode(k)}
                className={`px-3.5 text-sm font-medium transition-colors cursor-pointer ${
                  mode === k
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-muted/50"
                }`}
              >
                {k === "monthly" ? "Monthly pay" : "Weekly pay"}
              </button>
            ))}
          </div>

          <div
            className="ml-auto flex h-10 overflow-hidden rounded-md border border-border bg-card"
            role="group"
            aria-label="Payslip language"
          >
            {(["en", "ta"] as const).map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => setLang(l)}
                className={`px-3.5 text-sm font-medium transition-colors cursor-pointer ${
                  lang === l
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-muted/50"
                }`}
              >
                {l === "en" ? "English" : "தமிழ்"}
              </button>
            ))}
          </div>
        </div>

        {/* Row 2 */}
        <div className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-2.5">
          {mode === "monthly" ? (
            <>
              <Button
                className="h-10"
                onClick={fetchPayroll}
                disabled={!ready || emps.length === 0 || busy !== ""}
              >
                <RefreshCw className={`size-4 ${busy === "fetch" ? "animate-spin" : ""}`} />
                {busy === "fetch" ? "Fetching payroll..." : "Fetch payroll"}
              </Button>

              <Button
                variant="outline"
                className="h-10 bg-card"
                disabled={!ready || emps.length === 0}
                onClick={() => setSlips(emps.map(slipFor))}
              >
                <Printer className="size-4" />
                Print all payslip
              </Button>

              <Button
                variant="outline"
                className="h-10 bg-card"
                onClick={backupNow}
                disabled={!ready || emps.length === 0 || busy !== ""}
              >
                {busy === "drive" ? "Backing up..." : "Backup to Google Drive"}
              </Button>

              {ready && anySaved && (
                <div className="ml-auto flex flex-wrap items-center gap-2">
                  {unpaidSaved.length > 0 ? (
                    <Button className="h-10" onClick={payAll} disabled={busy !== ""}>
                      <CheckCircle2 className="size-4" />
                      {busy === "payall"
                        ? "Paying..."
                        : busy === "drive"
                          ? "Saving to Google Drive..."
                          : `Pay all (${unpaidSaved.length})`}
                    </Button>
                  ) : (
                    <>
                      <Pill tone="ok">All paid</Pill>
                      {paidRows.length > 0 && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-9 bg-card text-xs"
                          disabled={busy !== ""}
                          onClick={() => setRollbackOpen(true)}
                        >
                          <RotateCcw className="size-3.5" />
                          Rollback
                        </Button>
                      )}
                    </>
                  )}
                </div>
              )}
            </>
          ) : (
            <>
              <div className="text-xs font-medium text-muted-foreground tabular-nums">
                {weeklyTotals.monSatCount} Mon–Sat · {weeklyTotals.sundayCount}{" "}
                {weeklyTotals.sundayCount === 1 ? "Sunday" : "Sundays"} · Sunday rule:{" "}
                <span className="font-semibold text-foreground">{sundayPolicyLabel}</span>
              </div>

              <div className="ml-auto flex flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  className="h-10 bg-card"
                  disabled={!ready || weeklyRows.length === 0}
                  onClick={() => setWeeklyRangeSlips(weeklyRows.map(toWeeklyRangeSlip))}
                >
                  <Printer className="size-4" />
                  Print all payslips
                </Button>

                {ready && weeklyRows.length > 0 && (
                  <Button
                    asChild
                    variant="outline"
                    className="h-10 border-emerald-200 bg-card text-emerald-700 hover:bg-emerald-50 hover:text-emerald-800"
                  >
                    <a
                      href={weeklyRangeWhatsAppHref()}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={prepareWeeklyRangeHandoff}
                    >
                      <MessageCircle className="size-4" />
                      WhatsApp
                    </a>
                  </Button>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* MONTHLY PAY TAB */}
      {mode === "monthly" &&
        (!ready ? (
          <p className="text-muted-foreground">Loading...</p>
        ) : emps.length === 0 ? (
          <EmptyState
            icon={Receipt}
            title="No monthly salary employees"
            text="Employees with salary type A, B or C appear here."
          />
        ) : (
          <section className="overflow-hidden rounded-xl border border-border bg-card shadow-card">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3.5">
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2">
                  <Users className="size-5 text-primary" />
                  <h2 className="text-lg font-bold text-primary">Employee Payroll Details</h2>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <span className="rounded-md bg-muted px-2 py-0.5 font-semibold text-foreground tabular-nums">
                    Total Net: {inr(total)}
                  </span>
                  <span className="tabular-nums">
                    {rows.filter((r) => r.status === "paid").length} of {rows.length} paid
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search employee..."
                    aria-label="Search employee"
                    className="h-9 w-48 bg-background pl-8 text-sm sm:w-56"
                  />
                </div>

                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as "all" | RowStatus)}
                  aria-label="Filter by status"
                  className="h-9 rounded-md border border-input bg-background px-2.5 text-sm font-medium text-foreground"
                >
                  <option value="all">All Status</option>
                  <option value="paid">Paid</option>
                  <option value="partial">Partial</option>
                  <option value="pending">Pending</option>
                  <option value="not_started">Not Started</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="text-left text-xs font-semibold">
                    <th className="px-3 py-2.5">#</th>
                    <th className="px-3 py-2.5">Employee</th>
                    <th className="px-3 py-2.5 text-right">Salary</th>
                    <th className="px-3 py-2.5 text-right whitespace-nowrap">C/F AMT</th>
                    <th className="px-3 py-2.5">Incentive</th>
                    <th className="px-3 py-2.5 text-right">Total</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {filteredRows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={8}
                        className="px-4 py-8 text-center text-sm text-muted-foreground"
                      >
                        No employees match the current search or status filter.
                      </td>
                    </tr>
                  ) : (
                    filteredRows.map((row) => {
                      const inc = row.slip.incentive ?? 0;
                      const isBusy = busy !== "";
                      const sp = row.saved;

                      return (
                        <tr
                          key={row.rec.employee.id}
                          className="transition-colors hover:bg-muted/35"
                        >
                          <td className="px-3 py-2.5 text-xs text-muted-foreground tabular-nums">
                            {row.index}
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-medium text-foreground">
                              {row.rec.employee.name}
                            </div>
                            {row.rec.role && (
                              <div className="text-[11px] text-muted-foreground">
                                {row.rec.role}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-foreground">
                            {inr(row.slip.baseSalary)}
                          </td>
                          <td
                            className={`px-3 py-2.5 text-right tabular-nums whitespace-nowrap ${
                              row.slip.carryIn > 0
                                ? "font-medium text-destructive"
                                : "text-muted-foreground"
                            }`}
                          >
                            {row.slip.carryIn > 0 ? `− ${inr(row.slip.carryIn)}` : "—"}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <Button
                              type="button"
                              size="sm"
                              variant={inc > 0 ? "secondary" : "outline"}
                              disabled={isBusy}
                              onClick={() => setIncentiveEmpId(row.rec.employee.id)}
                              className={`h-8 text-xs font-medium tabular-nums ${
                                inc > 0
                                  ? "border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                                  : "bg-card text-foreground hover:bg-muted"
                              }`}
                            >
                              {inc > 0 ? (
                                <>
                                  <Sparkles className="size-3.5 text-emerald-600" />+ {inr(inc)}
                                </>
                              ) : (
                                <>
                                  <Plus className="size-3.5" />
                                  Incentive
                                </>
                              )}
                            </Button>
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            <div className="font-bold text-foreground">
                              {inr(row.slip.netSalary)}
                            </div>
                            {(row.slip.eligibleDays !== dim || row.slip.shortfall > 0) && (
                              <div className="text-[11px] text-muted-foreground">
                                {row.slip.eligibleDays !== dim
                                  ? `${row.slip.eligibleDays}/${dim}d`
                                  : ""}
                                {row.slip.eligibleDays !== dim && row.slip.shortfall > 0
                                  ? " · "
                                  : ""}
                                {row.slip.shortfall > 0 ? `-${inr(row.slip.shortfall)}` : ""}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2.5">
                            <RowStatusBadge status={row.status} />
                            {row.paymentDate && (
                              <div className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
                                {formatPaymentDate(row.paymentDate)}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-8 bg-card px-2.5 text-xs font-medium"
                                onClick={() => setDetailEmpId(row.rec.employee.id)}
                              >
                                <Eye className="size-3.5" />
                                View
                              </Button>

                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    className="size-8 p-0 text-muted-foreground hover:text-foreground"
                                    aria-label={`More actions for ${row.rec.employee.name}`}
                                  >
                                    <MoreVertical className="size-4" />
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="w-48">
                                  <DropdownMenuItem
                                    onClick={() => setIncentiveEmpId(row.rec.employee.id)}
                                  >
                                    <Sparkles className="size-4" />
                                    {inc > 0 ? "Edit Incentive" : "Add Incentive"}
                                  </DropdownMenuItem>
                                  {!sp && (
                                    <DropdownMenuItem
                                      disabled={isBusy}
                                      onClick={() => save(row.rec)}
                                    >
                                      <Save className="size-4" />
                                      Save Record
                                    </DropdownMenuItem>
                                  )}
                                  {sp && row.status !== "paid" && (
                                    <DropdownMenuItem
                                      disabled={isBusy}
                                      onClick={() =>
                                        setPaymentPrompt({ kind: "employee-pay", row })
                                      }
                                    >
                                      <CheckCircle2 className="size-4" />
                                      Mark as Paid
                                    </DropdownMenuItem>
                                  )}
                                  {sp && row.status === "paid" && (
                                    <DropdownMenuItem
                                      disabled={isBusy}
                                      onClick={() =>
                                        setPaymentPrompt({ kind: "employee-edit", row })
                                      }
                                    >
                                      <Clock className="size-4" />
                                      Edit Payment Date
                                    </DropdownMenuItem>
                                  )}
                                  <DropdownMenuItem onClick={() => setSlips([row.slip])}>
                                    <Printer className="size-4" />
                                    Print Payslip
                                  </DropdownMenuItem>
                                  {sp && (
                                    <>
                                      <DropdownMenuSeparator />
                                      <DropdownMenuItem
                                        disabled={isBusy}
                                        className="text-destructive focus:text-destructive"
                                        onClick={() => undo(sp)}
                                      >
                                        <Trash2 className="size-4" />
                                        Undo Payroll
                                      </DropdownMenuItem>
                                    </>
                                  )}
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        ))}

      {/* WEEKLY PAY TAB — Calendar Range Picker + Sunday Rule Console + Weekly Pay Ledger Table */}
      {mode === "weekly" && ready && (
        <>
          <WeeklyCalendarConsole
            startDate={weeklyRange.start}
            endDate={weeklyRange.end}
            sundayWorkedByDate={sundayWorkedByDate}
            sundayPolicy={sundayPolicy}
            deductPf={deductPf}
            deductCarry={deductCarry}
            isAutoFirstWeek={isAutoFirstWeek}
            totals={weeklyTotals}
            busy={busy}
            ready={ready}
            onChangeRange={(start, end) => {
              setWeeklyRange({ start, end });
              const first = isFirstWeekRange(start, end);
              setDeductPf(first);
              setDeductCarry(first);
            }}
            onChangeSundayPolicy={setSundayPolicy}
            onToggleDeductPf={setDeductPf}
            onToggleDeductCarry={setDeductCarry}
            onSaveSnapshot={() => void handleSaveWeeklySnapshot()}
            onMarkRangePaid={() => {
              const unpaidCount = weeklyRows.filter((r) => r.status !== "paid").length;
              const unpaidNet = round2(
                weeklyRows
                  .filter((r) => r.status !== "paid")
                  .reduce((s, r) => s + r.calc.netPayable, 0),
              );
              setPaymentPrompt({
                kind: "weekly-range-pay-all",
                startDate: weeklyRange.start,
                endDate: weeklyRange.end,
                count: unpaidCount,
                totalNet: unpaidNet,
              });
            }}
          />

          {weeklyEmps.length === 0 ? (
            <EmptyState
              icon={Receipt}
              title="No salaried employees in selected dates"
              text="Employees with monthly salary (type A, B or C) active during these dates appear here."
            />
          ) : (
            <WeeklyPayTable
              rows={filteredWeeklyRows}
              startDate={weeklyRange.start}
              endDate={weeklyRange.end}
              sundayPolicy={sundayPolicy}
              searchQuery={searchQuery}
              statusFilter={weeklyStatusFilter}
              busy={busy}
              onSearchChange={setSearchQuery}
              onStatusFilterChange={setWeeklyStatusFilter}
              onOpenDetail={(r) => setWeeklyDetailEmpId(r.rec.employee.id)}
              onOpenIncentive={(r) => setWeeklyIncentiveEmpId(r.rec.employee.id)}
              onSaveRow={(r) => void handleSaveWeeklyRow(r)}
              onMarkPaidRow={(r) => setPaymentPrompt({ kind: "weekly-range-pay", row: r })}
              onEditDateRow={(r) => setPaymentPrompt({ kind: "weekly-range-edit", row: r })}
              onUndoRow={(r) => void handleUndoWeeklyRow(r)}
              onPrintRow={(r) => setWeeklyRangeSlips([toWeeklyRangeSlip(r)])}
              whatsAppHrefForRow={(r) => weeklyRangeWhatsAppHref(r.rec.employee.id)}
              onPrepareWhatsApp={prepareWeeklyRangeHandoff}
            />
          )}
        </>
      )}

      {mode === "weekly" && !ready && <p className="text-muted-foreground">Loading...</p>}

      {/* Dialogs */}
      <EmployeePayrollDialog
        row={detailRow}
        month={month}
        busy={busy !== ""}
        onClose={() => setDetailEmpId(null)}
        onSave={(row) => void save(row.rec)}
        onSaveIncentive={(row, inc) => void handleSaveIncentive(row, inc)}
        onMarkPaidClick={(row) => setPaymentPrompt({ kind: "employee-pay", row })}
        onEditDateClick={(row) => setPaymentPrompt({ kind: "employee-edit", row })}
        onPrintPayslip={(row) => setSlips([row.slip])}
        onUndo={(row) => row.saved && undo(row.saved)}
      />

      <IncentiveDialog
        row={incentiveRow}
        month={month}
        busy={busy !== ""}
        onClose={() => setIncentiveEmpId(null)}
        onSave={(row, inc) => void handleSaveIncentive(row, inc)}
      />

      <WeeklyEmployeeDialog
        row={weeklyDetailRow}
        sundayPolicy={sundayPolicy}
        busy={busy !== ""}
        onClose={() => setWeeklyDetailEmpId(null)}
        onMarkSundayAttendance={(row, date, status) =>
          void handleMarkSundayAttendance(row, date, status)
        }
        onSaveIncentive={(row, inc) => void handleSaveWeeklyIncentive(row, inc)}
        onSave={(row) => void handleSaveWeeklyRow(row)}
        onMarkPaid={(row) => setPaymentPrompt({ kind: "weekly-range-pay", row })}
        onEditDate={(row) => setPaymentPrompt({ kind: "weekly-range-edit", row })}
        onPrint={(row) => setWeeklyRangeSlips([toWeeklyRangeSlip(row)])}
        onUndo={(row) => void handleUndoWeeklyRow(row)}
      />

      <WeeklyIncentiveDialog
        row={weeklyIncentiveRow}
        busy={busy !== ""}
        onClose={() => setWeeklyIncentiveEmpId(null)}
        onSave={(row, inc) => void handleSaveWeeklyIncentive(row, inc)}
      />

      <PaymentRefDialog
        prompt={paymentPrompt}
        month={month}
        busy={busy !== ""}
        onClose={() => setPaymentPrompt(null)}
        onConfirm={(data) => void handleConfirmPayment(data)}
      />

      <RollbackPaidDialog
        open={rollbackOpen}
        paidCount={paidRows.length}
        month={month}
        busy={busy !== ""}
        onClose={() => setRollbackOpen(false)}
        onRollbackToFirstTwoWeeks={() => void handleRollbackPaid(true)}
        onRollbackToPending={() => void handleRollbackPaid(false)}
      />

      {(slips || weeklyRangeSlips) && (
        <Payslip
          slips={slips ?? []}
          weeklyRanges={weeklyRangeSlips ?? []}
          lang={lang}
          onClose={() => {
            setSlips(null);
            setWeeklyRangeSlips(null);
          }}
        />
      )}
    </>
  );
}
