import { createFileRoute } from "@tanstack/react-router";
import {
  CheckCircle2,
  Clock,
  Eye,
  MessageCircle,
  MoreVertical,
  Play,
  Printer,
  Receipt,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Users,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { EmptyState, PageHeader } from "@/components/AppShell";
import {
  Payslip,
  type PayslipLang,
  type SlipData,
  type WeeklySlipData,
} from "@/components/Payslip";
import {
  EmployeePayrollDialog,
  PaymentRefDialog,
  RollbackPaidDialog,
  WhatsAppQueueDialog,
  type PaymentPromptState,
} from "@/components/payroll/PayrollDialogs";
import { PayrollWeekCards } from "@/components/payroll/PayrollWeekCards";
import {
  WEEKS,
  computeActiveWeeks,
  computeRowStatus,
  computeWeekSummaries,
  formatPaymentDate,
  splitNetAcrossWeeks,
  weekRange,
  type PayrollEmployeeRow,
  type RowStatus,
  type WeekNumber,
} from "@/components/payroll/payrollTypes";
import { pageHead } from "@/components/ui-bits";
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  computePayroll,
  daysInMonth,
  fmtDate,
  fmtMonth,
  inr,
  prevMonth,
  resolveEmployeeBaseSalary,
  round2,
  thisMonth,
} from "@/lib/calc";
import type { Lang } from "@/lib/payslipLabels";
import { matchesName } from "@/lib/tamilSearch";
import { SALARY_TYPES } from "@/lib/types";
import { cn } from "@/lib/utils";
import { computeWeeklyDeductionCalc } from "@/lib/weeklySlips";
import { saveWeeklyWaHandoff, type WeeklyWaHandoffItem } from "@/lib/weeklyWaHandoff";
import { useAdvances } from "@/services/advanceService";
import { useAttendance } from "@/services/attendanceService";
import { getDriveToken } from "@/services/driveService";
import { useEmergencies } from "@/services/emergencyService";
import { useEmployees, type EmployeeRecord } from "@/services/employeeService";
import {
  advanceLinesFor,
  emergencyLinesFor,
  markPaid,
  payrollError,
  rollbackPayrollBatch,
  savePayroll,
  setWeekPaidState,
  setWeekStarted,
  syncUnpaidPayroll,
  undoPayroll,
  updateIncentive,
  updatePaymentMeta,
  usePayroll,
  type LeaveLine,
  type PayrollRecord,
} from "@/services/payrollService";
import { backupAllPayslips } from "@/services/payslipBackup";

export const Route = createFileRoute("/_app/payroll")({
  head: pageHead("Monthly Payroll", "Calculate, save and pay monthly salaries at Maayon."),
  component: PayrollPage,
});

const defaultTemplate = (month: string) =>
  `Dear Employee,\nYour ${fmtMonth(month)} salary has been processed.\nThank you!`;

function RowStatusBadge({ status }: { status: RowStatus }) {
  if (status === "paid") {
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 border border-emerald-200/80 whitespace-nowrap">
        <CheckCircle2 className="size-3 text-emerald-600" />
        Paid
      </span>
    );
  }
  if (status === "partial") {
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-700 border border-sky-200 whitespace-nowrap">
        <CheckCircle2 className="size-3 text-sky-600" />
        Partial
      </span>
    );
  }
  if (status === "pending") {
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700 border border-amber-200/80 whitespace-nowrap">
        <Clock className="size-3 text-amber-600" />
        Pending
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 border border-slate-200 whitespace-nowrap">
      <Play className="size-2.5 fill-current text-slate-500" />
      Not Started
    </span>
  );
}

function PayrollPage() {
  const { all: items, loading: empLoading } = useEmployees();
  const adv = useAdvances();
  const emg = useEmergencies();
  const [month, setMonth] = useState(thisMonth());
  const [y, m] = month.split("-").map(Number) as [number, number];
  const dim = daysInMonth(y, m);
  const monthStart = `${month}-01`;
  const monthEnd = `${month}-${String(dim).padStart(2, "0")}`;
  const att = useAttendance(monthStart, monthEnd);
  const pay = usePayroll(month);
  const prevPay = usePayroll(prevMonth(month));

  const [busy, setBusy] = useState("");
  const [slips, setSlips] = useState<SlipData[] | null>(null);
  const [weeklySlips, setWeeklySlips] = useState<WeeklySlipData[] | null>(null);
  const [payslipLang, setPayslipLang] = useState<PayslipLang | undefined>(undefined);
  const [autoPrintSlips, setAutoPrintSlips] = useState(false);
  const [week, setWeek] = useState<number>(1);
  const [mode, setMode] = useState<"monthly" | "weekly">("monthly");
  const [lang, setLang] = useState<Lang>("en");

  // Search, filters & dialogs state
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | RowStatus>("all");
  const [detailEmpId, setDetailEmpId] = useState<string | null>(null);
  const [paymentPrompt, setPaymentPrompt] = useState<PaymentPromptState>(null);
  const [rollbackOpen, setRollbackOpen] = useState(false);
  const [waOpen, setWaOpen] = useState(false);
  const [waTargetId, setWaTargetId] = useState<string | null>(null);
  const [incentiveDrafts, setIncentiveDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    try {
      const raw = localStorage.getItem(`maayon_incentive_drafts_${month}`);
      setIncentiveDrafts(raw ? (JSON.parse(raw) as Record<string, string>) : {});
    } catch {
      setIncentiveDrafts({});
    }
  }, [month]);

  const persistIncentiveDrafts = (next: Record<string, string>) => {
    setIncentiveDrafts(next);
    try {
      if (Object.keys(next).length === 0) {
        localStorage.removeItem(`maayon_incentive_drafts_${month}`);
      } else {
        localStorage.setItem(`maayon_incentive_drafts_${month}`, JSON.stringify(next));
      }
    } catch {
      /* storage unavailable */
    }
  };

  const ready =
    !empLoading && !adv.loading && !emg.loading && !att.loading && !pay.loading && !prevPay.loading;

  const carryMap = useMemo(
    () =>
      new Map<string, number>(
        prevPay.records.map((r) => [r.employeeId, r.shortfall] as [string, number]),
      ),
    [prevPay.records],
  );

  const emps = useMemo(
    () =>
      items
        .filter(({ employee: e, settings: s }) => {
          if (!s) return false;
          const hasSalary = s.monthlyBase != null || resolveEmployeeBaseSalary(s, dim) > 0;
          if (!hasSalary) return false;
          const activeFrom = !e.joiningDate || e.joiningDate <= monthEnd;
          const activeTo = !e.leavingDate || e.leavingDate >= monthStart;
          return activeFrom && activeTo;
        })
        .sort((a, b) => a.employee.name.localeCompare(b.employee.name)),
    [items, monthStart, monthEnd, dim],
  );

  const savedMap = useMemo(
    () =>
      new Map<string, PayrollRecord>(
        pay.records.map((r) => [r.employeeId, r] as [string, PayrollRecord]),
      ),
    [pay.records],
  );

  const incentiveFor = (empId: string) => {
    if (incentiveDrafts[empId] !== undefined) {
      return Math.max(0, round2(Number(incentiveDrafts[empId]) || 0));
    }
    return savedMap.get(empId)?.incentive ?? 0;
  };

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

    if (sp && sp.status === "paid") {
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

    const s = rec.settings;
    const baseSalary = resolveEmployeeBaseSalary(s, dim);
    const leaveLines: LeaveLine[] = att.records
      .filter((r) => r.employeeId === e.id && r.status !== "full")
      .map((r) => ({
        date: r.date,
        kind: r.status === "leave" ? ("full" as const) : ("half" as const),
      }))
      .sort((a, b) => a.date.localeCompare(b.date));
    const fullLeave = leaveLines.filter((l) => l.kind === "full").length;
    const halfLeave = leaveLines.length - fullLeave;
    const freshAdvances = advanceLinesFor(adv.records, e.id, monthEnd);
    const advanceLines = sp
      ? [
          ...sp.advanceLines,
          ...freshAdvances.filter((a) => !sp.advanceLines.some((old) => old.id === a.id)),
        ].sort((a, b) => a.date.localeCompare(b.date))
      : freshAdvances;
    const emergencyLines = emergencyLinesFor(emg.advances, emg.repayments, e.id, month);
    const previous = round2(advanceLines.reduce((t, l) => t + l.amount, 0));
    const emergency = round2(emergencyLines.reduce((t, l) => t + l.amount, 0));
    const carry = carryMap.get(e.id) ?? 0;
    const incentive = incentiveFor(e.id);
    const r = computePayroll({
      base: baseSalary,
      pf: s?.pfApplicable ? (s.pfAmount ?? 0) : 0,
      joining: e.joiningDate || monthStart,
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
      ...head,
      baseSalary,
      eligibleDays: r.eligibleDays,
      eligibleBase: r.eligibleBase,
      incentive: r.incentive,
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
      status: sp ? sp.status : "draft",
      paidOn: sp?.paidOn ?? null,
    };
  }

  /** Cumulative weekly reduction calculation (for Weekly Deductions mode). */
  function calcWeek(rec: EmployeeRecord, w: number) {
    return computeWeeklyDeductionCalc({
      rec,
      month,
      dim,
      week: w,
      attRecords: att.records,
      advRecords: adv.records,
      emgAdvances: emg.advances,
      emgRepayments: emg.repayments,
      saved: savedMap.get(rec.employee.id),
    });
  }

  function buildWeekly(rec: EmployeeRecord, w: number): WeeklySlipData {
    return calcWeek(rec, w).slip;
  }

  const rows: PayrollEmployeeRow[] = useMemo(
    () =>
      emps.map((rec, idx) => {
        const e = rec.employee;
        const saved = savedMap.get(e.id);
        const slip = slipFor(rec);
        const activeWeeks = computeActiveWeeks(e.joiningDate, e.leavingDate, month, dim);
        const weekAmounts = splitNetAcrossWeeks(slip.netSalary, activeWeeks);
        const { status, paidWeeks, startedWeeks } = computeRowStatus(saved, activeWeeks);

        return {
          index: idx + 1,
          rec,
          slip,
          saved,
          activeWeeks,
          weekAmounts,
          startedWeeks,
          paidWeeks,
          status,
          paymentDate: saved?.paidOn ?? null,
        };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      emps,
      savedMap,
      incentiveDrafts,
      att.records,
      adv.records,
      emg.advances,
      emg.repayments,
      carryMap,
      month,
      dim,
    ],
  );

  const weekSummaries = useMemo(() => computeWeekSummaries(rows, dim, month), [rows, dim, month]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (!q) return true;
      return matchesName(r.rec.employee.name, search) || r.rec.role.toLowerCase().includes(q);
    });
  }, [rows, search, statusFilter]);

  const detailRow = useMemo(
    () => (detailEmpId ? (rows.find((r) => r.rec.employee.id === detailEmpId) ?? null) : null),
    [detailEmpId, rows],
  );

  const toRecord = (rec: EmployeeRecord, startedWeeks: number[] = [...WEEKS]) => {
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
      startedWeeks,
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

  const saveOne = (row: PayrollEmployeeRow) =>
    run(
      row.rec.employee.id,
      async () => {
        await savePayroll(toRecord(row.rec, [...WEEKS]));
        if (incentiveDrafts[row.rec.employee.id] !== undefined) {
          const next = { ...incentiveDrafts };
          delete next[row.rec.employee.id];
          persistIncentiveDrafts(next);
        }
      },
      `Payroll saved for ${row.rec.employee.name}.`,
    );

  const commitIncentive = async (rec: EmployeeRecord, amount: number) => {
    const empId = rec.employee.id;
    const clean = Math.max(0, round2(amount || 0));
    const saved = savedMap.get(empId);
    const next = { ...incentiveDrafts };
    if (saved) {
      delete next[empId];
      persistIncentiveDrafts(next);
      if (clean === saved.incentive) return;
      await run(
        `inc-${empId}`,
        () => updateIncentive(saved, clean),
        clean > 0
          ? `Incentive (${inr(clean)}) saved for ${rec.employee.name}.`
          : `Incentive cleared for ${rec.employee.name}.`,
      );
      return;
    }

    if (clean > 0) {
      next[empId] = String(clean);
    } else {
      delete next[empId];
    }
    persistIncentiveDrafts(next);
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
        toast.error(`${r.saved.length} saved to Google Drive, ${r.failed.length} failed.`);
      }
    } catch (err) {
      console.error("drive backup error:", err);
      toast.error("Could not save to Google Drive. Please try again.");
    } finally {
      setBusy("");
    }
  }

  const saveAll = async () => {
    setBusy("all");

    let driveReady = true;
    try {
      await getDriveToken();
    } catch (err) {
      console.error(err);
      driveReady = false;
    }

    const list = backupList();

    try {
      for (const rec of emps) {
        const existing = savedMap.get(rec.employee.id);
        if (!existing) {
          await savePayroll(toRecord(rec, [...WEEKS]));
        } else {
          if (existing.status !== "paid") {
            const live = toRecord(rec, [...WEEKS]);
            const changed =
              existing.baseSalary !== live.baseSalary ||
              existing.incentive !== live.incentive ||
              existing.netSalary !== live.netSalary ||
              existing.eligibleDays !== live.eligibleDays ||
              existing.pf !== live.pf ||
              existing.leaveDeduction !== live.leaveDeduction ||
              existing.previousDeduction !== live.previousDeduction ||
              existing.emergencyDeduction !== live.emergencyDeduction;
            if (changed) {
              await syncUnpaidPayroll(
                live,
                existing.advanceLines.map((l) => l.id),
              );
            }
          }
          if (existing.startedWeeks.length < WEEKS.length) {
            await setWeekStarted(existing.id, [...WEEKS]);
          }
        }
      }
      persistIncentiveDrafts({});
      toast.success("Payroll records saved for all employees.");
    } catch (err) {
      toast.error(payrollError(err));
      setBusy("");
      return;
    }

    if (!driveReady) {
      toast.info("Records saved. Connect Google Drive anytime using Drive Backup.");
      setBusy("");
      return;
    }

    await runBackup(list);
  };

  const startWeek = (w: WeekNumber) =>
    run(
      `week-start-${w}`,
      async () => {
        for (const r of rows) {
          if (r.weekAmounts[w] === null) continue;
          if (!r.saved) {
            await savePayroll(toRecord(r.rec, [w]));
          } else if (!r.saved.startedWeeks.includes(w)) {
            const nextStarted = Array.from(new Set([...r.saved.startedWeeks, w])).sort();
            await setWeekStarted(r.saved.id, nextStarted);
          }
        }
      },
      `Week ${w} payroll started.`,
    );

  const handleConfirmPayment = async ({ paidOn }: { paidOn: string }) => {
    if (!paymentPrompt) return;

    if (paymentPrompt.kind === "employee-edit") {
      const { row } = paymentPrompt;
      if (!row.saved) return;
      await run(
        row.saved.id,
        () => updatePaymentMeta(row.saved!.id, { paidOn }),
        `Payment date updated for ${row.rec.employee.name}.`,
      );
      setPaymentPrompt(null);
      return;
    }

    if (paymentPrompt.kind === "employee-pay") {
      const { row } = paymentPrompt;
      await run(
        row.rec.employee.id,
        async () => {
          const id = `${month}_${row.rec.employee.id}`;
          if (!row.saved) {
            await savePayroll(toRecord(row.rec, [...WEEKS]));
          }
          await markPaid(id, null, paidOn);
        },
        `Marked ${row.rec.employee.name} as paid.`,
      );
      setPaymentPrompt(null);
      return;
    }

    if (paymentPrompt.kind === "week-pay") {
      const targetWeek = paymentPrompt.week;
      await run(
        `week-pay-${targetWeek}`,
        async () => {
          const eligible = rows.filter((r) => r.weekAmounts[targetWeek] !== null);
          for (const r of eligible) {
            const id = `${month}_${r.rec.employee.id}`;
            if (!r.saved) {
              await savePayroll(toRecord(r.rec, [targetWeek]));
            }
            const prevStarted = r.saved?.startedWeeks ?? [targetWeek];
            const nextStarted = Array.from(new Set([...prevStarted, targetWeek])).sort();
            const prevPaid = r.saved?.paidWeeks ?? [];
            const nextPaid = Array.from(new Set([...prevPaid, targetWeek])).sort();
            const allPaid = r.activeWeeks.every((aw) => nextPaid.includes(aw));
            await setWeekPaidState(id, {
              startedWeeks: nextStarted,
              paidWeeks: nextPaid,
              allPaid,
              paidOn,
            });
          }
        },
        `Week ${targetWeek} marked as paid.`,
      );
      setPaymentPrompt(null);
    }
  };

  const undo = (sp: PayrollRecord) => {
    if (
      sp.status === "paid" &&
      !window.confirm("This salary is marked as paid. Remove it anyway?")
    ) {
      return;
    }
    void run(
      sp.id,
      () => undoPayroll(sp),
      "Payroll removed. Advances and repayments are restored.",
    );
  };

  const rollbackPaidAll = async (keepFirstTwoWeeks: boolean) => {
    const targets = paidRows
      .filter((r) => r.saved)
      .map((r) => ({
        id: r.saved!.id,
        startedWeeks: [...r.activeWeeks],
        paidWeeks: keepFirstTwoWeeks ? r.activeWeeks.filter((w) => w <= 2) : [],
      }));
    if (targets.length === 0) return;
    await run(
      "rollback-all",
      () => rollbackPayrollBatch(targets),
      keepFirstTwoWeeks
        ? `Rolled back ${targets.length} payroll record${targets.length === 1 ? "" : "s"} to Partial (Week 1 & 2 Paid).`
        : `Rolled back ${targets.length} payroll record${targets.length === 1 ? "" : "s"} to Pending.`,
    );
    setRollbackOpen(false);
  };

  const rollbackSingleWeek = async (w: WeekNumber) => {
    const targets = rows
      .filter((r) => r.saved && (r.status === "paid" || r.paidWeeks.includes(w)))
      .map((r) => ({
        id: r.saved!.id,
        startedWeeks: [...r.activeWeeks],
        paidWeeks: r.paidWeeks.filter((pw) => pw !== w),
      }));
    if (targets.length === 0) return;
    await run(
      `week-rollback-${w}`,
      () => rollbackPayrollBatch(targets),
      `Week ${w} rolled back to Pending.`,
    );
  };

  const rollbackEmployeeStatus = async (r: PayrollEmployeeRow, nextPaidWeeks: WeekNumber[]) => {
    if (!r.saved) return;
    await run(
      `rollback-${r.rec.employee.id}`,
      () =>
        rollbackPayrollBatch([
          {
            id: r.saved!.id,
            startedWeeks: [...r.activeWeeks],
            paidWeeks: nextPaidWeeks,
          },
        ]),
      nextPaidWeeks.length > 0
        ? `Rolled back ${r.rec.employee.name} to Partial (Week ${nextPaidWeeks.join(" & ")} Paid).`
        : `Rolled back ${r.rec.employee.name} to Pending.`,
    );
  };

  const printAllPayslips = () => {
    if (!ready || rows.length === 0 || busy !== "") return;
    setPayslipLang("bilingual");
    setAutoPrintSlips(true);
    setSlips(
      rows.map((r) => ({
        ...r.slip,
        weekSplits: [r.weekAmounts[1], r.weekAmounts[2], r.weekAmounts[3], r.weekAmounts[4]],
      })),
    );
  };

  const handleFetchPayroll = async () => {
    setBusy("fetch");
    try {
      let synced = 0;
      for (const rec of emps) {
        const existing = savedMap.get(rec.employee.id);
        if (!existing || existing.status === "paid") continue;
        const live = toRecord(rec, existing.startedWeeks);
        const changed =
          existing.baseSalary !== live.baseSalary ||
          existing.incentive !== live.incentive ||
          existing.netSalary !== live.netSalary ||
          existing.eligibleDays !== live.eligibleDays ||
          existing.pf !== live.pf ||
          existing.leaveDeduction !== live.leaveDeduction ||
          existing.previousDeduction !== live.previousDeduction ||
          existing.emergencyDeduction !== live.emergencyDeduction;
        if (changed) {
          await syncUnpaidPayroll(
            live,
            existing.advanceLines.map((l) => l.id),
          );
          synced++;
        }
      }
      toast.success(
        synced > 0
          ? `Fetched salaries from Employees and updated ${synced} payroll record${synced === 1 ? "" : "s"} for ${fmtMonth(month)}.`
          : `Synced ${rows.length} employee salaries from Employee Details for ${fmtMonth(month)}.`,
      );
    } catch (err) {
      toast.error(payrollError(err));
    } finally {
      setBusy("");
    }
  };

  const syncWeeklyWaHandoff = () => {
    if (!ready || emps.length === 0) return;
    const weeksPayload: Record<number, WeeklyWaHandoffItem[]> = {};
    for (const w of WEEKS) {
      weeksPayload[w] = emps
        .map((rec) => ({
          employeeId: rec.employee.id,
          calc: calcWeek(rec, w),
        }))
        .filter(({ calc }) => calc.days > 0)
        .map(({ employeeId, calc }) => ({
          employeeId,
          slip: calc.slip,
        }));
    }
    saveWeeklyWaHandoff(month, weeksPayload);
  };

  useEffect(() => {
    if (!ready || emps.length === 0) return;
    syncWeeklyWaHandoff();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, emps, month, att.records, adv.records, emg.advances, emg.repayments, savedMap]);

  const printWeekSlips = (w: WeekNumber) => {
    setWeek(w);
    setAutoPrintSlips(true);
    setWeeklySlips(
      emps.filter((rec) => calcWeek(rec, w).days > 0).map((rec) => buildWeekly(rec, w)),
    );
  };

  const weeklyWaHref = (w: number, empId?: string) =>
    `/weekly-whatsapp?month=${encodeURIComponent(month)}&week=${w}&lang=${lang}${
      empId ? `&emp=${encodeURIComponent(empId)}` : ""
    }`;

  const paidRows = useMemo(
    () => rows.filter((r) => r.saved && (r.status === "paid" || r.saved.status === "paid")),
    [rows],
  );
  const total = rows.reduce((t, r) => t + r.slip.netSalary, 0);
  const wr = weekRange(week, dim, month);
  const wrDays = Math.max(1, wr.to - wr.from + 1);
  const pad2 = (n: number) => String(n).padStart(2, "0");

  const waRows = useMemo(
    () => (waTargetId ? rows.filter((r) => r.rec.employee.id === waTargetId) : filteredRows),
    [waTargetId, rows, filteredRows],
  );

  const weeklyTableRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows
      .map((r) => {
        const cumulativeTotal = round2(
          (r.weekAmounts[1] ?? 0) +
            (r.weekAmounts[2] ?? 0) +
            (r.weekAmounts[3] ?? 0) +
            (r.weekAmounts[4] ?? 0),
        );
        return { row: r, cumulativeTotal };
      })
      .filter(({ row: r }) => {
        if (!q) return true;
        return matchesName(r.rec.employee.name, search) || r.rec.role.toLowerCase().includes(q);
      });
  }, [rows, search]);

  const weeklyHasSendable = useMemo(
    () => rows.some((r) => calcWeek(r.rec, week).days > 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, week, month, att.records, adv.records, emg.advances, emg.repayments],
  );

  const weeklyTotals = useMemo(
    () =>
      weeklyTableRows.reduce(
        (acc, { row: r, cumulativeTotal }) => ({
          actualSalary: round2(acc.actualSalary + r.slip.netSalary),
          w1: round2(acc.w1 + (r.weekAmounts[1] ?? 0)),
          w2: round2(acc.w2 + (r.weekAmounts[2] ?? 0)),
          w3: round2(acc.w3 + (r.weekAmounts[3] ?? 0)),
          w4: round2(acc.w4 + (r.weekAmounts[4] ?? 0)),
          cumulative: round2(acc.cumulative + cumulativeTotal),
        }),
        { actualSalary: 0, w1: 0, w2: 0, w3: 0, w4: 0, cumulative: 0 },
      ),
    [weeklyTableRows],
  );

  return (
    <>
      <PageHeader
        title={mode === "monthly" ? "Monthly Payroll" : "Weekly Deductions"}
        subtitle={
          mode === "monthly"
            ? `${fmtMonth(month)} · Total payable ${inr(round2(total))}`
            : "Cumulative weekly deductions & advance slips."
        }
      />

      {/* Top filter & mode bar: Month + Monthly Payroll / Weekly Deductions */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Input
          type="month"
          value={month}
          max={thisMonth()}
          onChange={(e) => {
            if (e.target.value) {
              setMonth(e.target.value);
            }
          }}
          className="h-10 w-auto bg-card"
          aria-label="Payroll month"
        />

        <div
          className="flex h-10 overflow-hidden rounded-lg border border-border bg-card"
          role="group"
          aria-label="Payroll view"
        >
          {(["monthly", "weekly"] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setMode(k)}
              className={cn(
                "px-3.5 text-xs font-semibold transition-colors cursor-pointer",
                mode === k
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-muted/60",
              )}
            >
              {k === "monthly" ? "Monthly Payroll" : "Weekly Deductions"}
            </button>
          ))}
        </div>
      </div>

      {/* Small bar: Print / Preview / Rollback (or Week Dropdown + WhatsApp) + English | தமிழ் at end */}
      <div className="mb-5 flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card/70 px-3 py-2">
        {mode === "monthly" && emps.length > 0 && (
          <>
            <Button
              type="button"
              size="sm"
              className="h-9 bg-primary text-xs font-medium text-primary-foreground hover:bg-primary/90"
              disabled={!ready || busy !== ""}
              onClick={printAllPayslips}
            >
              <Printer className="size-4" />
              Print All Payslips
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-9 text-xs font-medium"
              disabled={!ready || busy !== ""}
              onClick={() => {
                setPayslipLang("bilingual");
                setAutoPrintSlips(false);
                setSlips(
                  rows.map((r) => ({
                    ...r.slip,
                    weekSplits: [
                      r.weekAmounts[1],
                      r.weekAmounts[2],
                      r.weekAmounts[3],
                      r.weekAmounts[4],
                    ],
                  })),
                );
              }}
            >
              <Printer className="size-4" />
              Preview Payslips
            </Button>
            {paidRows.length > 0 && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-9 border-amber-300 text-xs font-medium text-amber-800 hover:bg-amber-50"
                disabled={!ready || busy !== ""}
                onClick={() => setRollbackOpen(true)}
              >
                <RotateCcw className="size-4" />
                Rollback Paid ({paidRows.length})
              </Button>
            )}
          </>
        )}

        {mode === "weekly" && (
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={week}
              onChange={(e) => setWeek(Number(e.target.value))}
              aria-label="Select week"
              className="h-9 rounded-lg border border-input bg-card px-3 text-xs font-semibold text-foreground"
            >
              {WEEKS.map((w) => {
                const r = weekRange(w, dim, month);
                const d = Math.max(1, r.to - r.from + 1);
                const fStr = fmtDate(`${month}-${pad2(r.from)}`).replace(/\s+\d{4}$/, "");
                const tStr = fmtDate(`${month}-${pad2(r.to)}`).replace(/\s+\d{4}$/, "");
                return (
                  <option key={w} value={w}>
                    Week {w} · {fStr} – {tStr} ({d} {d === 1 ? "day" : "days"})
                  </option>
                );
              })}
            </select>

            {ready && weeklyHasSendable ? (
              <Button
                asChild
                size="sm"
                className="h-9 bg-emerald-700 text-xs font-medium text-white hover:bg-emerald-800"
              >
                <a
                  href={weeklyWaHref(week)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => syncWeeklyWaHandoff()}
                >
                  <MessageCircle className="size-4" />
                  WhatsApp
                </a>
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                disabled
                className="h-9 bg-emerald-700 text-xs font-medium text-white"
              >
                <MessageCircle className="size-4" />
                WhatsApp
              </Button>
            )}
          </div>
        )}

        <div
          className="ml-auto flex h-9 overflow-hidden rounded-lg border border-border bg-card"
          role="group"
          aria-label="Payslip language"
        >
          {(["en", "ta"] as const).map((l) => (
            <button
              key={l}
              type="button"
              onClick={() => setLang(l)}
              className={cn(
                "px-3.5 text-xs font-semibold transition-colors cursor-pointer",
                lang === l
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-muted/60",
              )}
            >
              {l === "en" ? "English" : "தமிழ்"}
            </button>
          ))}
        </div>
      </div>

      {/* ================================================================ */}
      {/* MONTHLY PAYROLL VIEW (Monthly Details Table Only)                */}
      {/* ================================================================ */}
      {mode === "monthly" && (
        <>
          {/* Employee Payroll Details Table Card */}
          <section className="rounded-xl border border-border bg-card shadow-card">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4">
              <div className="flex flex-wrap items-center gap-2.5">
                <Users className="size-5 text-primary" />
                <h2 className="text-lg font-bold text-primary">Employee Payroll Details</h2>
              </div>

              <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
                <Button
                  type="button"
                  variant="outline"
                  className="h-9 text-xs font-medium"
                  disabled={!ready || busy !== "" || emps.length === 0}
                  onClick={() => void handleFetchPayroll()}
                >
                  <RefreshCw className={cn("size-3.5", busy === "fetch" && "animate-spin")} />
                  {busy === "fetch" ? "Fetching…" : "Fetch Payroll"}
                </Button>

                <Button
                  type="button"
                  className="h-9 bg-primary text-xs font-medium text-primary-foreground hover:bg-primary/90"
                  disabled={!ready || busy !== "" || emps.length === 0}
                  onClick={() => void saveAll()}
                >
                  <Save className="size-3.5" />
                  {busy === "all" ? "Saving…" : "Save & Backup"}
                </Button>

                <div className="relative flex-1 sm:w-56 sm:flex-none">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search employee…"
                    className="h-9 bg-background pl-9 text-sm"
                    aria-label="Search employee"
                  />
                </div>

                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as "all" | RowStatus)}
                  aria-label="Filter by status"
                  className="h-9 rounded-lg border border-input bg-background px-3 text-sm font-medium text-foreground"
                >
                  <option value="all">All Status</option>
                  <option value="paid">Paid</option>
                  <option value="pending">Pending</option>
                  <option value="partial">Partial</option>
                  <option value="not_started">Not Started</option>
                </select>
              </div>
            </div>

            {!ready ? (
              <div className="space-y-2 p-4">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="h-11 animate-pulse rounded-lg bg-muted/60" />
                ))}
              </div>
            ) : emps.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={Receipt}
                  title="No salaried employees"
                  text="Active employees with salary details appear here."
                />
              </div>
            ) : filteredRows.length === 0 ? (
              <div className="p-8 text-center">
                <p className="font-semibold text-foreground">No matching payroll rows</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Try clearing your search text or status filter.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mt-3"
                  onClick={() => {
                    setSearch("");
                    setStatusFilter("all");
                  }}
                >
                  Reset Filters
                </Button>
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow className="border-b-0 bg-primary hover:bg-primary">
                    <TableHead className="w-12 text-center text-xs font-semibold text-primary-foreground">
                      #
                    </TableHead>
                    <TableHead className="min-w-[160px] text-xs font-semibold text-primary-foreground">
                      Employee
                    </TableHead>
                    <TableHead className="text-right text-xs font-semibold text-primary-foreground whitespace-nowrap">
                      Salary
                    </TableHead>
                    <TableHead className="text-right text-xs font-semibold text-primary-foreground whitespace-nowrap">
                      Incentives
                    </TableHead>
                    <TableHead className="text-right text-xs font-semibold text-primary-foreground whitespace-nowrap">
                      Total
                    </TableHead>
                    <TableHead className="text-xs font-semibold text-primary-foreground">
                      Status
                    </TableHead>
                    <TableHead className="text-xs font-semibold text-primary-foreground whitespace-nowrap">
                      Payment Date
                    </TableHead>
                    <TableHead className="text-right text-xs font-semibold text-primary-foreground">
                      Actions
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredRows.map((r) => {
                    const e = r.rec.employee;
                    const sp = r.saved;
                    const isBusy = busy !== "";
                    const totalDed = round2(
                      r.slip.pf +
                        r.slip.leaveDeduction +
                        r.slip.previousDeduction +
                        r.slip.emergencyDeduction +
                        r.slip.carryIn,
                    );
                    const incentiveAmt = r.slip.incentive ?? 0;
                    const draftIncVal =
                      incentiveDrafts[e.id] !== undefined
                        ? incentiveDrafts[e.id]
                        : incentiveAmt > 0
                          ? String(incentiveAmt)
                          : "";
                    const proRated = r.slip.eligibleDays !== r.slip.monthDays;

                    return (
                      <TableRow key={e.id} className="h-12">
                        <TableCell className="text-center text-xs font-medium text-muted-foreground tabular-nums">
                          {r.index}
                        </TableCell>
                        <TableCell>
                          <div className="font-semibold text-foreground">{e.name}</div>
                          {r.rec.role && (
                            <div className="text-[11px] text-muted-foreground">{r.rec.role}</div>
                          )}
                        </TableCell>
                        <TableCell className="text-right text-sm font-medium tabular-nums text-foreground whitespace-nowrap">
                          {inr(r.slip.baseSalary)}
                        </TableCell>
                        <TableCell className="text-right whitespace-nowrap">
                          <div className="relative ml-auto w-24">
                            <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                              ₹
                            </span>
                            <Input
                              type="number"
                              min={0}
                              step="any"
                              value={draftIncVal}
                              disabled={isBusy}
                              placeholder="0"
                              aria-label={`Incentive for ${e.name}`}
                              onChange={(ev) =>
                                setIncentiveDrafts((prev) => ({
                                  ...prev,
                                  [e.id]: ev.target.value,
                                }))
                              }
                              onBlur={(ev) =>
                                void commitIncentive(r.rec, Number(ev.target.value) || 0)
                              }
                              onKeyDown={(ev) => {
                                if (ev.key === "Enter") {
                                  ev.currentTarget.blur();
                                }
                              }}
                              className={cn(
                                "h-8 bg-background pl-5 pr-2 text-right text-xs font-medium tabular-nums",
                                incentiveAmt > 0 && "border-emerald-300 text-emerald-700",
                              )}
                            />
                          </div>
                        </TableCell>
                        <TableCell className="text-right tabular-nums whitespace-nowrap">
                          <div className="text-sm font-bold text-foreground">
                            {inr(r.slip.netSalary)}
                          </div>
                          {(totalDed > 0 || proRated || incentiveAmt > 0) && (
                            <div className="text-[10px] font-medium text-muted-foreground">
                              {proRated ? `${r.slip.eligibleDays}/${r.slip.monthDays}d` : ""}
                              {proRated && (incentiveAmt > 0 || totalDed > 0) ? " · " : ""}
                              {incentiveAmt > 0 ? (
                                <span className="text-emerald-700">+{inr(incentiveAmt)}</span>
                              ) : (
                                ""
                              )}
                              {incentiveAmt > 0 && totalDed > 0 ? " · " : ""}
                              {totalDed > 0 ? `−${inr(totalDed)}` : ""}
                            </div>
                          )}
                        </TableCell>
                        <TableCell>
                          <RowStatusBadge status={r.status} />
                        </TableCell>
                        <TableCell className="text-xs tabular-nums text-muted-foreground whitespace-nowrap">
                          {formatPaymentDate(r.paymentDate)}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="inline-flex items-center justify-end gap-1">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-8 px-2.5 text-xs font-medium"
                              onClick={() => setDetailEmpId(e.id)}
                            >
                              <Eye className="size-3.5" />
                              View
                            </Button>

                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="ghost"
                                  className="size-8"
                                  aria-label={`More actions for ${e.name}`}
                                >
                                  <MoreVertical className="size-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="w-48">
                                <DropdownMenuItem onClick={() => setDetailEmpId(e.id)}>
                                  <Eye />
                                  View Breakdown
                                </DropdownMenuItem>
                                <DropdownMenuItem onClick={() => setSlips([r.slip])}>
                                  <Printer />
                                  Open Payslip
                                </DropdownMenuItem>
                                {!sp && (
                                  <DropdownMenuItem
                                    disabled={isBusy}
                                    onClick={() => void saveOne(r)}
                                  >
                                    <Save />
                                    Save Record
                                  </DropdownMenuItem>
                                )}
                                {r.status !== "paid" && (
                                  <DropdownMenuItem
                                    disabled={isBusy}
                                    onClick={() =>
                                      setPaymentPrompt({ kind: "employee-pay", row: r })
                                    }
                                  >
                                    <CheckCircle2 className="text-emerald-600" />
                                    Mark as Paid
                                  </DropdownMenuItem>
                                )}
                                {sp && r.status === "paid" && (
                                  <DropdownMenuItem
                                    disabled={isBusy}
                                    onClick={() =>
                                      setPaymentPrompt({ kind: "employee-edit", row: r })
                                    }
                                  >
                                    Edit Payment Date
                                  </DropdownMenuItem>
                                )}
                                {sp && r.status === "paid" && r.activeWeeks.some((w) => w <= 2) && (
                                  <DropdownMenuItem
                                    disabled={isBusy}
                                    onClick={() =>
                                      void rollbackEmployeeStatus(
                                        r,
                                        r.activeWeeks.filter((w) => w <= 2),
                                      )
                                    }
                                  >
                                    <RotateCcw className="text-amber-600" />
                                    Rollback to Partial (W1–W2)
                                  </DropdownMenuItem>
                                )}
                                {sp && (r.status === "paid" || r.status === "partial") && (
                                  <DropdownMenuItem
                                    disabled={isBusy}
                                    onClick={() => void rollbackEmployeeStatus(r, [])}
                                  >
                                    <RotateCcw />
                                    Rollback to Pending
                                  </DropdownMenuItem>
                                )}
                                <DropdownMenuItem
                                  onClick={() => {
                                    setWaTargetId(e.id);
                                    setWaOpen(true);
                                  }}
                                >
                                  Send WhatsApp
                                </DropdownMenuItem>
                                {sp && (
                                  <>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem
                                      disabled={isBusy}
                                      className="text-destructive focus:text-destructive"
                                      onClick={() => undo(sp)}
                                    >
                                      <RotateCcw />
                                      Undo Payroll
                                    </DropdownMenuItem>
                                  </>
                                )}
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </section>
        </>
      )}

      {/* ================================================================ */}
      {/* WEEKLY DEDUCTIONS VIEW (4 Saturday Weekly Cards + Monthly-style Table) */}
      {/* ================================================================ */}
      {mode === "weekly" && ready && emps.length > 0 && (
        <>
          <PayrollWeekCards
            summaries={weekSummaries}
            month={month}
            monthLabel={fmtMonth(month)}
            busy={busy}
            ready={ready}
            hasEmployees={emps.length > 0}
            selectedWeek={week as WeekNumber}
            onStartWeek={startWeek}
            onMarkWeekPaid={(w) => setPaymentPrompt({ kind: "week-pay", week: w })}
            onRollbackWeek={(w) => void rollbackSingleWeek(w)}
            onSelectWeek={(w) => setWeek(w)}
            onPrintWeek={printWeekSlips}
            onWhatsAppWeek={() => syncWeeklyWaHandoff()}
            whatsAppHrefFor={(w) => weeklyWaHref(w)}
          />

          <section className="rounded-xl border border-border bg-card shadow-card">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <Users className="size-5 text-primary" />
                  <h2 className="text-lg font-bold text-primary">
                    Weekly Deductions · Week {week}
                  </h2>
                  <span className="inline-flex items-center rounded-md border border-amber-300 bg-amber-100/90 px-2.5 py-0.5 text-xs font-bold text-amber-950 tabular-nums">
                    {fmtDate(`${month}-${pad2(wr.from)}`)} – {fmtDate(`${month}-${pad2(wr.to)}`)} (
                    {wrDays} {wrDays === 1 ? "day" : "days"})
                  </span>
                </div>
                <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                  Deductions counted {fmtDate(`${month}-01`)} – {fmtDate(`${month}-${pad2(wr.to)}`)}{" "}
                  · 4-Week Cumulative {inr(weeklyTotals.cumulative)} = Actual Salary{" "}
                  {inr(weeklyTotals.actualSalary)}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
                <div className="relative flex-1 sm:w-56 sm:flex-none">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search employee…"
                    className="h-9 bg-background pl-9 text-sm"
                    aria-label="Search employee"
                  />
                </div>
              </div>
            </div>

            {weeklyTableRows.length === 0 ? (
              <div className="p-8 text-center">
                <p className="font-semibold text-foreground">No matching employees</p>
                <p className="mt-1 text-sm text-muted-foreground">Try clearing your search text.</p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mt-3"
                  onClick={() => setSearch("")}
                >
                  Clear Search
                </Button>
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow className="border-b-0 bg-primary hover:bg-primary">
                    <TableHead className="w-12 text-center text-xs font-semibold text-primary-foreground">
                      #
                    </TableHead>
                    <TableHead className="min-w-[160px] text-xs font-semibold text-primary-foreground">
                      Employee
                    </TableHead>
                    <TableHead className="text-right text-xs font-semibold text-primary-foreground whitespace-nowrap">
                      Actual Salary
                    </TableHead>
                    {WEEKS.map((w) => {
                      const r = weekRange(w, dim, month);
                      const d = Math.max(1, r.to - r.from + 1);
                      const fStr = fmtDate(`${month}-${pad2(r.from)}`).replace(/\s+\d{4}$/, "");
                      const tStr = fmtDate(`${month}-${pad2(r.to)}`).replace(/\s+\d{4}$/, "");
                      return (
                        <TableHead
                          key={w}
                          className={cn(
                            "py-2 text-right text-xs font-semibold text-primary-foreground whitespace-nowrap",
                            week === w && "bg-white/15",
                          )}
                        >
                          <div>Week {w}</div>
                          <div className="mt-0.5 text-[10px] font-bold text-amber-200 tabular-nums">
                            {fStr} – {tStr} ({d} {d === 1 ? "day" : "days"})
                          </div>
                        </TableHead>
                      );
                    })}
                    <TableHead className="text-right text-xs font-semibold text-primary-foreground whitespace-nowrap">
                      4-Week Total
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {weeklyTableRows.map(({ row: r, cumulativeTotal }) => {
                    const e = r.rec.employee;

                    return (
                      <TableRow key={e.id} className="h-12">
                        <TableCell className="text-center text-xs font-medium text-muted-foreground tabular-nums">
                          {r.index}
                        </TableCell>
                        <TableCell>
                          <div className="font-semibold text-foreground">{e.name}</div>
                          {r.rec.role && (
                            <div className="text-[11px] text-muted-foreground">{r.rec.role}</div>
                          )}
                        </TableCell>
                        <TableCell className="text-right text-sm font-semibold tabular-nums text-foreground whitespace-nowrap">
                          {inr(r.slip.netSalary)}
                        </TableCell>
                        {WEEKS.map((w) => {
                          const amt = r.weekAmounts[w];
                          const isWPaid = r.status === "paid" || r.paidWeeks.includes(w);
                          return (
                            <TableCell
                              key={w}
                              className={cn(
                                "text-right text-sm tabular-nums whitespace-nowrap",
                                week === w && "bg-primary/5 font-semibold",
                                amt === null ? "text-muted-foreground" : "text-foreground",
                              )}
                            >
                              {amt === null ? (
                                "—"
                              ) : (
                                <span className="inline-flex items-center justify-end gap-1">
                                  {isWPaid && (
                                    <span
                                      className="size-1.5 rounded-full bg-emerald-600"
                                      title={`Week ${w} paid`}
                                    />
                                  )}
                                  {inr(amt)}
                                </span>
                              )}
                            </TableCell>
                          );
                        })}
                        <TableCell className="text-right text-sm font-bold tabular-nums text-foreground whitespace-nowrap">
                          {inr(cumulativeTotal)}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                  <TableRow className="bg-muted/40 font-semibold hover:bg-muted/40">
                    <TableCell />
                    <TableCell className="text-xs uppercase tracking-wide text-muted-foreground">
                      Total ({weeklyTableRows.length})
                    </TableCell>
                    <TableCell className="text-right text-sm font-bold tabular-nums whitespace-nowrap">
                      {inr(weeklyTotals.actualSalary)}
                    </TableCell>
                    <TableCell className="text-right text-sm tabular-nums whitespace-nowrap">
                      {inr(weeklyTotals.w1)}
                    </TableCell>
                    <TableCell className="text-right text-sm tabular-nums whitespace-nowrap">
                      {inr(weeklyTotals.w2)}
                    </TableCell>
                    <TableCell className="text-right text-sm tabular-nums whitespace-nowrap">
                      {inr(weeklyTotals.w3)}
                    </TableCell>
                    <TableCell className="text-right text-sm tabular-nums whitespace-nowrap">
                      {inr(weeklyTotals.w4)}
                    </TableCell>
                    <TableCell className="text-right text-sm font-bold text-primary tabular-nums whitespace-nowrap">
                      {inr(weeklyTotals.cumulative)}
                    </TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            )}
          </section>
        </>
      )}

      {mode === "weekly" && ready && emps.length === 0 && (
        <EmptyState
          icon={Receipt}
          title="No salaried employees"
          text="Active employees with salary details appear here."
        />
      )}

      {mode === "weekly" && !ready && <p className="text-muted-foreground">Loading…</p>}

      {/* Dialogs & Printable Payslip Modal */}
      <EmployeePayrollDialog
        row={detailRow}
        month={month}
        busy={busy !== ""}
        onClose={() => setDetailEmpId(null)}
        onSave={(r) => void saveOne(r)}
        onSaveIncentive={(r, amt) => void commitIncentive(r.rec, amt)}
        onMarkPaidClick={(r) => setPaymentPrompt({ kind: "employee-pay", row: r })}
        onEditDateClick={(r) => setPaymentPrompt({ kind: "employee-edit", row: r })}
        onPrintPayslip={(r) => {
          setPayslipLang("bilingual");
          setAutoPrintSlips(false);
          setSlips([
            {
              ...r.slip,
              weekSplits: [r.weekAmounts[1], r.weekAmounts[2], r.weekAmounts[3], r.weekAmounts[4]],
            },
          ]);
        }}
        onUndo={(r) => {
          if (r.saved) undo(r.saved);
        }}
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
        busy={busy === "rollback-all"}
        onClose={() => setRollbackOpen(false)}
        onRollbackToFirstTwoWeeks={() => void rollbackPaidAll(true)}
        onRollbackToPending={() => void rollbackPaidAll(false)}
      />

      <WhatsAppQueueDialog
        open={waOpen}
        rows={waRows}
        month={month}
        template={defaultTemplate(month)}
        includeDetails={true}
        onClose={() => {
          setWaOpen(false);
          setWaTargetId(null);
        }}
      />

      {(slips || weeklySlips) && (
        <Payslip
          slips={slips ?? []}
          weekly={weeklySlips ?? []}
          lang={payslipLang ?? lang}
          autoPrint={autoPrintSlips}
          onClose={() => {
            setSlips(null);
            setWeeklySlips(null);
            setPayslipLang(undefined);
            setAutoPrintSlips(false);
          }}
        />
      )}
    </>
  );
}
