import {
  CalendarCheck2,
  CalendarOff,
  CheckCircle2,
  Clock,
  Eye,
  MessageCircle,
  MoreVertical,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Trash2,
  Users,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  fmtDate,
  inr,
  round2,
  type SundayPayPolicy,
  type WeeklyRangeDayBreakdown,
  type WeeklyRangePayrollResult,
} from "@/lib/calc";
import { cn } from "@/lib/utils";
import { canMarkDate, type AttStatus } from "@/services/attendanceService";
import type { AdvanceRecord } from "@/services/advanceService";
import type { EmployeeRecord } from "@/services/employeeService";
import type { EmergencyLine, WeeklyRangePayrollRecord } from "@/services/payrollService";
import { formatPaymentDate } from "./payrollTypes";

export type WeeklyRangeRowStatus = "paid" | "pending" | "preview";

export type WeeklyRangeEmployeeRow = {
  index: number;
  rec: EmployeeRecord;
  calc: WeeklyRangePayrollResult;
  advancesInRange: AdvanceRecord[];
  emergencyLines: EmergencyLine[];
  saved: WeeklyRangePayrollRecord | undefined;
  status: WeeklyRangeRowStatus;
  paymentDate: string | null;
};

type TableProps = {
  rows: WeeklyRangeEmployeeRow[];
  startDate: string;
  endDate: string;
  sundayPolicy: SundayPayPolicy;
  searchQuery: string;
  statusFilter: "all" | WeeklyRangeRowStatus | "sunday_worked";
  busy: string;
  onSearchChange: (v: string) => void;
  onStatusFilterChange: (v: "all" | WeeklyRangeRowStatus | "sunday_worked") => void;
  onOpenDetail: (row: WeeklyRangeEmployeeRow) => void;
  onOpenIncentive: (row: WeeklyRangeEmployeeRow) => void;
  onSaveRow: (row: WeeklyRangeEmployeeRow) => void;
  onMarkPaidRow: (row: WeeklyRangeEmployeeRow) => void;
  onEditDateRow: (row: WeeklyRangeEmployeeRow) => void;
  onUndoRow: (row: WeeklyRangeEmployeeRow) => void;
  onPrintRow: (row: WeeklyRangeEmployeeRow) => void;
  whatsAppHrefForRow: (row: WeeklyRangeEmployeeRow) => string;
  onPrepareWhatsApp: () => void;
};

const DAY_INITIAL = ["S", "M", "T", "W", "T", "F", "S"] as const;

function dayShortLabel(d: WeeklyRangeDayBreakdown) {
  return DAY_INITIAL[d.dayOfWeek] ?? "?";
}

function dayCellTone(d: WeeklyRangeDayBreakdown) {
  if (!d.employed) return "text-slate-300 border-slate-200 bg-slate-50";
  if (d.kind === "full") return "text-emerald-800 border-emerald-200 bg-emerald-50 font-semibold";
  if (d.kind === "half") return "text-amber-800 border-amber-200 bg-amber-50 font-semibold";
  if (d.kind === "leave") return "text-rose-700 border-rose-200 bg-rose-50 font-semibold";
  return "text-slate-500 border-slate-200/80 bg-white";
}

function StatusText({
  status,
  paymentDate,
}: {
  status: WeeklyRangeRowStatus;
  paymentDate: string | null;
}) {
  if (status === "paid") {
    return (
      <div>
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 whitespace-nowrap">
          <CheckCircle2 className="size-3.5 text-emerald-600" />
          Paid
        </span>
        {paymentDate && (
          <div className="text-[11px] text-muted-foreground tabular-nums">
            {formatPaymentDate(paymentDate)}
          </div>
        )}
      </div>
    );
  }
  if (status === "pending") {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 whitespace-nowrap">
        <Clock className="size-3.5 text-amber-600" />
        Saved
      </span>
    );
  }
  return <span className="text-xs text-muted-foreground whitespace-nowrap">Preview</span>;
}

export function WeeklyPayTable({
  rows,
  startDate,
  endDate,
  sundayPolicy,
  searchQuery,
  statusFilter,
  busy,
  onSearchChange,
  onStatusFilterChange,
  onOpenDetail,
  onOpenIncentive,
  onSaveRow,
  onMarkPaidRow,
  onEditDateRow,
  onUndoRow,
  onPrintRow,
  whatsAppHrefForRow,
  onPrepareWhatsApp,
}: TableProps) {
  const isBusy = busy !== "";
  const sundayStaffCount = rows.filter((r) => r.calc.sundayWorkedUnits > 0).length;
  const totalNet = round2(rows.reduce((t, r) => t + r.calc.netPayable, 0));
  const sundayRateHint =
    sundayPolicy.mode === "fixed"
      ? `${inr(sundayPolicy.fixedAmount)}/d`
      : `${sundayPolicy.multiplier}×`;

  return (
    <section className="overflow-hidden rounded-xl border border-border bg-card shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3.5">
        <div className="flex flex-wrap items-baseline gap-3">
          <div className="flex items-center gap-2">
            <Users className="size-5 text-primary" />
            <h2 className="text-lg font-bold text-primary">Weekly Pay Ledger</h2>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
            <span className="font-semibold text-foreground">{inr(totalNet)}</span>
            <span aria-hidden="true">·</span>
            <span>
              {rows.length} {rows.length === 1 ? "employee" : "employees"}
            </span>
            <span aria-hidden="true">·</span>
            <span>{sundayStaffCount} with Sunday work</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search employee..."
              aria-label="Search employee"
              className="h-9 w-48 bg-background pl-8 text-sm sm:w-56"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) =>
              onStatusFilterChange(e.target.value as "all" | WeeklyRangeRowStatus | "sunday_worked")
            }
            aria-label="Filter weekly pay rows"
            className="h-9 rounded-md border border-input bg-background px-2.5 text-sm font-medium text-foreground"
          >
            <option value="all">All Staff</option>
            <option value="sunday_worked">Sunday Present Only</option>
            <option value="paid">Paid</option>
            <option value="pending">Saved Pending</option>
            <option value="preview">Preview Only</option>
          </select>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="text-left text-xs font-semibold">
              <th className="px-3 py-2.5">#</th>
              <th className="px-3 py-2.5">Employee</th>
              <th className="px-3 py-2.5 text-right whitespace-nowrap">Daily Rate</th>
              <th className="px-3 py-2.5 whitespace-nowrap">Mon–Sat</th>
              <th className="px-3 py-2.5 whitespace-nowrap">Sunday ({sundayRateHint})</th>
              <th className="px-3 py-2.5 text-right whitespace-nowrap">Base Pay</th>
              <th className="px-3 py-2.5 text-right whitespace-nowrap">Sunday +</th>
              <th className="px-3 py-2.5">Incentive</th>
              <th className="px-3 py-2.5 text-right whitespace-nowrap">PF</th>
              <th className="px-3 py-2.5 text-right whitespace-nowrap">Emergency</th>
              <th className="px-3 py-2.5 text-right">Advances</th>
              <th className="px-3 py-2.5 text-right whitespace-nowrap">Net Payable</th>
              <th className="px-3 py-2.5">Status</th>
              <th className="px-3 py-2.5 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/70">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={14} className="px-4 py-8 text-center text-sm text-muted-foreground">
                  No employees match the current filter for {fmtDate(startDate)} –{" "}
                  {fmtDate(endDate)}.
                </td>
              </tr>
            ) : (
              rows.map((row) => {
                const { calc, rec, saved } = row;
                const inc = calc.incentive;
                const monSatDays = calc.days.filter((d) => !d.isSunday);
                const hasSundayWork = calc.sundayWorkedUnits > 0;
                const hasSundaysInRange = calc.sundaysInRange > 0;

                return (
                  <tr key={rec.employee.id} className="transition-colors hover:bg-muted/35">
                    <td className="px-3 py-2.5 text-xs text-muted-foreground tabular-nums">
                      {row.index}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-foreground">{rec.employee.name}</div>
                      {rec.role && (
                        <div className="text-[11px] text-muted-foreground">{rec.role}</div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-foreground whitespace-nowrap">
                      {inr(calc.dailyRatePreview)}
                      <span className="text-[11px] text-muted-foreground">/d</span>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-1.5 text-xs tabular-nums">
                        <span className="font-semibold text-foreground whitespace-nowrap">
                          {calc.monSatWorkedUnits} / {calc.monSatTotalDays} d
                        </span>
                        {calc.monSatUnmarkedDays > 0 && (
                          <span className="text-[11px] text-amber-700 whitespace-nowrap">
                            · {calc.monSatUnmarkedDays} unmarked
                          </span>
                        )}
                      </div>
                      {monSatDays.length > 0 && monSatDays.length <= 12 && (
                        <div className="mt-1 flex items-center gap-0.5">
                          {monSatDays.map((d) => (
                            <span
                              key={d.date}
                              title={`${fmtDate(d.date)}: ${
                                d.kind === "full"
                                  ? "Present"
                                  : d.kind === "half"
                                    ? "Half Day"
                                    : d.kind === "leave"
                                      ? "Absent"
                                      : d.kind === "off"
                                        ? "Not Employed"
                                        : "Unmarked (credited)"
                              }`}
                              className={cn(
                                "inline-flex size-4 items-center justify-center rounded border text-[10px]",
                                dayCellTone(d),
                              )}
                            >
                              {dayShortLabel(d)}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      {!hasSundaysInRange ? (
                        <span className="text-xs text-muted-foreground">No Sun</span>
                      ) : hasSundayWork ? (
                        <button
                          type="button"
                          onClick={() => onOpenDetail(row)}
                          className="text-left text-xs font-semibold text-emerald-700 hover:underline cursor-pointer tabular-nums"
                        >
                          Present ({calc.sundayWorkedUnits}d)
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onOpenDetail(row)}
                          className="text-left text-xs text-muted-foreground hover:text-primary hover:underline cursor-pointer"
                        >
                          Holiday (Off)
                        </button>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums whitespace-nowrap">
                      <div className="font-medium text-foreground">
                        {inr(calc.basePayAfterCarry)}
                      </div>
                      {calc.carryForward > 0 && (
                        <div className="text-[11px] text-destructive">
                          {inr(calc.regularPay)} − {inr(calc.carryForward)} C/F
                        </div>
                      )}
                    </td>
                    <td
                      className={cn(
                        "px-3 py-2.5 text-right tabular-nums whitespace-nowrap",
                        calc.sundayPay > 0
                          ? "font-semibold text-emerald-700"
                          : "text-muted-foreground",
                      )}
                    >
                      {calc.sundayPay > 0 ? `+ ${inr(calc.sundayPay)}` : "—"}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <Button
                        type="button"
                        size="sm"
                        variant={inc > 0 ? "secondary" : "outline"}
                        disabled={isBusy}
                        onClick={() => onOpenIncentive(row)}
                        className={cn(
                          "h-8 text-xs font-medium tabular-nums",
                          inc > 0
                            ? "border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                            : "bg-card text-foreground hover:bg-muted",
                        )}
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
                    <td
                      className={cn(
                        "px-3 py-2.5 text-right tabular-nums whitespace-nowrap",
                        calc.pfDeduction > 0 ? "text-destructive" : "text-muted-foreground",
                      )}
                    >
                      {calc.pfDeduction > 0 ? `− ${inr(calc.pfDeduction)}` : "—"}
                    </td>
                    <td
                      className={cn(
                        "px-3 py-2.5 text-right tabular-nums whitespace-nowrap",
                        calc.emergencyDeduction > 0 ? "text-destructive" : "text-muted-foreground",
                      )}
                    >
                      {calc.emergencyDeduction > 0 ? `− ${inr(calc.emergencyDeduction)}` : "—"}
                    </td>
                    <td
                      className={cn(
                        "px-3 py-2.5 text-right tabular-nums whitespace-nowrap",
                        calc.advancesDeduction > 0 ? "text-destructive" : "text-muted-foreground",
                      )}
                    >
                      {calc.advancesDeduction > 0 ? (
                        <div>
                          <div>− {inr(calc.advancesDeduction)}</div>
                          {row.advancesInRange.length > 0 && (
                            <div className="text-[11px] text-muted-foreground">
                              {row.advancesInRange.length}{" "}
                              {row.advancesInRange.length === 1 ? "entry" : "entries"}
                            </div>
                          )}
                        </div>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums whitespace-nowrap">
                      <div className="font-bold text-foreground">{inr(calc.netPayable)}</div>
                      {calc.shortfall > 0 && (
                        <div className="text-[11px] text-destructive">
                          Shortfall: −{inr(calc.shortfall)}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      <StatusText status={row.status} paymentDate={row.paymentDate} />
                    </td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-8 bg-card px-2.5 text-xs font-medium"
                          onClick={() => onOpenDetail(row)}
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
                              aria-label={`More actions for ${rec.employee.name}`}
                            >
                              <MoreVertical className="size-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-52">
                            <DropdownMenuItem onClick={() => onPrintRow(row)}>
                              <Printer className="size-4" />
                              Print Weekly Payslip
                            </DropdownMenuItem>
                            <DropdownMenuItem asChild>
                              <a
                                href={whatsAppHrefForRow(row)}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={onPrepareWhatsApp}
                              >
                                <MessageCircle className="size-4" />
                                Send on WhatsApp
                              </a>
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => onOpenIncentive(row)}>
                              <Sparkles className="size-4" />
                              {inc > 0 ? "Edit Incentive" : "Add Incentive"}
                            </DropdownMenuItem>
                            {!saved && (
                              <DropdownMenuItem disabled={isBusy} onClick={() => onSaveRow(row)}>
                                <Save className="size-4" />
                                Save Record
                              </DropdownMenuItem>
                            )}
                            {row.status !== "paid" && (
                              <DropdownMenuItem
                                disabled={isBusy}
                                onClick={() => onMarkPaidRow(row)}
                              >
                                <CheckCircle2 className="size-4" />
                                Mark as Paid
                              </DropdownMenuItem>
                            )}
                            {saved && row.status === "paid" && (
                              <DropdownMenuItem
                                disabled={isBusy}
                                onClick={() => onEditDateRow(row)}
                              >
                                <Clock className="size-4" />
                                Edit Payment Date
                              </DropdownMenuItem>
                            )}
                            {saved && (
                              <>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                  disabled={isBusy}
                                  className="text-destructive focus:text-destructive"
                                  onClick={() => onUndoRow(row)}
                                >
                                  <Trash2 className="size-4" />
                                  Remove Saved Record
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
  );
}

/* ------------------------------------------------------------------ */
/* Day-by-Day Weekly Breakdown + Sunday Attendance Dialog              */
/* ------------------------------------------------------------------ */

export function WeeklyEmployeeDialog({
  row,
  sundayPolicy,
  busy,
  onClose,
  onMarkSundayAttendance,
  onSaveIncentive,
  onSave,
  onMarkPaid,
  onEditDate,
  onPrint,
  onUndo,
}: {
  row: WeeklyRangeEmployeeRow | null;
  sundayPolicy: SundayPayPolicy;
  busy: boolean;
  onClose: () => void;
  onMarkSundayAttendance: (row: WeeklyRangeEmployeeRow, date: string, status: AttStatus) => void;
  onSaveIncentive: (row: WeeklyRangeEmployeeRow, incentive: number) => void;
  onSave: (row: WeeklyRangeEmployeeRow) => void;
  onMarkPaid: (row: WeeklyRangeEmployeeRow) => void;
  onEditDate: (row: WeeklyRangeEmployeeRow) => void;
  onPrint: (row: WeeklyRangeEmployeeRow) => void;
  onUndo: (row: WeeklyRangeEmployeeRow) => void;
}) {
  const [incInput, setIncInput] = useState("");

  useEffect(() => {
    if (!row) return;
    const cur = row.calc.incentive;
    setIncInput(cur > 0 ? String(cur) : "");
  }, [row]);

  if (!row) return null;
  const { calc, rec, saved } = row;
  const parsedInc = Math.max(0, Number(incInput) || 0);
  const incDirty = parsedInc !== calc.incentive;
  const sundayPolicyLabel =
    sundayPolicy.mode === "fixed"
      ? `${inr(sundayPolicy.fixedAmount)}/day fixed`
      : `${sundayPolicy.multiplier}× daily rate`;

  return (
    <Dialog open={!!row} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto bg-card">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center justify-between gap-2 pr-6 text-primary">
            <span>{rec.employee.name}</span>
            <span className="text-xs font-medium text-muted-foreground tabular-nums">
              {fmtDate(calc.startDate)} – {fmtDate(calc.endDate)}
            </span>
          </DialogTitle>
          <DialogDescription>
            {rec.role ? `${rec.role} · ` : ""}
            Sunday rule: Holiday by default ({sundayPolicyLabel} when present)
          </DialogDescription>
        </DialogHeader>

        {/* Day-by-Day Table */}
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="text-left">
                <th className="px-2.5 py-2">Date</th>
                <th className="px-2.5 py-2">Day</th>
                <th className="px-2.5 py-2">Attendance / Holiday</th>
                <th className="px-2.5 py-2 text-right">Rate</th>
                <th className="px-2.5 py-2 text-right">Earned</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {calc.days.map((d) => {
                const dayName = new Date(`${d.date}T00:00:00`).toLocaleDateString("en-IN", {
                  weekday: "short",
                });
                const markable = canMarkDate(d.date, true);

                return (
                  <tr key={d.date} className={d.isSunday ? "bg-amber-50/45" : ""}>
                    <td className="px-2.5 py-2 font-medium tabular-nums">{fmtDate(d.date)}</td>
                    <td
                      className={cn(
                        "px-2.5 py-2 font-medium",
                        d.isSunday ? "text-amber-800" : "text-muted-foreground",
                      )}
                    >
                      {dayName}
                    </td>
                    <td className="px-2.5 py-2">
                      {!d.employed ? (
                        <span className="text-muted-foreground">Not employed</span>
                      ) : d.isSunday ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={cn(
                              "font-semibold",
                              d.creditUnits > 0 ? "text-emerald-700" : "text-amber-800",
                            )}
                          >
                            {d.kind === "full"
                              ? "Present (Full)"
                              : d.kind === "half"
                                ? "Present (Half)"
                                : "Holiday (Default Off)"}
                          </span>
                          {markable && (
                            <div className="ml-auto flex items-center gap-1">
                              <Button
                                type="button"
                                size="sm"
                                variant={d.kind === "full" ? "default" : "outline"}
                                disabled={busy}
                                className="h-6 px-2 text-[11px]"
                                onClick={() => onMarkSundayAttendance(row, d.date, "full")}
                              >
                                <CalendarCheck2 className="size-3" />
                                Full
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant={d.kind === "half" ? "default" : "outline"}
                                disabled={busy}
                                className="h-6 px-2 text-[11px]"
                                onClick={() => onMarkSundayAttendance(row, d.date, "half")}
                              >
                                Half
                              </Button>
                              {d.creditUnits > 0 && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  disabled={busy}
                                  className="h-6 px-2 text-[11px]"
                                  onClick={() => onMarkSundayAttendance(row, d.date, "leave")}
                                >
                                  <CalendarOff className="size-3" />
                                  Holiday
                                </Button>
                              )}
                            </div>
                          )}
                        </div>
                      ) : d.kind === "full" ? (
                        <span className="font-medium text-emerald-700">Present (Full)</span>
                      ) : d.kind === "half" ? (
                        <span className="font-medium text-amber-700">Half Day (0.5)</span>
                      ) : d.kind === "leave" ? (
                        <span className="font-medium text-rose-700">Absent (Leave)</span>
                      ) : (
                        <span className="text-muted-foreground">Unmarked (1.0 credited)</span>
                      )}
                    </td>
                    <td className="px-2.5 py-2 text-right tabular-nums text-muted-foreground">
                      {d.isSunday && d.creditUnits > 0
                        ? sundayPolicy.mode === "fixed"
                          ? inr(sundayPolicy.fixedAmount)
                          : `${inr(d.dailyRate)} × ${sundayPolicy.multiplier}`
                        : inr(d.dailyRate)}
                    </td>
                    <td
                      className={cn(
                        "px-2.5 py-2 text-right font-semibold tabular-nums",
                        d.isSunday && d.earned > 0 ? "text-emerald-700" : "text-foreground",
                      )}
                    >
                      {inr(d.earned)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Summary & Incentive */}
        <div className="space-y-1.5 rounded-lg border border-border bg-background/60 px-3.5 py-2.5 text-sm">
          <div className="flex justify-between">
            <span className="text-muted-foreground">
              Mon–Sat Regular Pay ({calc.monSatWorkedUnits} / {calc.monSatTotalDays} days)
            </span>
            <span className="font-medium tabular-nums">{inr(calc.regularPay)}</span>
          </div>
          {calc.carryForward > 0 && (
            <>
              <div className="flex justify-between text-destructive">
                <span>Before-Month Carry Forward (C/F)</span>
                <span className="font-medium tabular-nums">− {inr(calc.carryForward)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Base Pay (After C/F)</span>
                <span className="font-semibold tabular-nums">{inr(calc.basePayAfterCarry)}</span>
              </div>
            </>
          )}
          <div className="flex justify-between">
            <span className="text-muted-foreground">
              Sunday Special Pay ({calc.sundayWorkedUnits}d · {sundayPolicyLabel})
            </span>
            <span
              className={cn(
                "font-medium tabular-nums",
                calc.sundayPay > 0 ? "text-emerald-700" : "text-muted-foreground",
              )}
            >
              {calc.sundayPay > 0 ? `+ ${inr(calc.sundayPay)}` : "₹0.00 (Holiday)"}
            </span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 py-1">
            <span className="text-muted-foreground">Incentive</span>
            <div className="flex items-center gap-1.5">
              <div className="relative w-28">
                <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                  ₹
                </span>
                <Input
                  type="number"
                  min={0}
                  step="any"
                  value={incInput}
                  onChange={(e) => setIncInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && incDirty && !busy) {
                      e.preventDefault();
                      onSaveIncentive(row, parsedInc);
                    }
                  }}
                  placeholder="0"
                  aria-label="Weekly incentive amount"
                  className="h-7 bg-card pl-5 pr-2 text-right text-xs tabular-nums"
                />
              </div>
              {incDirty && (
                <Button
                  type="button"
                  size="sm"
                  className="h-7 px-2.5 text-xs"
                  disabled={busy}
                  onClick={() => onSaveIncentive(row, parsedInc)}
                >
                  Apply
                </Button>
              )}
            </div>
          </div>

          {calc.pfDeduction > 0 && (
            <div className="flex justify-between text-destructive">
              <span>PF (First Week)</span>
              <span className="font-medium tabular-nums">− {inr(calc.pfDeduction)}</span>
            </div>
          )}

          {(calc.emergencyDeduction > 0 || row.emergencyLines.length > 0) && (
            <div className="border-t border-border/60 pt-1">
              <div className="flex justify-between text-destructive">
                <span>Emergency Repayment</span>
                <span className="font-medium tabular-nums">− {inr(calc.emergencyDeduction)}</span>
              </div>
              {row.emergencyLines.length > 0 && (
                <div className="mt-0.5 space-y-0.5 pl-2 text-xs text-muted-foreground">
                  {row.emergencyLines.map((l) => (
                    <div key={l.advanceId} className="flex justify-between">
                      <span>
                        Of {inr(l.total)} given {fmtDate(l.givenOn)} · balance {inr(l.balanceAfter)}
                      </span>
                      <span className="tabular-nums">{l.paused ? "Paused" : inr(l.amount)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {row.advancesInRange.length > 0 && (
            <div className="border-t border-border/60 pt-1">
              <div className="flex justify-between text-destructive">
                <span>Advances in selected range</span>
                <span className="font-medium tabular-nums">− {inr(calc.advancesDeduction)}</span>
              </div>
              <div className="mt-0.5 space-y-0.5 pl-2 text-xs text-muted-foreground">
                {row.advancesInRange.map((a) => (
                  <div key={a.id} className="flex justify-between">
                    <span>
                      {fmtDate(a.date)}
                      {a.note ? ` · ${a.note}` : ""}
                    </span>
                    <span className="tabular-nums">{inr(a.amount)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-between border-t border-border pt-2 text-base font-bold text-primary">
            <span>Net Weekly Payable</span>
            <span className="tabular-nums">{inr(calc.netPayable)}</span>
          </div>
          {calc.shortfall > 0 && (
            <p className="rounded-md bg-danger-soft p-2 text-xs text-destructive">
              Deductions exceed weekly earnings by {inr(calc.shortfall)}.
            </p>
          )}
        </div>

        <DialogFooter className="gap-2 sm:gap-2">
          {!saved && (
            <Button type="button" disabled={busy} onClick={() => onSave(row)}>
              <Save className="size-4" />
              Save Record
            </Button>
          )}
          {row.status !== "paid" && (
            <Button type="button" disabled={busy} onClick={() => onMarkPaid(row)}>
              <CheckCircle2 className="size-4" />
              Mark as Paid
            </Button>
          )}
          {saved && row.status === "paid" && (
            <Button type="button" variant="outline" disabled={busy} onClick={() => onEditDate(row)}>
              Edit Payment Date
            </Button>
          )}
          <Button type="button" variant="outline" onClick={() => onPrint(row)}>
            <Printer className="size-4" />
            Print Payslip
          </Button>
          {saved && (
            <Button type="button" variant="outline" disabled={busy} onClick={() => onUndo(row)}>
              <RotateCcw className="size-4" />
              Remove
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
