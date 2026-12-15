import { createFileRoute } from "@tanstack/react-router";
import { CalendarDays, History, Pencil, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { PageHeader, EmptyState } from "@/components/AppShell";
import { Pill, Sel, pageHead } from "@/components/ui-bits";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useCollection } from "@/lib/useCollection";
import { fmtDate, fmtMonth, inr, round2 } from "@/lib/calc";
import { removeAdvance, updateAdvanceDate } from "@/services/advanceService";
import {
  payrollError,
  undoPayroll,
  updatePaymentDate,
  type AdvanceLine,
  type EmergencyLine,
  type LeaveLine,
  type PayrollRecord,
} from "@/services/payrollService";
import {
  deleteWageRecord,
  isWagePaidRecord,
  isWeeklyWageRecord,
  updateWagePaymentDate,
  wageDisplayDate,
} from "@/services/wageService";

export const Route = createFileRoute("/_app/history")({
  head: pageHead("Payment History", "All salary and wage payments made at Maayon."),
  component: HistoryPage,
});

type Employee = { id: string; name: string };
type PayrollDoc = {
  id: string;
  employeeId: string;
  employeeName?: string;
  role?: string;
  status: string;
  month: string;
  recordKind?: string;
  startDate?: string;
  endDate?: string;
  paidOn?: string | null;
  baseSalary?: number;
  eligibleDays?: number;
  eligibleBase?: number;
  incentive?: number;
  pf?: number;
  fullLeave?: number;
  halfLeave?: number;
  leaveDeduction?: number;
  previousDeduction?: number;
  emergencyDeduction?: number;
  netSalary: number;
  carryIn?: number;
  shortfall?: number;
  advanceLines?: AdvanceLine[];
  emergencyLines?: EmergencyLine[];
  leaveLines?: LeaveLine[];
  startedWeeks?: number[];
  paidWeeks?: number[];
  savedOn?: string;
};
type WageDoc = {
  id: string;
  employeeId: string;
  type?: string;
  paid?: boolean;
  status?: string;
  amount: number;
  date?: string;
  paidDate?: string;
  period?: string;
  days?: number;
  weekStart?: string;
  weekEnd?: string;
};
type AdvanceDoc = {
  id: string;
  employeeId: string;
  date: string;
  amount: number;
  note?: string;
  deducted?: boolean;
  deductedInPayrollId?: string | null;
};

type PaymentKind = "Salary" | "Weekly wage" | "Daily wage" | "Advance";

type HistoryRow = {
  id: string;
  emp: string;
  date: string;
  kind: PaymentKind;
  note: string;
  amount: number;
  isWeekly?: boolean;
  fromPayrollCollection?: boolean;
  deductedInPayrollId?: string | null;
  payrollDoc?: PayrollRecord;
};

function toPayrollRecord(p: PayrollDoc): PayrollRecord {
  return {
    id: p.id,
    employeeId: p.employeeId,
    employeeName: p.employeeName ?? "",
    role: p.role ?? "",
    month: p.month,
    baseSalary: Number(p.baseSalary ?? 0),
    eligibleDays: Number(p.eligibleDays ?? 0),
    eligibleBase: Number(p.eligibleBase ?? 0),
    incentive: Number(p.incentive ?? 0),
    pf: Number(p.pf ?? 0),
    fullLeave: Number(p.fullLeave ?? 0),
    halfLeave: Number(p.halfLeave ?? 0),
    leaveDeduction: Number(p.leaveDeduction ?? 0),
    previousDeduction: Number(p.previousDeduction ?? 0),
    emergencyDeduction: Number(p.emergencyDeduction ?? 0),
    netSalary: Number(p.netSalary ?? 0),
    carryIn: Number(p.carryIn ?? 0),
    shortfall: Number(p.shortfall ?? 0),
    advanceLines: Array.isArray(p.advanceLines) ? p.advanceLines : [],
    emergencyLines: Array.isArray(p.emergencyLines) ? p.emergencyLines : [],
    leaveLines: Array.isArray(p.leaveLines) ? p.leaveLines : [],
    startedWeeks: Array.isArray(p.startedWeeks) ? p.startedWeeks : [],
    paidWeeks: Array.isArray(p.paidWeeks) ? p.paidWeeks : [],
    status: p.status === "paid" ? "paid" : "published",
    paidOn: p.paidOn ?? null,
    savedOn: p.savedOn ?? "",
  };
}

function HistoryPage() {
  const employees = useCollection<Employee>("employees");
  const payroll = useCollection<PayrollDoc>("payroll");
  const wages = useCollection<WageDoc>("wages");
  const advances = useCollection<AdvanceDoc>("advances");

  const [emp, setEmp] = useState("");
  const [month, setMonth] = useState("");
  const [kindFilter, setKindFilter] = useState<"all" | PaymentKind>("all");

  const [editingRow, setEditingRow] = useState<HistoryRow | null>(null);
  const [editDate, setEditDate] = useState("");
  const [deletingRow, setDeletingRow] = useState<HistoryRow | null>(null);
  const [busy, setBusy] = useState(false);

  const loading = [employees, payroll, wages, advances].some((c) => c.loading);
  // Payroll is owner-only in your rules, so managers get permission-denied here
  const payrollDenied = payroll.error?.code === "permission-denied";

  const names = useMemo(() => new Map(employees.data.map((e) => [e.id, e.name])), [employees.data]);
  const sortedEmployees = useMemo(
    () => [...employees.data].sort((a, b) => a.name.localeCompare(b.name)),
    [employees.data],
  );

  const rows = useMemo(() => {
    const all: HistoryRow[] = [
      ...payroll.data
        .filter((p) => p.status === "paid")
        .map((p) =>
          p.recordKind === "weekly_range"
            ? {
                id: p.id,
                emp: p.employeeId,
                date: p.paidOn || p.endDate || p.startDate || "",
                kind: "Weekly wage" as const,
                note:
                  p.startDate && p.endDate
                    ? `${fmtDate(p.startDate)} – ${fmtDate(p.endDate)}`
                    : "Weekly pay",
                amount: Number(p.netSalary ?? 0),
                isWeekly: true,
                fromPayrollCollection: true,
                payrollDoc: toPayrollRecord(p),
              }
            : {
                id: p.id,
                emp: p.employeeId,
                date: p.paidOn || `${p.month}-01`,
                kind: "Salary" as const,
                note: fmtMonth(p.month),
                amount: Number(p.netSalary ?? 0),
                fromPayrollCollection: true,
                payrollDoc: toPayrollRecord(p),
              },
        ),
      ...wages.data
        .filter((w) => isWagePaidRecord(w))
        .map((w) => {
          const isWeekly = isWeeklyWageRecord(w);
          const d = wageDisplayDate(w);
          return isWeekly
            ? {
                id: w.id,
                emp: w.employeeId,
                date: d,
                kind: "Weekly wage" as const,
                note: w.weekStart
                  ? `Week ${fmtDate(w.weekStart)}${w.weekEnd ? ` – ${fmtDate(w.weekEnd)}` : ""}`
                  : "Weekly wage",
                amount: Number(w.amount ?? 0),
                isWeekly: true,
              }
            : {
                id: w.id,
                emp: w.employeeId,
                date: d,
                kind: "Daily wage" as const,
                note: `${w.days ?? 1} day`,
                amount: Number(w.amount ?? 0),
                isWeekly: false,
              };
        }),
      ...advances.data.map((a) => ({
        id: a.id,
        emp: a.employeeId,
        date: a.date,
        kind: "Advance" as const,
        note: [a.deductedInPayrollId ? "Deducted" : "Pending", a.note].filter(Boolean).join(" · "),
        amount: Number(a.amount ?? 0),
        deductedInPayrollId: a.deductedInPayrollId ?? null,
      })),
    ];
    return all
      .filter(
        (r) =>
          (!emp || r.emp === emp) &&
          (!month || r.date.startsWith(month)) &&
          (kindFilter === "all" || r.kind === kindFilter),
      )
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [payroll.data, wages.data, advances.data, emp, month, kindFilter]);

  const monthGroups = useMemo(() => {
    const map = new Map<string, HistoryRow[]>();
    for (const r of rows) {
      const key = /^\d{4}-\d{2}/.test(r.date) ? r.date.slice(0, 7) : "unknown";
      const arr = map.get(key) ?? [];
      arr.push(r);
      map.set(key, arr);
    }
    return [...map.entries()]
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([monthKey, items]) => ({
        monthKey,
        label: monthKey === "unknown" ? "Unknown Month" : fmtMonth(monthKey),
        items,
        total: round2(items.reduce((sum, x) => sum + x.amount, 0)),
      }));
  }, [rows]);

  const total = round2(rows.reduce((t, r) => t + r.amount, 0));

  const openEditDate = (r: HistoryRow) => {
    setEditingRow(r);
    setEditDate(r.date);
  };

  const handleSaveDate = async () => {
    if (!editingRow || !/^\d{4}-\d{2}-\d{2}$/.test(editDate)) {
      toast.error("Choose a valid payment date.");
      return;
    }
    setBusy(true);
    try {
      if (editingRow.kind === "Salary" || editingRow.fromPayrollCollection) {
        await updatePaymentDate(editingRow.id, editDate);
      } else if (editingRow.kind === "Weekly wage" || editingRow.kind === "Daily wage") {
        await updateWagePaymentDate(editingRow.id, editDate, editingRow.isWeekly === true);
      } else {
        await updateAdvanceDate(editingRow.id, editDate);
      }
      toast.success("Payment date updated.");
      setEditingRow(null);
    } catch (err) {
      toast.error(payrollError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteRow = async () => {
    if (!deletingRow) return;
    setBusy(true);
    try {
      if (
        (deletingRow.kind === "Salary" || deletingRow.fromPayrollCollection) &&
        deletingRow.payrollDoc
      ) {
        await undoPayroll(deletingRow.payrollDoc);
        toast.success(
          deletingRow.kind === "Salary"
            ? "Salary payment deleted and linked deductions restored."
            : "Weekly pay record deleted.",
        );
      } else if (deletingRow.kind === "Weekly wage" || deletingRow.kind === "Daily wage") {
        await deleteWageRecord(deletingRow.id);
        toast.success(`${deletingRow.kind} payment deleted.`);
      } else if (deletingRow.kind === "Advance") {
        if (deletingRow.deductedInPayrollId) {
          toast.error(
            "This advance is already deducted in payroll. Delete that salary payment first.",
          );
          setBusy(false);
          return;
        }
        await removeAdvance(deletingRow.id);
        toast.success("Advance deleted.");
      }
      setDeletingRow(null);
    } catch (err) {
      toast.error(payrollError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader title="Payment History" subtitle={`${rows.length} payments · ${inr(total)}`} />

      <div className="mb-4 grid grid-cols-1 gap-2 sm:grid-cols-3 md:flex md:flex-wrap md:items-center">
        <Sel value={emp} onChange={setEmp}>
          <option value="">All employees</option>
          {sortedEmployees.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}
            </option>
          ))}
        </Sel>

        <Sel value={kindFilter} onChange={(v) => setKindFilter(v as "all" | PaymentKind)}>
          <option value="all">All types</option>
          <option value="Salary">Salary</option>
          <option value="Weekly wage">Weekly wage</option>
          <option value="Daily wage">Daily wage</option>
          <option value="Advance">Advance</option>
        </Sel>

        <div className="flex items-center gap-2">
          <Input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            aria-label="Filter by month"
            className="h-12 bg-card"
          />
          {month && (
            <Button
              variant="outline"
              size="sm"
              className="h-12 bg-card"
              onClick={() => setMonth("")}
            >
              All months
            </Button>
          )}
        </div>
      </div>

      {payrollDenied && (
        <p className="mb-3 text-xs text-muted-foreground">
          Salary payments are hidden because they're visible to owners only.
        </p>
      )}

      {loading ? (
        <EmptyState icon={History} title="Loading…" />
      ) : monthGroups.length === 0 ? (
        <EmptyState icon={History} title="No payments found" />
      ) : (
        <div className="space-y-5">
          {monthGroups.map((group) => (
            <section
              key={group.monthKey}
              className="overflow-hidden rounded-xl border border-border bg-card shadow-card"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/40 px-4 py-3">
                <div className="flex items-center gap-2">
                  <CalendarDays className="size-4 text-primary" />
                  <h2 className="font-bold text-primary">{group.label}</h2>
                  <span className="rounded-md bg-background px-2 py-0.5 text-xs font-medium text-muted-foreground tabular-nums">
                    {group.items.length} {group.items.length === 1 ? "payment" : "payments"}
                  </span>
                </div>
                <div className="text-sm font-bold text-foreground tabular-nums">
                  {inr(group.total)}
                </div>
              </div>

              <div className="divide-y divide-border/70">
                {group.items.map((r) => (
                  <div
                    key={`${r.kind}-${r.id}`}
                    className="flex flex-wrap items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/25"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate font-semibold text-foreground">
                          {names.get(r.emp) ?? "Unknown"}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-950 tabular-nums">
                          <CalendarDays className="size-3 text-amber-700" />
                          {fmtDate(r.date)}
                        </span>
                      </div>
                      <div className="mt-0.5 text-xs text-muted-foreground">{r.note}</div>
                    </div>

                    <Pill tone={r.kind === "Advance" ? "warn" : "ok"}>{r.kind}</Pill>

                    <div className="w-24 text-right font-bold tabular-nums">{inr(r.amount)}</div>

                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-8 bg-background px-2.5 text-xs"
                        onClick={() => openEditDate(r)}
                        aria-label={`Edit date for ${names.get(r.emp) ?? "payment"}`}
                      >
                        <Pencil className="size-3.5" />
                        Date
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="size-8 p-0 text-muted-foreground hover:text-destructive"
                        onClick={() => setDeletingRow(r)}
                        aria-label={`Delete ${r.kind} for ${names.get(r.emp) ?? "payment"}`}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Edit Date Dialog */}
      <Dialog open={editingRow !== null} onOpenChange={(o) => !o && setEditingRow(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Payment Date</DialogTitle>
            <DialogDescription>
              {editingRow
                ? `${names.get(editingRow.emp) ?? "Employee"} · ${editingRow.kind} (${inr(editingRow.amount)})`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="py-2">
            <label className="mb-1.5 block text-xs font-medium text-muted-foreground">
              Payment Date
            </label>
            <Input
              type="date"
              value={editDate}
              onChange={(e) => setEditDate(e.target.value)}
              className="h-11 bg-background"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingRow(null)} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={() => void handleSaveDate()} disabled={busy || !editDate}>
              {busy ? "Saving..." : "Save Date"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog open={deletingRow !== null} onOpenChange={(o) => !o && setDeletingRow(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Payment?</DialogTitle>
            <DialogDescription>
              {deletingRow
                ? `Remove ${deletingRow.kind} of ${inr(deletingRow.amount)} for ${
                    names.get(deletingRow.emp) ?? "this employee"
                  } on ${fmtDate(deletingRow.date)}?`
                : ""}
              {deletingRow?.kind === "Salary"
                ? " Any deducted advances and emergency installments from this salary will be restored."
                : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeletingRow(null)} disabled={busy}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={() => void handleDeleteRow()} disabled={busy}>
              {busy ? "Deleting..." : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
