import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
  type Timestamp,
} from "firebase/firestore";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Users,
  UserCheck,
  CalendarX,
  Receipt,
  Wallet,
  HandCoins,
  Clock,
  UserPlus,
  CalendarCheck,
  Activity,
  AlertTriangle,
} from "lucide-react";
import { PageHeader, EmptyState } from "@/components/AppShell";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { db } from "@/lib/firebase";
import { useAuth } from "@/lib/useAuth";
import { useCollection } from "@/lib/useCollection";
import { useEmployees } from "@/services/employeeService";
import { useEmergencies } from "@/services/emergencyService";
import { useAttendance } from "@/services/attendanceService";
import { isWagePaidRecord, isWeeklyWageRecord, wageDisplayDate } from "@/services/wageService";
import {
  emergencyStatus,
  findUnmarkedAttendance,
  fmtDate,
  inr,
  isEmployedOn,
  round2,
  thisMonth,
  todayISO,
  weekStart,
  workingDatesInWeek,
} from "@/lib/calc";
import { SALARY_TYPE_SHORT, type SalaryType } from "@/lib/types";

export const Route = createFileRoute("/_app/dashboard")({
  head: () => ({
    meta: [
      { title: "Dashboard – Maayon HR" },
      { name: "description", content: "Owner overview of Maayon employees, attendance and pay." },
      { property: "og:title", content: "Dashboard – Maayon HR" },
      { property: "og:description", content: "Owner overview of Maayon HR." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Dashboard,
});

const COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
];

type Payroll = {
  id: string;
  employeeId: string;
  month: string;
  status: string;
  netSalary: number;
  recordKind?: string;
};
type Wage = {
  id: string;
  amount: number;
  type?: string;
  paid?: boolean;
  date?: string;
  paidDate?: string;
  weekEnd?: string;
  status?: string;
};
type Advance = { id: string; amount: number; deductedInPayrollId?: string | null };
type Att = { id: string; employeeId: string; date: string; status?: string; type?: string };
type Log = {
  id: string;
  action: string;
  detail?: string;
  userName?: string;
  createdAt?: Timestamp | null;
};

// Attendance is saved as status "leave" / half day / present. Be tolerant of the exact wording.
const kindOf = (a: Att): "full" | "half" | "leave" => {
  const v = String(a.status ?? a.type ?? "").toLowerCase();
  if (v.includes("half")) return "half";
  if (v.includes("leave") || v === "absent") return "leave";
  return "full";
};

/** Latest activity entries (the rules allow the owner only). */
function useRecentLogs(enabled: boolean) {
  const [logs, setLogs] = useState<Log[]>([]);
  useEffect(() => {
    if (!enabled) return;
    return onSnapshot(
      query(collection(db, "auditLogs"), orderBy("createdAt", "desc"), limit(6)),
      (snap) => setLogs(snap.docs.map((d) => ({ ...d.data(), id: d.id }) as Log)),
      (err) => console.error("Audit log:", err),
    );
  }, [enabled]);
  return logs;
}

function Stat({
  icon: Icon,
  label,
  value,
  hint,
}: {
  icon: typeof Users;
  label: string;
  value: string | number;
  hint?: string;
}) {
  return (
    <div className="rounded-xl bg-card border border-border p-4 shadow-card">
      <div className="flex items-center gap-2 text-muted-foreground text-sm">
        <Icon className="size-4 text-olive" />
        {label}
      </div>
      <div className="mt-2 text-2xl font-bold">{value}</div>
      {hint && <div className="text-xs text-muted-foreground mt-1">{hint}</div>}
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl bg-card border border-border p-4 shadow-card">
      <h2 className="text-lg font-semibold mb-3">{title}</h2>
      {children}
    </section>
  );
}

function Dashboard() {
  const { role, ready } = useAuth();
  const isOwner = role === "owner";

  const [month, setMonth] = useState(thisMonth());
  const today = todayISO();
  const mon = weekStart(today);

  const emps = useEmployees();
  const emg = useEmergencies();
  const payroll = useCollection<Payroll>("payroll");
  const wages = useCollection<Wage>("wages");
  const advances = useCollection<Advance>("advances");
  const weekAtt = useAttendance(mon, today);
  const logs = useRecentLogs(ready && isOwner);

  // Payroll is owner-only in the rules, so other roles get permission-denied
  const payrollDenied = payroll.error?.code === "permission-denied";
  const money = (n: number) => (payrollDenied ? "—" : inr(n));

  const s = useMemo(() => {
    const employees = emps.items.map((r) => r.employee);
    const employed = new Set(
      employees.filter((e) => isEmployedOn(e.joiningDate, e.leavingDate, today)).map((e) => e.id),
    );

    const todays = weekAtt.records.filter((a) => a.date === today && employed.has(a.employeeId));
    let full = 0,
      half = 0,
      leave = 0;
    for (const a of todays) {
      const k = kindOf(a);
      if (k === "half") half++;
      else if (k === "leave") leave++;
      else full++;
    }

    const weekDates = workingDatesInWeek(mon).filter((d) => d <= today);
    const unmarkedSummary = findUnmarkedAttendance({
      employees: employees.map((e) => ({
        id: e.id,
        name: e.name,
        joiningDate: e.joiningDate,
        leavingDate: e.leavingDate,
      })),
      records: weekAtt.records.map((r) => ({ employeeId: r.employeeId, date: r.date })),
      dates: weekDates,
    });

    const monthPayroll = payroll.data.filter((p) => p.month === month && p.status !== "draft");
    const calculated = monthPayroll.reduce((t, p) => t + p.netSalary, 0);
    const paid = monthPayroll
      .filter((p) => p.status === "paid")
      .reduce((t, p) => t + p.netSalary, 0);
    const daily = wages.data
      .filter(
        (w) =>
          isWagePaidRecord(w) && !isWeeklyWageRecord(w) && wageDisplayDate(w).startsWith(month),
      )
      .reduce((t, w) => t + Number(w.amount ?? 0), 0);
    const outstanding = advances.data
      .filter((a) => !a.deductedInPayrollId)
      .reduce((t, a) => t + a.amount, 0);
    const emergencyOwed = round2(
      emg.advances.reduce(
        (t, a) => t + Math.max(0, emergencyStatus(a, emg.repayments).outstanding),
        0,
      ),
    );
    const pending = payroll.data.filter(
      (p) => p.status === "published" && p.recordKind !== "weekly_range",
    ).length;
    const left = employees.filter((e) => e.leavingDate && e.leavingDate < today).length;

    const months: { month: string; calculated: number; paid: number }[] = [];
    const [y = 2026, m = 1] = month.split("-").map(Number);
    for (let i = 5; i >= 0; i--) {
      const d = new Date(y, m - 1 - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const rows = payroll.data.filter((p) => p.month === key && p.status !== "draft");
      months.push({
        month: d.toLocaleDateString("en-IN", { month: "short" }),
        calculated: rows.reduce((t, p) => t + p.netSalary, 0),
        paid: rows.filter((p) => p.status === "paid").reduce((t, p) => t + p.netSalary, 0),
      });
    }

    const types = (Object.keys(SALARY_TYPE_SHORT) as SalaryType[])
      .map((t) => ({
        name: SALARY_TYPE_SHORT[t],
        value: emps.items.filter((r) => r.settings?.salaryType === t && employed.has(r.employee.id))
          .length,
      }))
      .filter((t) => t.value > 0);

    const attendanceBars = [
      { name: "Full Day", value: full },
      { name: "Half Day", value: half },
      { name: "Leave", value: leave },
      { name: "Not marked", value: Math.max(0, employed.size - todays.length) },
    ];

    return {
      total: employees.length,
      full,
      half,
      leave,
      calculated,
      paid,
      daily,
      outstanding,
      emergencyOwed,
      pending,
      left,
      months,
      types,
      attendance: attendanceBars,
      employedCount: employed.size,
      unmarkedSummary,
    };
  }, [
    emps.items,
    weekAtt.records,
    payroll.data,
    wages.data,
    advances.data,
    emg.advances,
    emg.repayments,
    month,
    mon,
    today,
  ]);

  if (!ready || emps.loading)
    return <p className="py-8 text-center text-muted-foreground">Loading…</p>;

  if (emps.items.length === 0)
    return (
      <>
        <PageHeader title="Dashboard" subtitle="Welcome to Maayon HR" />
        {emps.error && <p className="mb-3 text-sm text-destructive">{emps.error}</p>}
        <EmptyState
          icon={Users}
          title="No employees yet"
          text="Add your first employee to start tracking attendance and salary."
          action={
            <Button asChild size="lg">
              <Link to="/employees/new">
                <UserPlus />
                Add Employee
              </Link>
            </Button>
          }
        />
      </>
    );

  const hasPayroll = s.months.some((m) => m.calculated > 0);

  return (
    <>
      <PageHeader
        title="Dashboard"
        subtitle={new Date().toLocaleDateString("en-IN", {
          weekday: "long",
          day: "numeric",
          month: "long",
        })}
        action={
          <div className="flex items-center gap-2">
            <span className="text-sm text-muted-foreground">Month</span>
            <Input
              type="month"
              value={month}
              onChange={(e) => e.target.value && setMonth(e.target.value)}
              className="h-10 w-40 bg-card"
            />
          </div>
        }
      />

      {payrollDenied && (
        <p className="mb-3 text-xs text-muted-foreground">
          Salary figures are visible to owners only.
        </p>
      )}

      {s.unmarkedSummary.length > 0 && (
        <div
          role="alert"
          className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-amber-950 shadow-card"
        >
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <AlertTriangle className="size-4 shrink-0 text-amber-700" />
              <span>Unmarked Attendance Notification</span>
            </div>
            <div className="space-y-0.5 text-xs text-amber-900">
              {s.unmarkedSummary.map((item) => (
                <p key={item.date}>
                  <b>{item.date === today ? "Today" : fmtDate(item.date)}:</b>{" "}
                  {item.unmarked.length} staff unmarked (
                  {item.unmarked
                    .slice(0, 4)
                    .map((u) => u.name)
                    .join(", ")}
                  {item.unmarked.length > 4 ? ` +${item.unmarked.length - 4} more` : ""})
                </p>
              ))}
            </div>
          </div>
          <Button asChild size="sm" className="shrink-0">
            <Link to="/mark-attendance">
              <CalendarCheck className="size-4" />
              Mark Attendance
            </Link>
          </Button>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat
          icon={Users}
          label="Total Employees"
          value={s.total}
          hint={`All records · ${s.employedCount} working, ${s.left} left`}
        />
        <Stat
          icon={UserCheck}
          label="Present Today"
          value={s.full + s.half}
          hint={`${s.full} full · ${s.half} half day`}
        />
        <Stat icon={CalendarX} label="On Leave Today" value={s.leave} />
        <Stat
          icon={Clock}
          label="Pending Salary Payments"
          value={payrollDenied ? "—" : s.pending}
          hint="Published, not paid"
        />
        <Stat
          icon={Receipt}
          label="Monthly Salary Expenditure"
          value={money(s.calculated)}
          hint={`Calculated · Paid ${money(s.paid)}`}
        />
        <Stat
          icon={Wallet}
          label="Daily Wage Expenditure"
          value={inr(s.daily)}
          hint="Paid this month"
        />
        <Stat
          icon={HandCoins}
          label="Outstanding Advances"
          value={inr(s.outstanding)}
          hint="Previous amount balance"
        />
        <Stat
          icon={AlertTriangle}
          label="Emergency Still Owed"
          value={inr(s.emergencyOwed)}
          hint="All time, all employees"
        />
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mt-5">
        <Button asChild size="lg" className="h-12">
          <Link to="/employees/new">
            <UserPlus />
            Add Employee
          </Link>
        </Button>
        <Button asChild size="lg" variant="outline" className="h-12 bg-card">
          <Link to="/employees">
            <Users />
            View Employees
          </Link>
        </Button>
        <Button asChild size="lg" variant="outline" className="h-12 bg-card">
          <Link to="/mark-attendance">
            <CalendarCheck />
            Attendance
          </Link>
        </Button>
        <Button asChild size="lg" variant="outline" className="h-12 bg-card">
          <Link to="/payroll">
            <Receipt />
            Payroll
          </Link>
        </Button>
      </div>

      <div className="grid lg:grid-cols-2 gap-4 mt-5">
        <Card title="Monthly Salary Expenditure">
          {hasPayroll ? (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={s.months}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="month" fontSize={12} />
                <YAxis fontSize={12} width={50} />
                <Tooltip formatter={(v: number) => inr(v)} />
                <Bar dataKey="calculated" name="Calculated" fill="var(--chart-3)" radius={4} />
                <Bar dataKey="paid" name="Paid" fill="var(--chart-1)" radius={4} />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <EmptyState
              icon={Receipt}
              title={payrollDenied ? "Visible to the owner only" : "No payroll published yet"}
            />
          )}
        </Card>
        <Card title="Today's Attendance">
          {s.attendance.slice(0, 3).some((a) => a.value > 0) ? (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={s.attendance}>
                <XAxis dataKey="name" fontSize={12} />
                <YAxis allowDecimals={false} fontSize={12} width={30} />
                <Tooltip />
                <Bar dataKey="value" name="Employees" radius={4}>
                  {s.attendance.map((_, i) => (
                    <Cell key={i} fill={COLORS[i]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <EmptyState
              icon={CalendarCheck}
              title="No attendance marked today"
              text={`${s.employedCount} working employees not marked yet.`}
            />
          )}
        </Card>
        <Card title="Salary Type Distribution">
          {s.types.length ? (
            <div className="flex flex-col sm:flex-row items-center gap-4">
              <ResponsiveContainer width="100%" height={200}>
                <PieChart>
                  <Pie
                    data={s.types}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={50}
                    outerRadius={80}
                  >
                    {s.types.map((_, i) => (
                      <Cell key={i} fill={COLORS[i]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
              <ul className="text-sm space-y-1.5 w-full">
                {s.types.map((t, i) => (
                  <li key={t.name} className="flex items-center gap-2">
                    <span className="size-3 rounded-sm" style={{ background: COLORS[i] }} />
                    {t.name}
                    <span className="ml-auto font-semibold">{t.value}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <EmptyState icon={Users} title="No working employees" />
          )}
        </Card>
        <Card title="Recent Activities">
          {!isOwner ? (
            <EmptyState icon={Activity} title="Visible to the owner only" />
          ) : logs.length ? (
            <ul className="divide-y divide-border">
              {logs.map((l) => (
                <li key={l.id} className="py-2.5 flex gap-3">
                  <Activity className="size-4 mt-0.5 text-olive shrink-0" />
                  <div className="min-w-0">
                    <div className="text-sm font-medium">{l.action}</div>
                    <div className="text-xs text-muted-foreground truncate">
                      {[
                        l.detail,
                        l.userName,
                        l.createdAt
                          ? l.createdAt
                              .toDate()
                              .toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })
                          : "just now",
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon={Activity} title="No activity yet" />
          )}
        </Card>
      </div>
    </>
  );
}
