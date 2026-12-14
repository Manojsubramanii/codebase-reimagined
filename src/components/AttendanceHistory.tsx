import { useMemo, useState } from "react";
import { CalendarCheck, Users } from "lucide-react";
import { PageHeader, EmptyState } from "@/components/AppShell";
import { EmployeeAvatar } from "@/components/EmployeeAvatar";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { fmtDate, thisMonth, todayISO } from "@/lib/calc";
import { useEmployees } from "@/services/employeeService";
import { useAttendance, type AttStatus } from "@/services/attendanceService";

type Tab = "day" | "month" | "person";

const LABEL: Record<AttStatus, string> = { full: "Full Day", half: "Half Day", leave: "Leave" };
const SHORT: Record<AttStatus, string> = { full: "F", half: "H", leave: "L" };
const BADGE: Record<AttStatus, string> = {
  full: "bg-success-soft text-success",
  half: "bg-warning-soft text-warning",
  leave: "bg-danger-soft text-destructive",
};

function monthBounds(month: string) {
  const [y = 2026, m = 1] = month.split("-").map(Number);
  const days = new Date(y, m, 0).getDate();
  return { start: `${month}-01`, end: `${month}-${String(days).padStart(2, "0")}`, days, y, m };
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-xl bg-card border border-border p-3 shadow-card">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 text-xl font-bold">{value}</div>
    </div>
  );
}

function Pill({ status }: { status: AttStatus }) {
  return (
    <span className={cn("shrink-0 rounded-full px-2.5 py-1 text-xs font-medium", BADGE[status])}>
      {LABEL[status]}
    </span>
  );
}

function Calendar({ month, byDate }: { month: string; byDate: Map<string, AttStatus> }) {
  const { days, y, m } = monthBounds(month);
  const offset = (new Date(y, m - 1, 1).getDay() + 6) % 7; // week starts on Monday
  const today = todayISO();
  const cells: (number | null)[] = [
    ...Array.from({ length: offset }, () => null),
    ...Array.from({ length: days }, (_, i) => i + 1),
  ];

  return (
    <div>
      <div className="mb-1.5 grid grid-cols-7 gap-1.5 text-center text-xs text-muted-foreground">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
          <div key={d}>{d}</div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1.5">
        {cells.map((d, i) => {
          if (d === null) return <div key={`blank-${i}`} />;
          const iso = `${month}-${String(d).padStart(2, "0")}`;
          const s = byDate.get(iso);
          return (
            <div
              key={iso}
              className={cn(
                "flex aspect-square flex-col items-center justify-center rounded-lg border text-sm",
                s ? cn(BADGE[s], "border-transparent") : "border-border bg-card",
                iso === today && "ring-2 ring-primary",
              )}
            >
              <span className="font-medium">{d}</span>
              {s && <span className="text-[10px] font-semibold leading-none">{SHORT[s]}</span>}
            </div>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap gap-3 text-xs text-muted-foreground">
        <span>F = Full day</span>
        <span>H = Half day</span>
        <span>L = Leave</span>
        <span>Blank = not marked</span>
      </div>
    </div>
  );
}

export function AttendanceHistory() {
  const { items, loading: empLoading, error: empError } = useEmployees();
  const [tab, setTab] = useState<Tab>("day");
  const [date, setDate] = useState(todayISO());
  const [month, setMonth] = useState(thisMonth());
  const [personId, setPersonId] = useState("");

  const people = useMemo(
    () => [...items].sort((a, b) => a.employee.name.localeCompare(b.employee.name)),
    [items],
  );

  const { start: mStart, end: mEnd } = monthBounds(month);
  const dayData = useAttendance(date, date);
  const monthData = useAttendance(mStart, mEnd);
  const error = empError || dayData.error || monthData.error;

  // ----- Day view -----
  const dayRows = useMemo(() => {
    const by = new Map<string, AttStatus>(
      dayData.records.map((r) => [r.employeeId, r.status] as [string, AttStatus]),
    );
    return people
      .filter(
        ({ employee: e }) => e.joiningDate <= date && (!e.leavingDate || e.leavingDate >= date),
      )
      .map((rec) => ({ rec, status: by.get(rec.employee.id) }));
  }, [people, dayData.records, date]);

  const dayCounts = useMemo(() => {
    const c = { full: 0, half: 0, leave: 0, none: 0 };
    dayRows.forEach((r) => {
      if (r.status) c[r.status]++;
      else c.none++;
    });
    return c;
  }, [dayRows]);

  // ----- Month view -----
  const monthRows = useMemo(() => {
    const counts = new Map<string, { full: number; half: number; leave: number }>();
    monthData.records.forEach((r) => {
      const c = counts.get(r.employeeId) ?? { full: 0, half: 0, leave: 0 };
      c[r.status]++;
      counts.set(r.employeeId, c);
    });
    return people
      .filter(
        ({ employee: e }) =>
          counts.has(e.id) ||
          (e.joiningDate <= mEnd && (!e.leavingDate || e.leavingDate >= mStart)),
      )
      .map((rec) => {
        const c = counts.get(rec.employee.id) ?? { full: 0, half: 0, leave: 0 };
        return { rec, ...c, worked: c.full + c.half * 0.5 };
      });
  }, [people, monthData.records, mStart, mEnd]);

  const monthTotals = useMemo(
    () =>
      monthRows.reduce(
        (t, r) => ({ full: t.full + r.full, half: t.half + r.half, leave: t.leave + r.leave }),
        { full: 0, half: 0, leave: 0 },
      ),
    [monthRows],
  );

  // ----- Person view -----
  const person = people.find((r) => r.employee.id === personId);
  const personRecords = useMemo(
    () =>
      monthData.records
        .filter((r) => r.employeeId === personId)
        .sort((a, b) => b.date.localeCompare(a.date)),
    [monthData.records, personId],
  );
  const personByDate = useMemo(
    () =>
      new Map<string, AttStatus>(
        personRecords.map((r) => [r.date, r.status] as [string, AttStatus]),
      ),
    [personRecords],
  );
  const personCounts = useMemo(() => {
    const c = { full: 0, half: 0, leave: 0 };
    personRecords.forEach((r) => c[r.status]++);
    return { ...c, worked: c.full + c.half * 0.5 };
  }, [personRecords]);

  const openPerson = (id: string) => {
    setPersonId(id);
    setTab("person");
  };

  const inputClass = "h-12 w-full bg-card";

  return (
    <>
      <PageHeader title="Attendance" subtitle="History of attendance marked by HR" />

      {error && (
        <div className="mb-4 rounded-lg bg-danger-soft p-3 text-sm text-destructive">{error}</div>
      )}

      {empLoading ? (
        <p className="text-muted-foreground">Loading...</p>
      ) : people.length === 0 && !error ? (
        <EmptyState
          icon={Users}
          title="No employees yet"
          text="Add employees first. HR attendance will show here."
        />
      ) : (
        <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)}>
          <TabsList className="h-11 w-max bg-beige/60">
            <TabsTrigger value="day" className="px-4">
              Day
            </TabsTrigger>
            <TabsTrigger value="month" className="px-4">
              Month overview
            </TabsTrigger>
            <TabsTrigger value="person" className="px-4">
              Single person
            </TabsTrigger>
          </TabsList>

          {/* ---------- DAY ---------- */}
          <TabsContent value="day" className="mt-4 space-y-4">
            <div className="md:w-56">
              <Input
                type="date"
                value={date}
                onChange={(e) => e.target.value && setDate(e.target.value)}
                className={inputClass}
              />
            </div>

            <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
              <Stat label="Full day" value={dayCounts.full} />
              <Stat label="Half day" value={dayCounts.half} />
              <Stat label="Leave" value={dayCounts.leave} />
              <Stat label="Not marked" value={dayCounts.none} />
            </div>

            {dayData.loading ? (
              <p className="text-muted-foreground">Loading...</p>
            ) : dayRows.length === 0 ? (
              <EmptyState icon={CalendarCheck} title="No employees on this date" />
            ) : (
              <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card shadow-card">
                {dayRows.map(({ rec, status }) => (
                  <li key={rec.employee.id} className="flex items-center justify-between gap-3 p-3">
                    <button
                      type="button"
                      onClick={() => openPerson(rec.employee.id)}
                      className="flex min-w-0 items-center gap-3 text-left"
                    >
                      <EmployeeAvatar
                        name={rec.employee.name}
                        photo={rec.employee.photo}
                        className="size-10"
                      />
                      <div className="min-w-0">
                        <div className="truncate font-medium">{rec.employee.name}</div>
                        <div className="truncate text-xs text-muted-foreground">
                          {rec.role || "—"}
                        </div>
                      </div>
                    </button>
                    {status ? (
                      <Pill status={status} />
                    ) : (
                      <span className="text-xs text-muted-foreground">Not marked</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </TabsContent>

          {/* ---------- MONTH ---------- */}
          <TabsContent value="month" className="mt-4 space-y-4">
            <div className="md:w-56">
              <Input
                type="month"
                value={month}
                onChange={(e) => e.target.value && setMonth(e.target.value)}
                className={inputClass}
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <Stat label="Full days" value={monthTotals.full} />
              <Stat label="Half days" value={monthTotals.half} />
              <Stat label="Leaves" value={monthTotals.leave} />
            </div>

            {monthData.loading ? (
              <p className="text-muted-foreground">Loading...</p>
            ) : monthRows.length === 0 ? (
              <EmptyState icon={CalendarCheck} title="No employees this month" />
            ) : (
              <div className="overflow-x-auto rounded-xl border border-border bg-card shadow-card">
                <table className="w-full text-sm">
                  <thead className="bg-muted text-left text-muted-foreground">
                    <tr>
                      <th className="p-3">Employee</th>
                      <th className="p-3 text-center">Full</th>
                      <th className="p-3 text-center">Half</th>
                      <th className="p-3 text-center">Leave</th>
                      <th className="p-3 text-center">Worked days</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {monthRows.map((r) => (
                      <tr
                        key={r.rec.employee.id}
                        onClick={() => openPerson(r.rec.employee.id)}
                        className="cursor-pointer hover:bg-muted/50"
                      >
                        <td className="p-3">
                          <div className="flex items-center gap-3">
                            <EmployeeAvatar
                              name={r.rec.employee.name}
                              photo={r.rec.employee.photo}
                              className="size-9"
                            />
                            <div className="min-w-0">
                              <div className="truncate font-medium">{r.rec.employee.name}</div>
                              <div className="truncate text-xs text-muted-foreground">
                                {r.rec.role || "—"}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="p-3 text-center">{r.full}</td>
                        <td className="p-3 text-center">{r.half}</td>
                        <td className="p-3 text-center">{r.leave}</td>
                        <td className="p-3 text-center font-semibold">{r.worked}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="text-xs text-muted-foreground">
              Worked days = full days + half days × 0.5. Tap a row to see that person's month.
            </p>
          </TabsContent>

          {/* ---------- PERSON ---------- */}
          <TabsContent value="person" className="mt-4 space-y-4">
            <div className="grid gap-2 md:grid-cols-[1fr_220px]">
              <Select value={personId} onValueChange={setPersonId}>
                <SelectTrigger className="h-12 w-full bg-card">
                  <SelectValue placeholder="Select employee" />
                </SelectTrigger>
                <SelectContent>
                  {people.map(({ employee: e, role }) => (
                    <SelectItem key={e.id} value={e.id}>
                      {e.name}
                      {role ? ` — ${role}` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                type="month"
                value={month}
                onChange={(e) => e.target.value && setMonth(e.target.value)}
                className={inputClass}
              />
            </div>

            {!person ? (
              <EmptyState
                icon={Users}
                title="Choose an employee"
                text="Pick someone to see their attendance for the month."
              />
            ) : (
              <>
                <div className="flex items-center gap-3 rounded-xl border border-border bg-card p-4 shadow-card">
                  <EmployeeAvatar
                    name={person.employee.name}
                    photo={person.employee.photo}
                    className="size-14"
                  />
                  <div className="min-w-0">
                    <div className="truncate text-lg font-semibold text-primary">
                      {person.employee.name}
                    </div>
                    <div className="truncate text-sm text-muted-foreground">
                      {person.role || "—"}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                  <Stat label="Full days" value={personCounts.full} />
                  <Stat label="Half days" value={personCounts.half} />
                  <Stat label="Leaves" value={personCounts.leave} />
                  <Stat label="Worked days" value={personCounts.worked} />
                </div>

                <div className="rounded-xl border border-border bg-card p-4 shadow-card">
                  <Calendar month={month} byDate={personByDate} />
                </div>

                {personRecords.length > 0 && (
                  <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card shadow-card">
                    {personRecords.map((r) => (
                      <li key={r.id} className="flex items-center justify-between p-3">
                        <span>{fmtDate(r.date)}</span>
                        <Pill status={r.status} />
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </TabsContent>
        </Tabs>
      )}
    </>
  );
}
