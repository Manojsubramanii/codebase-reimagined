import { createFileRoute } from "@tanstack/react-router";
import { CheckCircle2, Printer, Receipt } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { PageHeader, EmptyState } from "@/components/AppShell";
import { Panel, Pill, Row, pageHead } from "@/components/ui-bits";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Payslip, type SlipData, type WeeklySlipData } from "@/components/Payslip";
import type { Lang } from "@/lib/payslipLabels";
import {
  computePayroll,
  daysInMonth,
  fmtDate,
  fmtMonth,
  inr,
  prevMonth,
  round2,
  thisMonth,
  todayISO,
} from "@/lib/calc";
import { SALARY_TYPES } from "@/lib/types";
import { useEmployees, type EmployeeRecord } from "@/services/employeeService";
import { useAttendance } from "@/services/attendanceService";
import { useAdvances } from "@/services/advanceService";
import { useEmergencies } from "@/services/emergencyService";
import { getDriveToken } from "@/services/driveService";
import { backupAllPayslips } from "@/services/payslipBackup";
import {
  advanceLinesFor,
  emergencyLinesFor,
  markPaid,
  payrollError,
  savePayroll,
  undoPayroll,
  usePayroll,
  type LeaveLine,
  type PayrollRecord,
} from "@/services/payrollService";

export const Route = createFileRoute("/_app/payroll")({
  head: pageHead("Monthly Payroll", "Calculate, save and pay monthly salaries at Maayon."),
  component: PayrollPage,
});

function Detail({ children }: { children: React.ReactNode }) {
  return <div className="pl-3 text-xs text-muted-foreground">{children}</div>;
}

const WEEKS = [1, 2, 3, 4] as const;

/** 4 weeks per month: days 1-7, 8-14, 15-21 and 22 to the end of the month. */
const weekRange = (w: number, dim: number) => ({
  from: (w - 1) * 7 + 1,
  to: w === 4 ? dim : w * 7,
});

function PayrollPage() {
  // `all` includes employees who have left, so their final salary and payslip stay available.
  // The month filter below decides who is actually paid in the selected month.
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
  // Last month's saved payroll tells us who has a shortfall to carry into this month
  const prevPay = usePayroll(prevMonth(month));

  const [busy, setBusy] = useState("");
  const [slips, setSlips] = useState<SlipData[] | null>(null);
  const [weeklySlips, setWeeklySlips] = useState<WeeklySlipData[] | null>(null);
  const [week, setWeek] = useState(1);
  const [mode, setMode] = useState<"monthly" | "weekly">("monthly");
  const [lang, setLang] = useState<Lang>("en");

  const error = empError || adv.error || emg.error || att.error || pay.error || prevPay.error;
  // Don't allow saving until every source has loaded, or deductions could be wrong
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

    // Not saved yet: work it out from live data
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
      carry,
    });

    return {
      ...head,
      baseSalary: s.monthlyBase ?? 0,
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
      status: "draft",
      paidOn: null,
    };
  }

  /**
   * Weekly payroll, separate from the monthly payroll (4 weeks per month).
   * It is CUMULATIVE: week 2 = week 1 + week 2, week 3 = weeks 1 + 2 + 3, week 4 = the whole month.
   * Total = PF + leave (whole month) + emergency repayment + money received (day 1 to the end of that week).
   * The salary itself is never shown.
   */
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

    // Leave is calculated for the WHOLE month in every week, exactly as in the monthly payroll
    const leaveLines = v.leaveLines;
    const fullLeave = v.fullLeave;
    const halfLeave = v.halfLeave;
    const leaveDeduction = v.leaveDeduction;

    // Money received from day 1 to the end of this week
    const gotLines = adv.records
      .filter((a) => a.employeeId === e.id && a.date >= wStart && a.date <= wEnd)
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((a) => ({ id: a.id, date: a.date, amount: a.amount, note: a.note }));
    const gotTotal = round2(gotLines.reduce((t, l) => t + l.amount, 0));

    // PF and emergency repayment start in week 1, so every week includes them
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

  /* ---------------- Google Drive backup ---------------- */

  // Payslips for everyone this month, as they will look once saved.
  // (A payslip that is not saved yet is shown as "saved · payment pending" in the PDF.)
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

  // Manual button: backs up (or re-uploads, replacing the old PDFs) every payslip of the month.
  const backupNow = async () => {
    try {
      await getDriveToken(); // must come first: opens the Google permission popup from the tap
    } catch (err) {
      console.error(err);
      toast.error("Google Drive permission was not given.");
      return;
    }
    await runBackup(backupList());
  };

  const saveAll = async () => {
    setBusy("all");

    // Ask for Google Drive permission FIRST, while the tap is still fresh (browsers block popups otherwise)
    let driveReady = true;
    try {
      await getDriveToken();
    } catch (err) {
      console.error(err);
      driveReady = false;
    }

    // Build the PDFs' data before saving, from the same numbers that are being saved
    const list = backupList();

    try {
      for (const rec of emps) {
        if (!savedMap.has(rec.employee.id)) await savePayroll(toRecord(rec));
      }
      toast.success("Payroll saved for everyone.");
    } catch (err) {
      toast.error(payrollError(err));
      setBusy("");
      return;
    }

    if (!driveReady) {
      toast.error(
        'Payroll saved, but Google Drive was not connected. Tap "Backup to Google Drive" to try again.',
      );
      setBusy("");
      return;
    }

    await runBackup(list);
  };

  const paid = (sp: PayrollRecord) => run(sp.id, () => markPaid(sp.id), "Marked as paid.");

  // Pay all: marks every saved salary as paid, then automatically re-uploads
  // those payslips to Google Drive so the PDFs show "Paid" with the paid date.
  const payAll = async () => {
    setBusy("payall");

    // Ask for Google Drive permission FIRST, while the tap is still fresh
    let driveReady = true;
    try {
      await getDriveToken();
    } catch (err) {
      console.error(err);
      driveReady = false;
    }

    // Build the "Paid" slips BEFORE the state changes (savedMap is stale afterwards).
    // Only employees with a saved payroll are included, because only those get paid.
    const today = todayISO();
    const list = emps
      .filter((rec) => savedMap.has(rec.employee.id))
      .map((rec) => {
        const v = slipFor(rec);
        return {
          id: `${month}_${rec.employee.id}`,
          slip: { ...v, status: "paid" as const, paidOn: v.paidOn ?? today },
        };
      });

    try {
      for (const rec of emps) {
        const sp = savedMap.get(rec.employee.id);
        if (sp && sp.status !== "paid") await markPaid(sp.id);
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
    void run(sp.id, () => undoPayroll(sp), "Payroll removed. Advances and repayments are back.");
  };

  const total = emps.reduce((t, rec) => t + slipFor(rec).netSalary, 0);
  const weekTotal = round2(emps.reduce((t, rec) => t + calcWeek(rec, week).total, 0));
  const wr = weekRange(week, dim);
  const pad2 = (n: number) => String(n).padStart(2, "0");
  const anyUnsaved = emps.some((rec) => !savedMap.has(rec.employee.id));
  const anySaved = emps.some((rec) => savedMap.has(rec.employee.id));
  const unpaidSaved = emps.filter((rec) => {
    const sp = savedMap.get(rec.employee.id);
    return sp && sp.status !== "paid";
  });

  return (
    <>
      <PageHeader
        title={mode === "monthly" ? "Monthly Payroll" : "Weekly Payroll"}
        subtitle={
          mode === "monthly"
            ? "Check each salary, save it, mark it paid, and print the payslip."
            : "Week-wise payslips. PF is deducted in week 1, then the money given each week is reduced."
        }
      />

      {error && (
        <div className="mb-4 rounded-lg bg-danger-soft p-3 text-sm text-destructive">{error}</div>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Input
          type="month"
          value={month}
          max={thisMonth()}
          onChange={(e) => e.target.value && setMonth(e.target.value)}
          className="h-12 w-auto bg-card"
        />
        <div
          className="flex h-12 overflow-hidden rounded-md border bg-card"
          role="group"
          aria-label="Pay type"
        >
          {(["monthly", "weekly"] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setMode(k)}
              className={`px-4 text-sm font-medium ${
                mode === k ? "bg-primary text-primary-foreground" : "text-muted-foreground"
              }`}
            >
              {k === "monthly" ? "Monthly pay" : "Weekly pay"}
            </button>
          ))}
        </div>
        {mode === "weekly" && (
          <div
            className="flex h-12 overflow-hidden rounded-md border bg-card"
            role="group"
            aria-label="Week"
          >
            {WEEKS.map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setWeek(w)}
                className={`px-4 text-sm font-medium ${
                  week === w ? "bg-primary text-primary-foreground" : "text-muted-foreground"
                }`}
              >
                Week {w}
              </button>
            ))}
          </div>
        )}
        {mode === "monthly" && anyUnsaved && (
          <Button className="h-12" onClick={saveAll} disabled={!ready || busy !== ""}>
            {busy === "all"
              ? "Saving..."
              : busy === "drive"
                ? "Saving to Google Drive..."
                : "Save all"}
          </Button>
        )}
        {mode === "monthly" && anySaved && (
          <Button
            variant="outline"
            className="h-12"
            onClick={() =>
              setSlips(emps.filter((rec) => savedMap.has(rec.employee.id)).map(slipFor))
            }
          >
            <Printer />
            Print all payslips
          </Button>
        )}
        {mode === "monthly" && anySaved && (
          <Button
            variant="outline"
            className="h-12"
            onClick={backupNow}
            disabled={!ready || busy !== ""}
          >
            {busy === "drive" ? "Saving to Google Drive..." : "Backup to Google Drive"}
          </Button>
        )}
        {mode === "weekly" && (
          <Button
            variant="outline"
            className="h-12"
            disabled={!ready || emps.length === 0}
            onClick={() =>
              setWeeklySlips(
                emps
                  .filter((rec) => calcWeek(rec, week).days > 0)
                  .map((rec) => buildWeekly(rec, week)),
              )
            }
          >
            <Printer />
            Print all week {week}
          </Button>
        )}
        <div
          className="flex h-12 overflow-hidden rounded-md border bg-card"
          role="group"
          aria-label="Payslip language"
        >
          {(["en", "ta"] as const).map((l) => (
            <button
              key={l}
              type="button"
              onClick={() => setLang(l)}
              className={`px-4 text-sm font-medium ${
                lang === l ? "bg-primary text-primary-foreground" : "text-muted-foreground"
              }`}
            >
              {l === "en" ? "English" : "தமிழ்"}
            </button>
          ))}
        </div>
      </div>

      {mode === "monthly" && (
        <Panel className="mb-4">
          <Row label={`Total net salary · ${fmtMonth(month)}`} value={inr(round2(total))} strong />
        </Panel>
      )}

      {mode === "monthly" && ready && anySaved && (
        <Panel
          className="mb-4"
          title="Payments"
          action={
            unpaidSaved.length > 0 ? (
              <Button className="h-10" onClick={payAll} disabled={busy !== ""}>
                <CheckCircle2 />
                {busy === "payall"
                  ? "Paying..."
                  : busy === "drive"
                    ? "Saving to Google Drive..."
                    : `Pay all (${unpaidSaved.length})`}
              </Button>
            ) : (
              <Pill tone="ok">All paid</Pill>
            )
          }
        >
          <div className="flex flex-col divide-y">
            {emps
              .filter((rec) => savedMap.has(rec.employee.id))
              .map((rec) => {
                const sp = savedMap.get(rec.employee.id)!;
                return (
                  <div key={sp.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <div className="truncate font-medium">{rec.employee.name}</div>
                      <div className="text-sm text-muted-foreground">{inr(sp.netSalary)}</div>
                    </div>
                    {sp.status === "paid" ? (
                      <Pill tone="ok">Paid</Pill>
                    ) : (
                      <Button className="h-11" onClick={() => paid(sp)} disabled={busy !== ""}>
                        Mark paid
                      </Button>
                    )}
                  </div>
                );
              })}
          </div>
        </Panel>
      )}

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
                    <Pill tone={off ? "muted" : "ok"}>{off ? "Not employed" : `Week ${week}`}</Pill>
                  }
                >
                  {rec.role && (
                    <div className="-mt-1 mb-2 text-xs text-muted-foreground">{rec.role}</div>
                  )}

                  {off ? (
                    <p className="text-sm text-muted-foreground">Not employed during this week.</p>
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
                              (l) => `${fmtDate(l.date)} (${l.kind === "full" ? "Full" : "Half"})`,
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

                      <Row label="Emergency repayment" value={`− ${inr(c.emergencyDeduction)}`} />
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
          title="No monthly salary employees"
          text="Employees with salary type A, B or C appear here."
        />
      )}

      {mode === "weekly" && !ready && <p className="text-muted-foreground">Loading...</p>}

      {mode !== "monthly" ? null : !ready ? (
        <p className="text-muted-foreground">Loading...</p>
      ) : emps.length === 0 ? (
        <EmptyState
          icon={Receipt}
          title="No monthly salary employees"
          text="Employees with salary type A, B or C appear here."
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {emps.map((rec) => {
            const e = rec.employee;
            const sp = savedMap.get(e.id);
            const v = slipFor(rec);
            const marked = att.records.filter((r) => r.employeeId === e.id).length;
            const isBusy = busy !== "";

            return (
              <Panel
                key={e.id}
                title={e.name}
                action={
                  <Pill tone={sp?.status === "paid" ? "ok" : sp ? "warn" : "muted"}>
                    {sp?.status === "paid" ? "Paid" : sp ? "Saved" : "Not saved"}
                  </Pill>
                }
              >
                {rec.role && (
                  <div className="-mt-1 mb-2 text-xs text-muted-foreground">{rec.role}</div>
                )}

                <Row label="Base salary" value={inr(v.baseSalary)} />
                <Row label={`Eligible (${v.eligibleDays} days)`} value={inr(v.eligibleBase)} />
                <Row label="PF" value={`− ${inr(v.pf)}`} />

                <Row
                  label={`Leave (${v.fullLeave} full, ${v.halfLeave} half)`}
                  value={`− ${inr(v.leaveDeduction)}`}
                />
                {v.leaveLines.length > 0 && (
                  <Detail>
                    {v.leaveLines
                      .map((l) => `${fmtDate(l.date)} (${l.kind === "full" ? "Full" : "Half"})`)
                      .join(" · ")}
                  </Detail>
                )}

                <Row label="Advances" value={`− ${inr(v.previousDeduction)}`} />
                {v.advanceLines.map((l) => (
                  <Detail key={l.id}>
                    {fmtDate(l.date)}
                    {l.note ? ` · ${l.note}` : ""} — {inr(l.amount)}
                  </Detail>
                ))}

                <Row label="Emergency repayment" value={`− ${inr(v.emergencyDeduction)}`} />
                {v.emergencyLines.map((l) => (
                  <Detail key={l.advanceId}>
                    {l.paused ? "Paused this month · " : `${inr(l.amount)} · `}
                    of {inr(l.total)} given {fmtDate(l.givenOn)} · balance after{" "}
                    {inr(l.balanceAfter)}
                  </Detail>
                ))}

                {v.carryIn > 0 && (
                  <>
                    <Row label="Previous month shortfall" value={`− ${inr(v.carryIn)}`} />
                    <Detail>Not covered by last month's salary</Detail>
                  </>
                )}

                <Row label="Net salary" value={inr(v.netSalary)} strong />
                {v.shortfall > 0 && (
                  <p className="mt-2 rounded-md bg-danger-soft p-2 text-xs text-destructive">
                    Deductions are more than the salary. {inr(v.shortfall)} will be deducted from
                    next month.
                  </p>
                )}

                {!sp && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    Attendance marked for {marked} day{marked === 1 ? "" : "s"} this month.
                  </p>
                )}

                <div className="mt-3 flex flex-wrap gap-2">
                  {!sp && (
                    <Button className="h-11 flex-1" onClick={() => save(rec)} disabled={isBusy}>
                      {busy === e.id ? "Saving..." : "Save"}
                    </Button>
                  )}
                  {sp && sp.status !== "paid" && (
                    <Button className="h-11 flex-1" onClick={() => paid(sp)} disabled={isBusy}>
                      Mark paid
                    </Button>
                  )}
                  <Button variant="outline" className="h-11" onClick={() => setSlips([v])}>
                    <Printer />
                    Payslip
                  </Button>
                  {sp && (
                    <Button
                      variant="outline"
                      className="h-11"
                      onClick={() => undo(sp)}
                      disabled={isBusy}
                    >
                      Undo
                    </Button>
                  )}
                </div>
              </Panel>
            );
          })}
        </div>
      )}

      {(slips || weeklySlips) && (
        <Payslip
          slips={slips ?? []}
          weekly={weeklySlips ?? []}
          lang={lang}
          onClose={() => {
            setSlips(null);
            setWeeklySlips(null);
          }}
        />
      )}
    </>
  );
}
