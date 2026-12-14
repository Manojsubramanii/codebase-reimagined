import { createFileRoute } from "@tanstack/react-router";
import { History } from "lucide-react";
import { useMemo, useState } from "react";
import { PageHeader, EmptyState } from "@/components/AppShell";
import { Pill, Sel, pageHead } from "@/components/ui-bits";
import { Input } from "@/components/ui/input";
import { useCollection } from "@/lib/useCollection";
import { fmtDate, fmtMonth, inr } from "@/lib/calc";

export const Route = createFileRoute("/_app/history")({
  head: pageHead("Payment History", "All salary and wage payments made at Maayon."),
  component: HistoryPage,
});

type Employee = { id: string; name: string };
type Payroll = {
  id: string;
  employeeId: string;
  status: string;
  month: string;
  paidOn?: string;
  netSalary: number;
};
type Wage = {
  id: string;
  employeeId: string;
  amount: number;
  date?: string;
  days?: number; // daily wage
  weekStart?: string;
  weekEnd?: string; // weekly wage
};
type Advance = {
  id: string;
  employeeId: string;
  date: string;
  amount: number;
  deductedInPayrollId?: string | null;
};
type Row = { id: string; emp: string; date: string; kind: string; note: string; amount: number };

function HistoryPage() {
  const employees = useCollection<Employee>("employees");
  const payroll = useCollection<Payroll>("payroll");
  const wages = useCollection<Wage>("wages");
  const advances = useCollection<Advance>("advances");

  const [emp, setEmp] = useState("");
  const [month, setMonth] = useState("");

  const loading = [employees, payroll, wages, advances].some((c) => c.loading);
  // Payroll is owner-only in your rules, so managers get permission-denied here
  const payrollDenied = payroll.error?.code === "permission-denied";

  const names = useMemo(() => new Map(employees.data.map((e) => [e.id, e.name])), [employees.data]);
  const sortedEmployees = useMemo(
    () => [...employees.data].sort((a, b) => a.name.localeCompare(b.name)),
    [employees.data],
  );

  const rows = useMemo(() => {
    const all: Row[] = [
      ...payroll.data
        .filter((p) => p.status === "paid")
        .map((p) => ({
          id: p.id,
          emp: p.employeeId,
          date: p.paidOn ?? p.month + "-01",
          kind: "Salary",
          note: fmtMonth(p.month),
          amount: p.netSalary,
        })),
      ...wages.data.map((w) =>
        w.weekEnd
          ? {
              id: w.id,
              emp: w.employeeId,
              date: w.weekEnd,
              kind: "Weekly wage",
              note: w.weekStart ? `Week of ${fmtDate(w.weekStart)}` : "Week",
              amount: w.amount,
            }
          : {
              id: w.id,
              emp: w.employeeId,
              date: w.date ?? "",
              kind: "Daily wage",
              note: `${w.days ?? 1} day`,
              amount: w.amount,
            },
      ),
      ...advances.data.map((a) => ({
        id: a.id,
        emp: a.employeeId,
        date: a.date,
        kind: "Advance",
        note: a.deductedInPayrollId ? "Deducted" : "Pending",
        amount: a.amount,
      })),
    ];
    return all
      .filter((r) => (!emp || r.emp === emp) && (!month || r.date.startsWith(month)))
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [payroll.data, wages.data, advances.data, emp, month]);

  const total = rows.reduce((t, r) => t + r.amount, 0);

  return (
    <>
      <PageHeader title="Payment History" subtitle={`${rows.length} payments · ${inr(total)}`} />
      <div className="mb-4 grid grid-cols-2 gap-2 md:flex">
        <Sel value={emp} onChange={setEmp}>
          <option value="">All employees</option>
          {sortedEmployees.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}
            </option>
          ))}
        </Sel>
        <Input
          type="month"
          value={month}
          onChange={(e) => setMonth(e.target.value)}
          className="h-12 bg-card"
        />
      </div>

      {payrollDenied && (
        <p className="mb-3 text-xs text-muted-foreground">
          Salary payments are hidden because they're visible to owners only.
        </p>
      )}

      {loading ? (
        <EmptyState icon={History} title="Loading…" />
      ) : rows.length === 0 ? (
        <EmptyState icon={History} title="No payments found" />
      ) : (
        <div className="space-y-2">
          {rows.map((r) => (
            <div
              key={`${r.kind}-${r.id}`}
              className="flex items-center gap-3 rounded-xl border border-border bg-card p-3"
            >
              <div className="flex-1 min-w-0">
                <div className="font-medium truncate">{names.get(r.emp) ?? "Unknown"}</div>
                <div className="text-xs text-muted-foreground">
                  {fmtDate(r.date)} · {r.note}
                </div>
              </div>
              <Pill tone={r.kind === "Advance" ? "warn" : "ok"}>{r.kind}</Pill>
              <div className="font-semibold w-24 text-right">{inr(r.amount)}</div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
