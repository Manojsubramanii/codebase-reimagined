import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Search, Wallet } from "lucide-react";
import { PageHeader, EmptyState } from "@/components/AppShell";
import { Panel, Pill, pageHead } from "@/components/ui-bits";
import { Input } from "@/components/ui/input";
import { computeWeeklyWage, countWeekLeaves, fmtDate, inr, saturdayWeekRange } from "@/lib/calc";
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
const todayISO = () => toISO(new Date());

const DAYS: Record<AttStatus, number> = { full: 1, half: 0.5, leave: 0 };
const ATT_LABEL: Record<AttStatus, string> = { full: "Full day", half: "Half day", leave: "Leave" };
const round2 = (n: number) => Math.round(n * 100) / 100;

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

  const { start: ws, end: we } = saturdayWeekRange(date);
  const from = tab === "daily" ? date : ws;
  const to = tab === "daily" ? date : we;
  const period = tab === "daily" ? date : ws;

  const wages = useWages(period);
  const att = useAttendance(from, to);
  const error = empError || wages.error || att.error;

  const paidMap = useMemo(
    () =>
      new Map<string, boolean>(
        wages.records
          .filter((r) => r.type === tab)
          .map((r) => [r.employeeId, r.paid] as [string, boolean]),
      ),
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
        const days = mine.reduce((t, r) => t + DAYS[r.status], 0);
        const leaves =
          tab === "weekly" ? countWeekLeaves(att.records, rec.employee.id, ws, we) : null;
        const weeklyCalc = leaves
          ? computeWeeklyWage(rate, leaves.fullLeave, leaves.halfLeave)
          : null;
        return {
          rec,
          rate,
          days,
          weeklyCalc,
          status: mine[0]?.status,
          paid: paidMap.get(rec.employee.id),
        };
      });
  }, [items, tab, from, to, search, att.records, paidMap, ws, we]);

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
        subtitle="Wages marked by the manager. Days come from HR attendance."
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
          Week: {fmtDate(ws)} – {fmtDate(we)}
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
          {rows.map(({ rec, rate, days, weeklyCalc, status, paid }) => (
            <Panel key={rec.employee.id}>
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate font-semibold">{rec.employee.name}</div>
                  <div className="truncate text-xs text-muted-foreground">{rec.role || "—"}</div>
                </div>
                {paid === true ? (
                  <Pill tone="ok">Paid</Pill>
                ) : paid === false ? (
                  <Pill tone="warn">Not paid</Pill>
                ) : (
                  <Pill tone="muted">Not marked</Pill>
                )}
              </div>

              <div className="mt-2 text-sm text-muted-foreground">
                {tab === "daily" ? (
                  <>
                    {inr(rate)}/day × {days} day ={" "}
                    <b className="text-foreground">{inr(round2(rate * days))}</b>
                    <span className="block text-xs">
                      {status ? ATT_LABEL[status] : "No attendance marked"}
                    </span>
                  </>
                ) : weeklyCalc && weeklyCalc.deduction > 0 ? (
                  <>
                    {inr(weeklyCalc.weeklyRate)}/week − {inr(weeklyCalc.deduction)} leave (
                    {weeklyCalc.leaveDays} {weeklyCalc.leaveDays === 1 ? "day" : "days"}) ={" "}
                    <b className="text-foreground">{inr(weeklyCalc.payable)}</b>
                    <span className="block text-xs">{days} days worked this week</span>
                  </>
                ) : (
                  <>
                    {inr(rate)}/week · <b className="text-foreground">{inr(rate)}</b>
                    <span className="block text-xs">{days} days worked this week</span>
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
