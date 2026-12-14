import { CalendarCheck, Search } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { PageHeader, EmptyState } from "@/components/AppShell";
import { EmployeeAvatar } from "@/components/EmployeeAvatar";
import { activeEmployees } from "@/components/ui-bits";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { mutate, uid, useDB } from "@/lib/db";
import { fmtDate, todayISO } from "@/lib/calc";
import type { AttendanceType } from "@/lib/types";
import { cn } from "@/lib/utils";

const options: { value: AttendanceType; label: string; selected: string }[] = [
  { value: "full_day", label: "Full", selected: "bg-success text-primary-foreground" },
  { value: "half_day", label: "Half", selected: "bg-sand text-foreground" },
  { value: "leave", label: "Leave", selected: "bg-destructive text-primary-foreground" },
];

export function AttendanceWorkspace({ staff = false }: { staff?: boolean }) {
  const db = useDB();
  const [date, setDate] = useState(todayISO());
  const [search, setSearch] = useState("");
  const employees = activeEmployees(date);
  const visible = employees.filter((employee) =>
    employee.name.toLowerCase().includes(search.trim().toLowerCase()),
  );
  const record = (id: string) =>
    db.attendance.find((item) => item.employeeId === id && item.date === date);
  const counts = options.map(
    (option) => employees.filter((employee) => record(employee.id)?.type === option.value).length,
  );
  const unmarked = employees.length - counts.reduce((sum, count) => sum + count, 0);

  function mark(employeeId: string, name: string, type: AttendanceType) {
    try {
      mutate(
        (draft) => {
          const existing = draft.attendance.find(
            (item) => item.employeeId === employeeId && item.date === date,
          );
          if (existing?.type === type)
            draft.attendance = draft.attendance.filter((item) => item.id !== existing.id);
          else if (existing) existing.type = type;
          else
            draft.attendance.push({
              id: uid(),
              employeeId,
              date,
              type,
              createdAt: new Date().toISOString(),
            });
        },
        { action: "Attendance marked", detail: `${name} · ${fmtDate(date)} · ${type}` },
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Attendance could not be saved.");
    }
  }

  function markRemaining() {
    try {
      mutate(
        (draft) => {
          employees.forEach((employee) => {
            if (
              !draft.attendance.some(
                (item) => item.employeeId === employee.id && item.date === date,
              )
            )
              draft.attendance.push({
                id: uid(),
                employeeId: employee.id,
                date,
                type: "full_day",
                createdAt: new Date().toISOString(),
              });
          });
        },
        { action: "Attendance marked", detail: `All unmarked set present · ${fmtDate(date)}` },
      );
      toast.success("Remaining employees marked present.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Attendance could not be saved.");
    }
  }

  return (
    <>
      <PageHeader title={staff ? "HR Staff Attendance" : "Attendance"} subtitle={fmtDate(date)} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Input
          aria-label="Attendance date"
          type="date"
          value={date}
          max={todayISO()}
          onChange={(event) => {
            if (event.target.value && event.target.value <= todayISO()) setDate(event.target.value);
          }}
          className="h-12 w-auto bg-card"
        />
        <Button variant="outline" className="h-12" disabled={!unmarked} onClick={markRemaining}>
          Mark rest present
        </Button>
      </div>
      <div className="mb-5 grid grid-cols-4 gap-2 border-y border-border py-3 text-center text-xs">
        {[
          ...options.map((option, index) => ({ label: option.label, count: counts[index] })),
          { label: "Unmarked", count: unmarked },
        ].map((item) => (
          <div key={item.label}>
            <div className="text-xl font-bold text-primary">{item.count}</div>
            {item.label}
          </div>
        ))}
      </div>
      <div className="relative mb-4">
        <Search className="absolute left-3 top-4 size-4 text-muted-foreground" />
        <Input
          aria-label="Search employees"
          placeholder="Search employees"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="h-12 bg-card pl-9"
        />
      </div>
      {visible.length === 0 ? (
        <EmptyState
          icon={CalendarCheck}
          title={employees.length ? "No matching employees" : "No employees working on this date"}
        />
      ) : (
        <div className="space-y-2">
          {visible.map((employee) => (
            <div
              key={employee.id}
              className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card p-3"
            >
              <EmployeeAvatar name={employee.name} photo={employee.photo} className="size-10" />
              <div className="min-w-0 flex-1 basis-24 break-words font-medium">{employee.name}</div>
              <div className="flex gap-1" role="group" aria-label={`${employee.name} attendance`}>
                {options.map((option) => (
                  <Button
                    key={option.value}
                    variant="outline"
                    aria-pressed={record(employee.id)?.type === option.value}
                    onClick={() => mark(employee.id, employee.name, option.value)}
                    className={cn(
                      "h-11 min-w-12 px-2 text-xs",
                      record(employee.id)?.type === option.value
                        ? option.selected
                        : "bg-background",
                    )}
                  >
                    {option.label}
                  </Button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
