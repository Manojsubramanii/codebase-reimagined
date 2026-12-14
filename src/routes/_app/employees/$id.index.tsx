import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Pencil,
  Phone,
  Users,
  CalendarCheck,
  Wallet,
  HandCoins,
  LifeBuoy,
  Receipt,
} from "lucide-react";
import { EmptyState } from "@/components/AppShell";
import { EmployeeAvatar } from "@/components/EmployeeAvatar";
import { StatusBadge } from "@/components/employee-bits";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useEmployees } from "@/services/employeeService";
import { useEmergencies } from "@/services/emergencyService";
import { useAdvances } from "@/services/advanceService";
import { addDays } from "@/services/attendanceService";
import {
  useEmployeeAttendance,
  useEmployeePayroll,
  useEmployeeWages,
} from "@/services/employeeHistoryService";
import { emergencyStatus, fmtDate, inr, todayISO } from "@/lib/calc";
import { SALARY_TYPES } from "@/lib/types";

export const Route = createFileRoute("/_app/employees/$id/")({
  head: () => ({
    meta: [
      { title: "Employee Profile – Maayon HR" },
      { name: "description", content: "Maayon employee profile and history." },
      { property: "og:title", content: "Employee Profile – Maayon HR" },
      { property: "og:description", content: "Maayon employee profile and history." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Profile,
});

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-3 border-b border-border last:border-0">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium text-right">{value}</span>
    </div>
  );
}
function Panel({ children }: { children: React.ReactNode }) {
  return <div className="rounded-xl bg-card border border-border p-4 shadow-card">{children}</div>;
}
function List<T>({
  items,
  loading,
  empty,
  icon,
  render,
}: {
  items: T[];
  loading?: boolean;
  empty: string;
  icon: typeof Users;
  render: (t: T) => React.ReactNode;
}) {
  if (loading) return <p className="text-muted-foreground">Loading...</p>;
  if (!items.length) return <EmptyState icon={icon} title={empty} />;
  return (
    <Panel>
      <ul className="divide-y divide-border">{items.map(render)}</ul>
    </Panel>
  );
}

const ATT = { full: "Full Day", half: "Half Day", leave: "Leave" } as const;

function Profile() {
  const { id } = Route.useParams();

  // Everything below is live from Firebase
  const { items, loading, error: empError } = useEmployees();
  const attendance = useEmployeeAttendance(id);
  const wageRecs = useEmployeeWages(id);
  const payroll = useEmployeePayroll(id);
  const advances = useAdvances();
  const emergencies = useEmergencies();

  if (loading) return <p className="text-muted-foreground">Loading...</p>;

  const rec = items.find((r) => r.employee.id === id);
  if (!rec) {
    return (
      <EmptyState
        icon={Users}
        title={empError || "Employee not found"}
        action={
          <Link className="text-primary underline" to="/employees">
            Back to employees
          </Link>
        }
      />
    );
  }

  const e = rec.employee;
  const s = rec.settings;
  const left = !!e.leavingDate && e.leavingDate < todayISO();
  const loadError =
    attendance.error || wageRecs.error || payroll.error || advances.error || emergencies.error;

  const att = [...attendance.records].sort((a, b) => b.date.localeCompare(a.date));

  // The wages collection only stores paid / not paid, so the amount comes from the salary rate
  const wages = wageRecs.records
    .map((w) => ({
      id: w.id,
      kind: w.type === "daily" ? "Daily" : "Weekly",
      when:
        w.type === "daily"
          ? fmtDate(w.period)
          : `${fmtDate(w.period)} – ${fmtDate(addDays(w.period, 6))}`,
      amount: w.type === "daily" ? (s?.dailyRate ?? null) : (s?.weeklyRate ?? null),
      paid: w.paid,
      sort: w.period,
    }))
    .sort((a, b) => b.sort.localeCompare(a.sort));

  // "Previous Amount" is the advances collection
  const prev = advances.records.filter((a) => a.employeeId === id); // already newest first
  const outstandingPrev = prev.filter((p) => !p.deducted).reduce((t, p) => t + p.amount, 0);

  const advs = emergencies.advances.filter((a) => a.employeeId === id);
  const pay = [...payroll.records].sort((a, b) => b.month.localeCompare(a.month));

  return (
    <>
      {loadError && (
        <div className="rounded-xl border border-destructive/40 bg-destructive/10 text-destructive text-sm p-3 mb-4">
          {loadError}
        </div>
      )}

      <div className="rounded-2xl bg-card border border-border p-4 md:p-6 shadow-card flex flex-col sm:flex-row sm:items-center gap-4 mb-4">
        <EmployeeAvatar name={e.name} photo={e.photo} className="size-20 text-2xl" />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-2xl font-bold text-primary">{e.name}</h1>
            <StatusBadge left={left} />
          </div>
          {rec.role && <div className="text-sm text-muted-foreground mt-0.5">{rec.role}</div>}
          <a
            href={`tel:${e.phone}`}
            className="text-muted-foreground flex items-center gap-1.5 mt-1"
          >
            <Phone className="size-4" />
            {e.phone}
          </a>
          {s && <div className="text-sm mt-1">{SALARY_TYPES[s.salaryType]}</div>}
        </div>
        <Button asChild size="lg" variant="outline" className="h-12">
          <Link to="/employees/$id/edit" params={{ id }}>
            <Pencil />
            Edit Details
          </Link>
        </Button>
      </div>

      <Tabs defaultValue="personal">
        <div className="-mx-4 px-4 overflow-x-auto md:mx-0 md:px-0">
          <TabsList className="h-11 bg-beige/60 w-max">
            {(
              [
                ["personal", "Personal"],
                ["salary", "Salary"],
                ["attendance", "Attendance"],
                ["wages", "Wages"],
                ["previous", "Previous Amount"],
                ["emergency", "Emergency"],
                ["payroll", "Monthly Salary"],
              ] as const
            ).map(([v, l]) => (
              <TabsTrigger key={v} value={v} className="px-3">
                {l}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>

        <TabsContent value="personal" className="mt-4">
          <Panel>
            <Row label="Address" value={e.address || "—"} />
            <Row label="Date of Birth" value={fmtDate(e.dob || null)} />
            <Row label="Joining Date" value={fmtDate(e.joiningDate)} />
            <Row
              label="Leaving Date"
              value={e.leavingDate ? fmtDate(e.leavingDate) : "Currently employed"}
            />
          </Panel>
        </TabsContent>

        <TabsContent value="salary" className="mt-4">
          <Panel>
            {s ? (
              <>
                <Row label="Salary Type" value={SALARY_TYPES[s.salaryType]} />
                {s.monthlyBase != null && (
                  <Row label="Monthly Base Salary" value={inr(s.monthlyBase)} />
                )}
                {s.monthlyBase != null && (
                  <Row
                    label="PF Amount"
                    value={s.pfApplicable ? inr(s.pfAmount ?? 0) : "Not applicable"}
                  />
                )}
                {s.dailyRate != null && <Row label="Daily Wage Rate" value={inr(s.dailyRate)} />}
                {s.weeklyRate != null && <Row label="Weekly Wage Rate" value={inr(s.weeklyRate)} />}
                <Row label="Advance Limit" value={inr(s.advanceLimit)} />
                <Row
                  label="Outstanding Previous Amount"
                  value={advances.loading ? "Loading..." : inr(outstandingPrev)}
                />
                <Row
                  label="Remaining Permitted Limit"
                  value={
                    advances.loading
                      ? "Loading..."
                      : inr(Math.max(0, s.advanceLimit - outstandingPrev))
                  }
                />
              </>
            ) : (
              <p className="text-muted-foreground">No salary details set.</p>
            )}
          </Panel>
        </TabsContent>

        <TabsContent value="attendance" className="mt-4">
          <List
            items={att}
            loading={attendance.loading}
            icon={CalendarCheck}
            empty="No attendance recorded yet"
            render={(a) => (
              <li key={a.id} className="py-3 flex justify-between">
                <span>{fmtDate(a.date)}</span>
                <span className="font-medium">{ATT[a.status]}</span>
              </li>
            )}
          />
        </TabsContent>
        <TabsContent value="wages" className="mt-4">
          <List
            items={wages}
            loading={wageRecs.loading}
            icon={Wallet}
            empty="No daily or weekly wage records"
            render={(w) => (
              <li key={w.id} className="py-3 flex justify-between gap-3">
                <div>
                  <div className="font-medium">{w.kind} wage</div>
                  <div className="text-xs text-muted-foreground">{w.when}</div>
                </div>
                <div className="text-right">
                  <div className="font-semibold">{w.amount != null ? inr(w.amount) : "—"}</div>
                  <div className={`text-xs ${w.paid ? "text-success" : "text-warning"}`}>
                    {w.paid ? "Paid" : "Not paid"}
                  </div>
                </div>
              </li>
            )}
          />
        </TabsContent>
        <TabsContent value="previous" className="mt-4">
          <List
            items={prev}
            loading={advances.loading}
            icon={HandCoins}
            empty="No previous amount taken"
            render={(p) => (
              <li key={p.id} className="py-3 flex justify-between">
                <span>{fmtDate(p.date)}</span>
                <span className="text-right">
                  <span className="font-semibold">{inr(p.amount)}</span>
                  <span className="block text-xs text-muted-foreground">
                    {p.deducted ? "Deducted" : "Outstanding"}
                  </span>
                </span>
              </li>
            )}
          />
        </TabsContent>
        <TabsContent value="emergency" className="mt-4">
          <List
            items={advs}
            loading={emergencies.loading}
            icon={LifeBuoy}
            empty="No emergency repayment"
            render={(a) => {
              const st = emergencyStatus(a, emergencies.repayments);
              return (
                <li key={a.id} className="py-3 space-y-1">
                  <div className="flex justify-between">
                    <span className="font-semibold">{inr(a.amount)}</span>
                    <span
                      className={
                        st.status === "Active"
                          ? "text-warning font-medium"
                          : "text-success font-medium"
                      }
                    >
                      {st.status}
                    </span>
                  </div>
                  <div className="text-sm text-muted-foreground">
                    {inr(a.monthlyRepayment)}/month · {a.durationMonths} months · from{" "}
                    {a.startMonth}
                  </div>
                  <div className="text-sm">
                    Repaid {inr(st.repaid)} · Outstanding <b>{inr(st.outstanding)}</b>
                  </div>
                </li>
              );
            }}
          />
        </TabsContent>
        <TabsContent value="payroll" className="mt-4">
          <List
            items={pay}
            loading={payroll.loading}
            icon={Receipt}
            empty="No monthly salary records yet"
            render={(p) => (
              <li key={p.id} className="py-3 flex justify-between">
                <span>{p.month}</span>
                <span className="text-right">
                  <span className="font-semibold">{inr(p.netSalary)}</span>
                  <span className="block text-xs capitalize text-muted-foreground">{p.status}</span>
                </span>
              </li>
            )}
          />
        </TabsContent>
      </Tabs>
    </>
  );
}
