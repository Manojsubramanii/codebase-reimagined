import { createFileRoute } from "@tanstack/react-router";
import {
  CheckCircle2,
  Clock,
  CloudUpload,
  Eye,
  MoreVertical,
  Play,
  Printer,
  Receipt,
  RotateCcw,
  Save,
  Search,
  Users,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { EmptyState, PageHeader } from "@/components/AppShell";
import { Payslip, type PayslipLang, type SlipData, type WeeklySlipData } from "@/components/Payslip";
import { PayrollBottomRow } from "@/components/payroll/PayrollBottomRow";
import {
  EmployeePayrollDialog,
  PaymentRefDialog,
  WhatsAppQueueDialog,
  type PaymentPromptState,
} from "@/components/payroll/PayrollDialogs";
import { PayrollWeekCards } from "@/components/payroll/PayrollWeekCards";
import {
  WEEKS,
  computeActiveWeeks,
  computeRowStatus,
  computeWeekSummaries,
  defaultRefNo,
  formatPaymentDate,
  splitNetAcrossWeeks,
  weekRange,
  type PayrollEmployeeRow,
  type RowStatus,
  type WeekNumber,
} from "@/components/payroll/payrollTypes";
import { Panel, Pill, Row, downloadFile, pageHead } from "@/components/ui-bits";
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
  todayISO,
} from "@/lib/calc";
import type { Lang } from "@/lib/payslipLabels";
import { matchesName } from "@/lib/tamilSearch";
import { SALARY_TYPES } from "@/lib/types";
import { cn } from "@/lib/utils";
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
  savePayroll,
  setWeekPaidState,
  setWeekStarted,
  syncUnpaidPayroll,
  undoPayroll,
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

function Detail({ children }: { children: React.ReactNode }) {
  return <div className="pl-3 text-xs text-muted-foreground">{children}</div>;
}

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
  const { all: items, loading: empLoading, error: empError } = useEmployees();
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

  // Search, filters, dialogs & WhatsApp template state
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | RowStatus>("all");
  const [selectedWeek, setSelectedWeek] = useState<WeekNumber | null>(null);
  const [detailEmpId, setDetailEmpId] = useState<string | null>(null);
  const [paymentPrompt, setPaymentPrompt] = useState<PaymentPromptState>(null);
  const [waOpen, setWaOpen] = useState(false);
  const [waTargetId, setWaTargetId] = useState<string | null>(null);
  const [waMessage, setWaMessage] = useState(() => defaultTemplate(month));
  const [waCustomized, setWaCustomized] = useState(false);
  const [includeDetails, setIncludeDetails] = useState(true);

  useEffect(() => {
    if (!waCustomized) {
      setWaMessage(defaultTemplate(month));
    }
  }, [month, waCustomized]);

  const error = empError || adv.error || emg.error || att.error || pay.error || prevPay.error;
  const ready =
    !empLoading && !adv.loading && !emg.loading && !att.loading && !pay.loading && !prevPay.loading;

  const carryMap = useMemo(
    () => new Map<string, number>(prevPay.records.map((r) => [r.employeeId, r.shortfall] as [string, number])),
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
    () => new Map<string, PayrollRecord>(pay.records.map((r) => [r.employeeId, r] as [string, PayrollRecord])),
    [pay.records],
  );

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
      .map((r) => ({ date: r.date, kind: r.status === "leave" ? ("full" as const) : ("half" as const) }))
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
    const r = computePayroll({
      base: baseSalary,
      pf: s?.pfApplicable ? s.pfAmount ?? 0 : 0,
      joining: e.joiningDate || monthStart,
      leaving: e.leavingDate,
      month,
      fullLeave,
      halfLeave,
      previous,
      emergency,
      carry,
    });

    return {
      ...head,
      baseSalary,
      eligibleDays: r.eligibleDays,
      eligibleBase: r.eligibleBase,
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
    const e = rec.employee;
    const v = slipFor(rec);
    const fromDay = 1;
    const toDay = weekRange(w, dim).to;
    const wStart = `${month}-01`;
    const wEnd = `${month}-${String(toDay).padStart(2, "0")}`;

    const joining = e.joiningDate.slice(0, 10);
    const leaving = e.leavingDate ? e.leavingDate.slice(0, 10) : null;
    const lo = joining > wStart ? joining : wStart;
    const hi = leaving && leaving < wEnd ? leaving : wEnd;
    const days = lo <= hi ? Math.round((Date.parse(hi) - Date.parse(lo)) / 86400000) + 1 : 0;

    const leaveLines = v.leaveLines;
    const fullLeave = v.fullLeave;
    const halfLeave = v.halfLeave;
    const leaveDeduction = v.leaveDeduction;

    const gotLines = adv.records
      .filter((a) => a.employeeId === e.id && a.date >= wStart && a.date <= wEnd)
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((a) => ({ id: a.id, date: a.date, amount: a.amount, note: a.note }));
    const gotTotal = round2(gotLines.reduce((t, l) => t + l.amount, 0));

    const pf = v.pf;
    const emergencyLines = v.emergencyLines;
    const emergencyDeduction = v.emergencyDeduction;

    const total = round2(pf + leaveDeduction + gotTotal + emergencyDeduction);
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
      total,
    };
  }

  function buildWeekly(rec: EmployeeRecord, w: number): WeeklySlipData {
    const e = rec.employee;
    const c = calcWeek(rec, w);
    return {
      month,
      monthDays: dim,
      week: w,
      fromDay: c.fromDay,
      toDay: c.toDay,
      name: e.name,
      role: rec.role,
      phone: e.phone,
      pf: c.pf,
      fullLeave: c.fullLeave,
      halfLeave: c.halfLeave,
      leaveDeduction: c.leaveDeduction,
      leaveLines: c.leaveLines,
      gotLines: c.gotLines,
      gotTotal: c.gotTotal,
      emergencyLines: c.emergencyLines,
      emergencyDeduction: c.emergencyDeduction,
      total: c.total,
    };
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
          refNo: saved?.refNo ?? null,
        };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [emps, savedMap, att.records, adv.records, emg.advances, emg.repayments, carryMap, month, dim],
  );

  const weekSummaries = useMemo(() => computeWeekSummaries(rows, dim), [rows, dim]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (selectedWeek !== null && r.weekAmounts[selectedWeek] === null) return false;
      if (!q) return true;
      return (
        matchesName(r.rec.employee.name, search) ||
        r.rec.role.toLowerCase().includes(q) ||
        (r.refNo ?? "").toLowerCase().includes(q)
      );
    });
  }, [rows, search, statusFilter, selectedWeek]);

  const detailRow = useMemo(
    () => (detailEmpId ? rows.find((r) => r.rec.employee.id === detailEmpId) ?? null : null),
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
      () => savePayroll(toRecord(row.rec, [...WEEKS])),
      `Payroll saved for ${row.rec.employee.name}.`,
    );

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
          `${r.saved.length} saved to Google Drive, ${r.failed.length} failed. Tap "Drive Backup" to try again.`,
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

  const handleConfirmPayment = async ({ paidOn, refNo }: { paidOn: string; refNo: string }) => {
    if (!paymentPrompt) return;

    if (paymentPrompt.kind === "employee-edit") {
      const { row } = paymentPrompt;
      if (!row.saved) return;
      await run(
        row.saved.id,
        () => updatePaymentMeta(row.saved!.id, { paidOn, refNo: refNo || null }),
        `Payment details updated for ${row.rec.employee.name}.`,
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
          await markPaid(id, refNo || defaultRefNo(month, row.index), paidOn);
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
              refNo: refNo || r.refNo || defaultRefNo(month, r.index),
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

  const printAllPayslips = async () => {
    if (!ready || rows.length === 0 || busy !== "") return;
    setBusy("print-all");
    try {
      const today = todayISO();
      const updatedSlips: SlipData[] = [];

      for (const r of rows) {
        const id = `${month}_${r.rec.employee.id}`;
        const refNo = r.refNo || defaultRefNo(month, r.index);
        let paidOn = r.paymentDate;

        if (!r.saved) {
          await savePayroll(toRecord(r.rec, [...WEEKS]));
          await markPaid(id, refNo, today);
          paidOn = today;
        } else if (r.status !== "paid") {
          const live = toRecord(r.rec, [...WEEKS]);
          const changed =
            r.saved.baseSalary !== live.baseSalary ||
            r.saved.netSalary !== live.netSalary ||
            r.saved.eligibleDays !== live.eligibleDays ||
            r.saved.pf !== live.pf ||
            r.saved.leaveDeduction !== live.leaveDeduction ||
            r.saved.previousDeduction !== live.previousDeduction ||
            r.saved.emergencyDeduction !== live.emergencyDeduction;
          if (changed) {
            await syncUnpaidPayroll(
              live,
              r.saved.advanceLines.map((l) => l.id),
            );
          }
          await markPaid(id, refNo, today);
          paidOn = today;
        }

        updatedSlips.push({
          ...r.slip,
          status: "paid",
          paidOn: paidOn || today,
          weekSplits: [r.weekAmounts[1], r.weekAmounts[2], r.weekAmounts[3], r.weekAmounts[4]],
        });
      }

      setPayslipLang("bilingual");
      setAutoPrintSlips(true);
      setSlips(updatedSlips);
      toast.success(`All ${updatedSlips.length} payslips marked as Paid.`);
    } catch (err) {
      toast.error(payrollError(err));
    } finally {
      setBusy("");
    }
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

  const exportExcel = () => {
    const headers = [
      "#",
      "Employee",
      "Role",
      "Employee Salary",
      "Week 1",
      "Week 2",
      "Week 3",
      "Week 4",
      "PF",
      "Leave Deduction",
      "Advances",
      "Emergency Repayment",
      "Total Net",
      "Status",
      "Payment Date",
      "Ref No.",
    ];
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const body = filteredRows.map((r) =>
      [
        r.index,
        esc(r.rec.employee.name),
        esc(r.rec.role),
        r.slip.baseSalary,
        r.weekAmounts[1] ?? "",
        r.weekAmounts[2] ?? "",
        r.weekAmounts[3] ?? "",
        r.weekAmounts[4] ?? "",
        r.slip.pf,
        r.slip.leaveDeduction,
        r.slip.previousDeduction,
        r.slip.emergencyDeduction,
        r.slip.netSalary,
        r.status === "not_started"
          ? "Not Started"
          : r.status === "partial"
            ? "Partial"
            : r.status === "paid"
              ? "Paid"
              : "Pending",
        formatPaymentDate(r.paymentDate),
        esc(r.refNo ?? ""),
      ].join(","),
    );
    // Prefix UTF-8 BOM so Excel opens Tamil/INR symbols cleanly
    downloadFile(
      `maayon-payroll-${month}.csv`,
      `\uFEFF${[headers.join(","), ...body].join("\n")}`,
      "text/csv;charset=utf-8",
    );
    toast.success("Payroll exported to Excel CSV.");
  };

  const downloadWeekCsv = (w: WeekNumber) => {
    const headers = ["#", "Employee", "Role", `Week ${w}`, "Status", "Payment Date", "Ref No."];
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const eligible = rows.filter((r) => r.weekAmounts[w] !== null);
    const body = eligible.map((r, i) => [
      i + 1,
      esc(r.rec.employee.name),
      esc(r.rec.role),
      r.weekAmounts[w] ?? 0,
      r.status === "paid" || r.paidWeeks.includes(w)
        ? "Paid"
        : r.saved
          ? "Pending"
          : "Not Started",
      formatPaymentDate(r.paymentDate),
      esc(r.refNo ?? ""),
    ]);
    downloadFile(
      `maayon-payroll-${month}-week-${w}.csv`,
      `\uFEFF${[headers.join(","), ...body].join("\n")}`,
      "text/csv;charset=utf-8",
    );
    toast.success(`Week ${w} payroll sheet downloaded.`);
  };

  const total = rows.reduce((t, r) => t + r.slip.netSalary, 0);
  const weekTotal = round2(emps.reduce((t, rec) => t + calcWeek(rec, week).total, 0));
  const wr = weekRange(week, dim);
  const pad2 = (n: number) => String(n).padStart(2, "0");
  const anyUnsaved = emps.some((rec) => !savedMap.has(rec.employee.id));
  const anySaved = emps.some((rec) => savedMap.has(rec.employee.id));

  const waRows = useMemo(
    () =>
      waTargetId
        ? rows.filter((r) => r.rec.employee.id === waTargetId)
        : filteredRows,
    [waTargetId, rows, filteredRows],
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
        action={
          mode === "monthly" && emps.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                className="h-10 bg-primary text-primary-foreground hover:bg-primary/90"
                disabled={!ready || busy !== ""}
                onClick={() => void printAllPayslips()}
              >
                <Printer className="size-4" />
                {busy === "print-all" ? "Preparing…" : "Print All Payslips"}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="h-10"
                disabled={!ready || busy !== ""}
                onClick={() => {
                  setPayslipLang("bilingual");
                  setAutoPrintSlips(false);
                  setSlips(
                    rows.map((r) => ({
                      ...r.slip,
                      weekSplits: [r.weekAmounts[1], r.weekAmounts[2], r.weekAmounts[3], r.weekAmounts[4]],
                    })),
                  );
                }}
              >
                <Printer className="size-4" />
                Preview Payslips
              </Button>
              {anySaved && (
                <Button
                  type="button"
                  variant="outline"
                  className="h-10"
                  disabled={!ready || busy !== ""}
                  onClick={backupNow}
                >
                  <CloudUpload className="size-4" />
                  {busy === "drive" ? "Backing up…" : "Drive Backup"}
                </Button>
              )}
            </div>
          ) : undefined
        }
      />

      {error && (
        <div className="mb-4 rounded-lg bg-danger-soft p-3 text-sm text-destructive">
          {error}
        </div>
      )}

      {/* Top filter & mode bar */}
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <Input
          type="month"
          value={month}
          max={thisMonth()}
          onChange={(e) => {
            if (e.target.value) {
              setMonth(e.target.value);
              setSelectedWeek(null);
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

        {mode === "weekly" && (
          <div
            className="flex h-10 overflow-hidden rounded-lg border border-border bg-card"
            role="group"
            aria-label="Week"
          >
            {WEEKS.map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setWeek(w)}
                className={cn(
                  "px-3 text-xs font-semibold transition-colors cursor-pointer",
                  week === w
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-muted/60",
                )}
              >
                Week {w}
              </button>
            ))}
          </div>
        )}

        {mode === "weekly" && (
          <Button
            variant="outline"
            className="h-10"
            disabled={!ready || emps.length === 0}
            onClick={() =>
              setWeeklySlips(
                emps
                  .filter((rec) => calcWeek(rec, week).days > 0)
                  .map((rec) => buildWeekly(rec, week)),
              )
            }
          >
            <Printer className="size-4" />
            Print Week {week}
          </Button>
        )}

        <div
          className="ml-auto flex h-10 overflow-hidden rounded-lg border border-border bg-card"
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
      {/* MONTHLY PAYROLL VIEW (4-Week Cards + Details Table + Bottom Row) */}
      {/* ================================================================ */}
      {mode === "monthly" && (
        <>
          <PayrollWeekCards
            summaries={weekSummaries}
            monthLabel={fmtMonth(month)}
            busy={busy}
            ready={ready}
            hasEmployees={emps.length > 0}
            selectedWeek={selectedWeek}
            onStartWeek={startWeek}
            onMarkWeekPaid={(w) => setPaymentPrompt({ kind: "week-pay", week: w })}
            onViewWeek={(w) => setSelectedWeek((prev) => (prev === w ? null : w))}
            onDownloadWeek={downloadWeekCsv}
          />

          {/* Employee Payroll Details Table Card */}
          <section className="rounded-xl border border-border bg-card shadow-card">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4">
              <div className="flex flex-wrap items-center gap-2.5">
                <Users className="size-5 text-primary" />
                <h2 className="text-lg font-bold text-primary">Employee Payroll Details</h2>
                {selectedWeek !== null && (
                  <button
                    type="button"
                    onClick={() => setSelectedWeek(null)}
                    className="rounded-md bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary hover:bg-primary/15 cursor-pointer"
                  >
                    Week {selectedWeek} Focus ×
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <div className="relative flex-1 sm:w-56">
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
                    setSelectedWeek(null);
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
                    {WEEKS.map((w) => (
                      <TableHead
                        key={w}
                        className={cn(
                          "text-right text-xs font-semibold text-primary-foreground whitespace-nowrap",
                          selectedWeek === w && "bg-white/10",
                        )}
                      >
                        Week {w}
                      </TableHead>
                    ))}
                    <TableHead className="text-right text-xs font-semibold text-primary-foreground whitespace-nowrap">
                      Total
                    </TableHead>
                    <TableHead className="text-xs font-semibold text-primary-foreground">
                      Status
                    </TableHead>
                    <TableHead className="text-xs font-semibold text-primary-foreground whitespace-nowrap">
                      Payment Date
                    </TableHead>
                    <TableHead className="text-xs font-semibold text-primary-foreground whitespace-nowrap">
                      Ref No.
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
                        {WEEKS.map((w) => {
                          const amt = r.weekAmounts[w];
                          const weekIsPaid = r.status === "paid" || r.paidWeeks.includes(w);
                          return (
                            <TableCell
                              key={w}
                              className={cn(
                                "text-right text-sm tabular-nums whitespace-nowrap",
                                selectedWeek === w && "bg-primary/5 font-semibold",
                                amt === null ? "text-muted-foreground" : "text-foreground",
                              )}
                            >
                              {amt === null ? (
                                "—"
                              ) : (
                                <span className="inline-flex items-center justify-end gap-1">
                                  {r.status === "partial" && weekIsPaid && (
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
                        <TableCell className="text-right tabular-nums whitespace-nowrap">
                          <div className="text-sm font-bold text-foreground">
                            {inr(r.slip.netSalary)}
                          </div>
                          {(totalDed > 0 || proRated) && (
                            <div className="text-[10px] font-medium text-muted-foreground">
                              {proRated ? `${r.slip.eligibleDays}/${r.slip.monthDays}d` : ""}
                              {proRated && totalDed > 0 ? " · " : ""}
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
                        <TableCell className="font-mono text-xs text-muted-foreground whitespace-nowrap">
                          {r.refNo || "—"}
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
                                    Edit Ref No. & Date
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

          <PayrollBottomRow
            summaries={weekSummaries}
            busy={busy}
            ready={ready}
            hasEmployees={emps.length > 0}
            anyUnsaved={anyUnsaved}
            message={waMessage}
            onMessageChange={(val) => {
              setWaMessage(val);
              setWaCustomized(true);
            }}
            includeDetails={includeDetails}
            onIncludeDetailsChange={setIncludeDetails}
            onFetchPayroll={handleFetchPayroll}
            onSaveRecords={saveAll}
            onOpenWhatsApp={() => {
              setWaTargetId(null);
              setWaOpen(true);
            }}
            onExportExcel={exportExcel}
          />
        </>
      )}

      {/* ================================================================ */}
      {/* WEEKLY DEDUCTIONS VIEW (preserved cumulative deduction slips)    */}
      {/* ================================================================ */}
      {mode === "weekly" && ready && emps.length > 0 && (
        <>
          <Panel className="mb-4">
            <Row
              label={`Total · Week ${week} · ${fmtMonth(month)}`}
              value={inr(weekTotal)}
              strong
            />
            <div className="mt-1 text-xs text-muted-foreground">
              {fmtDate(`${month}-01`)} – {fmtDate(`${month}-${pad2(wr.to)}`)}
              {week === 1 ? "" : ` · Weeks 1 to ${week} added together`}
            </div>
          </Panel>

          <div className="grid gap-3 md:grid-cols-2">
            {emps.map((rec) => {
              const c = calcWeek(rec, week);
              const off = c.days === 0;
              return (
                <Panel
                  key={rec.employee.id}
                  title={rec.employee.name}
                  action={
                    <Pill tone={off ? "muted" : "ok"}>
                      {off ? "Not employed" : `Week ${week}`}
                    </Pill>
                  }
                >
                  {rec.role && (
                    <div className="-mt-1 mb-2 text-xs text-muted-foreground">{rec.role}</div>
                  )}

                  {off ? (
                    <p className="text-sm text-muted-foreground">
                      Not employed during this week.
                    </p>
                  ) : (
                    <>
                      <Row label="PF" value={`− ${inr(c.pf)}`} />
                      <Row
                        label={`Leave (${c.fullLeave} full, ${c.halfLeave} half)`}
                        value={`− ${inr(c.leaveDeduction)}`}
                      />
                      {c.leaveLines.length > 0 && (
                        <Detail>
                          {c.leaveLines
                            .map(
                              (l) =>
                                `${fmtDate(l.date)} (${l.kind === "full" ? "Full" : "Half"})`,
                            )
                            .join(" · ")}
                        </Detail>
                      )}

                      <Row label="Amount received" value={`− ${inr(c.gotTotal)}`} />
                      {c.gotLines.map((l) => (
                        <Detail key={l.id}>
                          {fmtDate(l.date)}
                          {l.note ? ` · ${l.note}` : ""} — {inr(l.amount)}
                        </Detail>
                      ))}

                      <Row
                        label="Emergency repayment"
                        value={`− ${inr(c.emergencyDeduction)}`}
                      />
                      {c.emergencyLines.map((l) => (
                        <Detail key={l.advanceId}>
                          {l.paused ? "Paused this month · " : `${inr(l.amount)} · `}
                          of {inr(l.total)} given {fmtDate(l.givenOn)} · balance after{" "}
                          {inr(l.balanceAfter)}
                        </Detail>
                      ))}

                      <Row label="Total" value={`− ${inr(c.total)}`} strong />
                    </>
                  )}

                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button
                      variant="outline"
                      className="h-11"
                      disabled={off}
                      onClick={() => setWeeklySlips([buildWeekly(rec, week)])}
                    >
                      <Printer />
                      Payslip
                    </Button>
                  </div>
                </Panel>
              );
            })}
          </div>
        </>
      )}

      {mode === "weekly" && ready && emps.length === 0 && (
        <EmptyState
          icon={Receipt}
          title="No salaried employees"
          text="Active employees with salary details appear here."
        />
      )}

      {mode === "weekly" && !ready && (
        <p className="text-muted-foreground">Loading…</p>
      )}

      {/* Dialogs & Printable Payslip Modal */}
      <EmployeePayrollDialog
        row={detailRow}
        month={month}
        busy={busy !== ""}
        onClose={() => setDetailEmpId(null)}
        onSave={(r) => void saveOne(r)}
        onMarkPaidClick={(r) => setPaymentPrompt({ kind: "employee-pay", row: r })}
        onEditRefClick={(r) => setPaymentPrompt({ kind: "employee-edit", row: r })}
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

      <WhatsAppQueueDialog
        open={waOpen}
        rows={waRows}
        month={month}
        template={waMessage}
        includeDetails={includeDetails}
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