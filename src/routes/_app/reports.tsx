import { createFileRoute } from "@tanstack/react-router";
import { Download } from "lucide-react";
import { useMemo, useState } from "react";
import { PageHeader } from "@/components/AppShell";
import { Panel, Row, Sel, downloadFile, pageHead } from "@/components/ui-bits";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useCollection } from "@/lib/useCollection";
import {
  emergencyStatus,
  fmtDate,
  fmtMonth,
  inr,
  leaveCounts,
  round2,
  thisMonth,
} from "@/lib/calc";

export const Route = createFileRoute("/_app/reports")({
  head: pageHead("Reports", "Monthly attendance and pay reports for Maayon."),
  component: ReportsPage,
});

// Loose types for records whose real shape lives in calc.ts. Swap in your own types if you have them.
type Loose = { id: string; employeeId: string } & Record<string, unknown>;
type Employee = { id: string; name: string; joinDate?: string; exitDate?: string | null };
type Payroll = {
  id: string;
  employeeId: string;
  month: string;
  status: string;
  netSalary: number;
  paidOn?: string;
};
type Wage = {
  id: string;
  employeeId: string;
  amount: number;
  date?: string;
  days?: number;
  weekStart?: string;
  weekEnd?: string;
};
type Advance = { id: string; employeeId: string; date: string; amount: number };

const sum = (xs: number[]) => round2(xs.reduce((a, b) => a + b, 0));
const isActiveIn = (e: Employee, month: string) =>
  (!e.joinDate || e.joinDate.slice(0, 7) <= month) &&
  (!e.exitDate || e.exitDate.slice(0, 7) >= month);

function ReportsPage() {
  const employees = useCollection<Employee>("employees");
  const payroll = useCollection<Payroll>("payroll");
  const wages = useCollection<Wage>("wages");
  const advances = useCollection<Advance>("advances");
  const attendance = useCollection<Loose>("attendance");
  const emergencyAdvances = useCollection<Loose>("emergencyAdvances");
  const emergencyRepayments = useCollection<Loose>("emergencyRepayments");

  const [month, setMonth] = useState(thisMonth());
  const [empId, setEmpId] = useState(""); // "" = all employees

  const loading = [
    employees,
    payroll,
    wages,
    advances,
    attendance,
    emergencyAdvances,
    emergencyRepayments,
  ].some((c) => c.loading);
  const payrollDenied = payroll.error?.code === "permission-denied"; // payroll is owner-only
  const money = (n: number) => (payrollDenied ? "—" : inr(n));

  const sortedEmployees = useMemo(
    () => [...employees.data].sort((a, b) => a.name.localeCompare(b.name)),
    [employees.data],
  );

  const inMonth = (d?: string) => !!d && d.startsWith(month);
  const dailyOf = (w: Wage) => !w.weekEnd;

  // ---------- Per-employee stats (used by both views) ----------
  const stats = useMemo(() => {
    return sortedEmployees.map((e) => {
      const lc = leaveCounts(
        attendance.data as unknown as Parameters<typeof leaveCounts>[0],
        e.id,
        month,
      );
      const p = payroll.data.find((x) => x.employeeId === e.id && x.month === month);
      const daily = sum(
        wages.data
          .filter((w) => w.employeeId === e.id && dailyOf(w) && inMonth(w.date))
          .map((w) => w.amount),
      );
      const weekly = sum(
        wages.data
          .filter((w) => w.employeeId === e.id && !dailyOf(w) && inMonth(w.weekEnd))
          .map((w) => w.amount),
      );
      const adv = sum(
        advances.data.filter((a) => a.employeeId === e.id && inMonth(a.date)).map((a) => a.amount),
      );
      const paidSalary = p?.status === "paid" ? p.netSalary : 0;
      const owed = sum(
        emergencyAdvances.data
          .filter((a) => a.employeeId === e.id)
          .map(
            (a) =>
              emergencyStatus(
                a as unknown as Parameters<typeof emergencyStatus>[0],
                emergencyRepayments.data as unknown as Parameters<typeof emergencyStatus>[1],
              ).outstanding,
          ),
      );
      return {
        emp: e,
        ...lc,
        net: p?.netSalary ?? 0,
        status: p?.status ?? "—",
        paidSalary,
        daily,
        weekly,
        adv,
        owed,
        wages: round2(daily + weekly),
        totalPaid: round2(paidSalary + daily + weekly + adv),
      };
    });
  }, [
    sortedEmployees,
    attendance.data,
    payroll.data,
    wages.data,
    advances.data,
    emergencyAdvances.data,
    emergencyRepayments.data,
    month,
  ]);

  // ---------- Overall totals ----------
  const monthPayroll = payroll.data.filter((p) => p.month === month);
  const paidSalaries = sum(monthPayroll.filter((p) => p.status === "paid").map((p) => p.netSalary));
  const daily = sum(wages.data.filter((w) => dailyOf(w) && inMonth(w.date)).map((w) => w.amount));
  const weekly = sum(
    wages.data.filter((w) => !dailyOf(w) && inMonth(w.weekEnd)).map((w) => w.amount),
  );
  const adv = sum(advances.data.filter((a) => inMonth(a.date)).map((a) => a.amount));
  const outstanding = sum(
    emergencyAdvances.data.map(
      (a) =>
        emergencyStatus(
          a as unknown as Parameters<typeof emergencyStatus>[0],
          emergencyRepayments.data as unknown as Parameters<typeof emergencyStatus>[1],
        ).outstanding,
    ),
  );

  const activeStats = stats.filter((s) => isActiveIn(s.emp, month));
  const person = empId ? stats.find((s) => s.emp.id === empId) : undefined;

  // ---------- Per-person payment list ----------
  const txns = useMemo(() => {
    if (!empId) return [];
    return [
      ...payroll.data
        .filter((p) => p.employeeId === empId && p.month === month && p.status === "paid")
        .map((p) => ({
          id: p.id,
          date: p.paidOn ?? p.month + "-01",
          kind: "Salary",
          note: fmtMonth(p.month),
          amount: p.netSalary,
        })),
      ...wages.data
        .filter(
          (w) => w.employeeId === empId && (dailyOf(w) ? inMonth(w.date) : inMonth(w.weekEnd)),
        )
        .map((w) =>
          dailyOf(w)
            ? {
                id: w.id,
                date: w.date ?? "",
                kind: "Daily wage",
                note: `${w.days ?? 1} day`,
                amount: w.amount,
              }
            : {
                id: w.id,
                date: w.weekEnd ?? "",
                kind: "Weekly wage",
                note: w.weekStart ? `Week of ${fmtDate(w.weekStart)}` : "Week",
                amount: w.amount,
              },
        ),
      ...advances.data
        .filter((a) => a.employeeId === empId && inMonth(a.date))
        .map((a) => ({ id: a.id, date: a.date, kind: "Advance", note: "", amount: a.amount })),
    ].sort((a, b) => b.date.localeCompare(a.date));
  }, [empId, payroll.data, wages.data, advances.data, month]);

  // ---------- CSV ----------
  const exportCsv = () => {
    if (person) {
      const head = "Date,Type,Details,Amount";
      const body = txns.map((t) => [t.date, t.kind, `"${t.note}"`, t.amount].join(","));
      downloadFile(
        `maayon-${person.emp.name.replace(/\s+/g, "-")}-${month}.csv`,
        [head, ...body].join("\n"),
      );
      return;
    }
    const head =
      "Employee,Present,Half day,Leave,Net salary,Salary status,Daily wages,Weekly wages,Advances,Total paid out";
    const body = activeStats.map((s) =>
      [
        `"${s.emp.name}"`,
        s.present,
        s.half,
        s.full,
        s.net,
        s.status,
        s.daily,
        s.weekly,
        s.adv,
        s.totalPaid,
      ].join(","),
    );
    downloadFile(`maayon-report-${month}.csv`, [head, ...body].join("\n"));
  };

  return (
    <>
      <PageHeader
        title="Reports"
        subtitle={person ? `${person.emp.name} · ${fmtMonth(month)}` : fmtMonth(month)}
        action={
          <Button variant="outline" className="h-11" onClick={exportCsv}>
            <Download className="size-4" />
            Export CSV
          </Button>
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-2 md:flex">
        <Input
          type="month"
          value={month}
          onChange={(e) => e.target.value && setMonth(e.target.value)}
          className="h-12 bg-card md:w-auto"
        />
        <Sel value={empId} onChange={setEmpId}>
          <option value="">All employees</option>
          {sortedEmployees.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}
            </option>
          ))}
        </Sel>
      </div>

      {payrollDenied && (
        <p className="mb-3 text-xs text-muted-foreground">
          Salary figures are visible to owners only, so salary amounts are hidden and totals below
          leave them out.
        </p>
      )}

      {loading ? (
        <p className="py-8 text-center text-muted-foreground">Loading…</p>
      ) : person ? (
        /* ================= PER PERSON ================= */
        <>
          <Panel title="Attendance" className="mb-4">
            <Row label="Present" value={String(person.present)} />
            <Row label="Half day" value={String(person.half)} />
            <Row label="Leave" value={String(person.full)} />
          </Panel>

          <Panel title="Money summary" className="mb-4">
            <Row label={`Net salary (${person.status})`} value={money(person.net)} />
            <Row label="Salary paid" value={money(person.paidSalary)} />
            <Row label="Daily wages paid" value={inr(person.daily)} />
            <Row label="Weekly wages paid" value={inr(person.weekly)} />
            <Row label="Advances given" value={inr(person.adv)} />
            <Row label="Emergency still owed (all time)" value={inr(person.owed)} />
            <Row label="Total paid out" value={inr(person.totalPaid)} strong />
          </Panel>

          <Panel title="Payments this month">
            {txns.length === 0 ? (
              <p className="py-3 text-center text-sm text-muted-foreground">
                No payments this month
              </p>
            ) : (
              <div className="divide-y divide-border/60">
                {txns.map((t) => (
                  <div key={`${t.kind}-${t.id}`} className="flex items-center gap-3 py-2 text-sm">
                    <div className="flex-1 min-w-0">
                      <div className="font-medium">{t.kind}</div>
                      <div className="text-xs text-muted-foreground">
                        {fmtDate(t.date)}
                        {t.note && ` · ${t.note}`}
                      </div>
                    </div>
                    <div className="font-semibold">{inr(t.amount)}</div>
                  </div>
                ))}
              </div>
            )}
          </Panel>
        </>
      ) : (
        /* ================= OVERALL ================= */
        <>
          <Panel title="Money summary" className="mb-4">
            <Row
              label="Net salaries saved"
              value={money(sum(monthPayroll.map((p) => p.netSalary)))}
            />
            <Row label="Salaries paid" value={money(paidSalaries)} />
            <Row label="Daily wages paid" value={inr(daily)} />
            <Row label="Weekly wages paid" value={inr(weekly)} />
            <Row label="Advances given" value={inr(adv)} />
            <Row label="Emergency still owed (all time)" value={inr(outstanding)} />
            <Row
              label="Total paid out"
              value={inr(round2(paidSalaries + daily + weekly + adv))}
              strong
            />
          </Panel>

          <Panel title="Per employee (tap a name for details)">
            <div className="overflow-x-auto -mx-4 px-4">
              <table className="w-full text-sm min-w-[640px]">
                <thead>
                  <tr className="text-left text-muted-foreground border-b border-border">
                    <th className="py-2">Employee</th>
                    <th>Present</th>
                    <th>Half</th>
                    <th>Leave</th>
                    <th className="text-right">Salary</th>
                    <th className="text-right">Wages</th>
                    <th className="text-right">Advance</th>
                    <th className="text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {activeStats.map((s) => (
                    <tr key={s.emp.id} className="border-b border-border/60">
                      <td className="py-2 font-medium">
                        <button
                          className="text-left underline-offset-2 hover:underline"
                          onClick={() => setEmpId(s.emp.id)}
                        >
                          {s.emp.name}
                        </button>
                      </td>
                      <td>{s.present}</td>
                      <td>{s.half}</td>
                      <td>{s.full}</td>
                      <td className="text-right">{money(s.net)}</td>
                      <td className="text-right">{inr(s.wages)}</td>
                      <td className="text-right">{inr(s.adv)}</td>
                      <td className="text-right font-semibold">{inr(s.totalPaid)}</td>
                    </tr>
                  ))}
                  {activeStats.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-4 text-center text-muted-foreground">
                        No employees this month
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Panel>
        </>
      )}
    </>
  );
}
