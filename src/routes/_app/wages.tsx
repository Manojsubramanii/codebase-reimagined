import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Search, Wallet } from "lucide-react";
import { PageHeader, EmptyState } from "@/components/AppShell";
import { Panel, Pill, pageHead } from "@/components/ui-bits";
import { Input } from "@/components/ui/input";
import { computeDailyWage, computeWeeklyWage, fmtDate, inr, saturdayOfWeek } from "@/lib/calc";
import { cn } from "@/lib/utils";
import { useEmployees } from "@/services/employeeService";
import { useAttendance, type AttStatus } from "@/services/attendanceService";
import { useWages } from "@/services/wageService";

export const Route = createFileRoute("/_app/wages")({
  head: pageHead("Wage Management", "See who has received daily and weekly wages."),
  component: WagesPage,
});

// ---------- date helpers (local time, so the day is right in India) ----------
function toISO(d: Date) {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}
function parse(iso: string) {
  const [y = 2026, m = 1, d = 1] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}
const todayISO = () => toISO(new Date());
// Working weeks run Monday to Saturday (6 days, Saturday payday, Sunday holiday)
function mondayOf(iso: string) {
  const d = parse(iso);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return toISO(d);
}

const ATT_LABEL: Record<AttStatus, string> = {
  full: "Full day",
  half: "Half day",
  leave: "Absent (Leave)",
};

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-xl bg-card border border-border p-3 shadow-card">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 text-xl font-bold">{value}</div>
    </div>
  );
}

function WagesPage() {
  const { items, loading: empLoading, error: empError } = useEmployees();
  const [tab, setTab] = useState<"daily" | "weekly">("daily");
  const [date, setDate] = useState(todayISO());
  const [search, setSearch] = useState("");

  const today = todayISO();
  const ws = mondayOf(date);
  const sat = saturdayOfWeek(ws);
  const from = tab === "daily" ? date : ws;
  const to = tab === "daily" ? date : sat;
  const period = tab === "daily" ? date : ws;

  const wages = useWages(period);
  const att = useAttendance(from, to);
  const error = empError || wages.error || att.error;

  const wageMap = useMemo(
    () => new Map(wages.records.filter((r) => r.type === tab).map((r) => [r.employeeId, r])),
    [wages.records, tab],
  );

  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return items
      .filter(({ employee: e, settings: s }) => {
        const rate = tab === "daily" ? s?.dailyRate : s?.weeklyRate;
        if (rate == null) return false;
        return e.joiningDate <= to && (!e.leavingDate || e.leavingDate >= from);
      })
      .filter(
        ({ employee: e, role }) =>
          !term || e.name.toLowerCase().includes(term) || role.toLowerCase().includes(term),
      )
      .sort((a, b) => a.employee.name.localeCompare(b.employee.name))
      .map((rec) => {
        const rate = (tab === "daily" ? rec.settings?.dailyRate : rec.settings?.weeklyRate) ?? 0;
        const mine = att.records.filter((r) => r.employeeId === rec.employee.id);
        const wRec = wageMap.get(rec.employee.id);

        if (tab === "weekly") {
          const wk = computeWeeklyWage({
            weeklyRate: rate,
            joiningDate: rec.employee.joiningDate,
            leavingDate: rec.employee.leavingDate,
            weekStart: ws,
            today,
            records: mine.map((r) => ({ date: r.date, status: r.status })),
          });
          return {
            rec,
            rate,
            payable: wk.payable,
            deduction: wk.deduction,
            workedDays: wk.workedDays,
            absentDays: wk.absentDays,
            halfDays: wk.halfDays,
            unmarkedCount: wk.unmarkedDates.length,
            status: undefined as AttStatus | undefined,
            paid: wRec?.paid,
          };
        }

        const status = mine[0]?.status;
        const dy = computeDailyWage(rate, status);
        return {
          rec,
          rate,
          payable: dy.payable,
          deduction: dy.deduction,
          workedDays: dy.worked,
          absentDays: status === "leave" ? 1 : 0,
          halfDays: status === "half" ? 1 : 0,
          unmarkedCount: dy.unmarked ? 1 : 0,
          status,
          paid: wRec?.paid,
        };
      });
  }, [items, tab, from, to, ws, today, search, att.records, wageMap]);

  const counts = useMemo(() => {
    let paid = 0;
    let notPaid = 0;
    let unmarked = 0;
    rows.forEach((r) => {
      if (r.paid === true) paid++;
      else if (r.paid === false) notPaid++;
      else unmarked++;
    });
    return { paid, notPaid, unmarked };
  }, [rows]);

  return (
    <>
      <PageHeader
        title="Wage Management"
        subtitle="Wages marked by the manager. Weekly wages run Mon–Sat (Saturday payday) with absent deductions."
      />

      <div className="mb-4 grid grid-cols-2 rounded-lg border border-border bg-card p-1">
        {(["daily", "weekly"] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={cn(
              "h-10 rounded-md text-sm font-semibold",
              tab === t ? "bg-primary text-primary-foreground" : "",
            )}
          >
            {t === "daily" ? "Daily wages" : "Weekly wages"}
          </button>
        ))}
      </div>

      <div className="mb-4 grid gap-2 md:grid-cols-[220px_1fr]">
        <Input
          type="date"
          value={date}
          max={todayISO()}
          onChange={(e) => e.target.value && setDate(e.target.value)}
          className="h-12 bg-card"
        />
        <div className="relative">
          <Search className="absolute left-3 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search name or role"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-12 bg-card pl-10"
          />
        </div>
      </div>
      {tab === "weekly" && (
        <p className="-mt-2 mb-4 text-sm text-muted-foreground">
          Week (Mon–Sat): {fmtDate(ws)} – {fmtDate(sat)} · Saturday payday (Sunday holiday)
        </p>
      )}

      {error && (
        <div className="mb-4 rounded-lg bg-danger-soft p-3 text-sm text-destructive">{error}</div>
      )}

      <div className="mb-4 grid grid-cols-3 gap-2">
        <Stat label="Paid" value={counts.paid} />
        <Stat label="Not paid" value={counts.notPaid} />
        <Stat label="Not marked" value={counts.unmarked} />
      </div>

      {empLoading ? (
        <p className="text-muted-foreground">Loading...</p>
      ) : rows.length === 0 ? (
        <EmptyState
          icon={Wallet}
          title={`No ${tab} wage employees`}
          text="Employees with a daily or weekly salary type appear here."
        />
      ) : (
        <div className="space-y-2">
          {rows.map((r) => (
            <Panel key={r.rec.employee.id}>
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate font-semibold">{r.rec.employee.name}</div>
                  <div className="truncate text-xs text-muted-foreground">{r.rec.role || "—"}</div>
                </div>
                <div className="flex items-center gap-1.5">
                  {r.unmarkedCount > 0 && (
                    <Pill tone="warn">
                      {tab === "weekly" ? `${r.unmarkedCount}d unmarked` : "Attendance unmarked"}
                    </Pill>
                  )}
                  {r.paid === true ? (
                    <Pill tone="ok">Paid</Pill>
                  ) : r.paid === false ? (
                    <Pill tone="warn">Not paid</Pill>
                  ) : (
                    <Pill tone="muted">Not marked</Pill>
                  )}
                </div>
              </div>

              <div className="mt-2 text-sm text-muted-foreground">
                {tab === "daily" ? (
                  <>
                    {inr(r.rate)}/day · Payable: <b className="text-foreground">{inr(r.payable)}</b>
                    {r.deduction > 0 && (
                      <span className="ml-2 text-xs text-amber-700">(-{inr(r.deduction)})</span>
                    )}
                    <span className="block text-xs">
                      {r.status ? ATT_LABEL[r.status] : "No attendance marked"}
                    </span>
                  </>
                ) : (
                  <>
                    {inr(r.rate)}/week · {r.workedDays}/6 days worked
                    {r.deduction > 0 && (
                      <span className="text-amber-700">
                        {" "}
                        · {r.absentDays > 0 ? `${r.absentDays}d absent` : ""}
                        {r.absentDays > 0 && r.halfDays > 0 ? ", " : ""}
                        {r.halfDays > 0 ? `${r.halfDays} half` : ""} (-{inr(r.deduction)})
                      </span>
                    )}{" "}
                    · Payable: <b className="text-foreground">{inr(r.payable)}</b>
                  </>
                )}
              </div>
            </Panel>
          ))}
        </div>
      )}
    </>
  );
}
