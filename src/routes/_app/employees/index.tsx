import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Search, UserPlus, Users, ChevronRight, Upload } from "lucide-react";
import { PageHeader, EmptyState } from "@/components/AppShell";
import { EmployeeAvatar } from "@/components/EmployeeAvatar";
import { StatusBadge, salarySummary } from "@/components/employee-bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getDB } from "@/lib/db";
import { fmtDate, todayISO } from "@/lib/calc";
import { SALARY_TYPE_SHORT, type SalaryType } from "@/lib/types";
import { errorMessage, importLocalEmployees, useEmployees } from "@/services/employeeService";
import { matchesName } from "@/lib/tamilSearch";

export const Route = createFileRoute("/_app/employees/")({
  head: () => ({
    meta: [
      { title: "Employees – Maayon HR" },
      { name: "description", content: "Search and manage Maayon employees." },
      { property: "og:title", content: "Employees – Maayon HR" },
      { property: "og:description", content: "Search and manage Maayon employees." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: EmployeeList,
});

function EmployeeList() {
  const { items, loading, error } = useEmployees();
  const [q, setQ] = useState("");
  const [type, setType] = useState("all");
  const [status, setStatus] = useState("all");
  const [importing, setImporting] = useState(false);
  const today = todayISO();

  // Employees that exist on this device but not in Firebase yet
  const localOnly = useMemo(() => {
    const have = new Set(items.map((r) => r.employee.id));
    return getDB().employees.filter((e) => !have.has(e.id));
  }, [items]);

  async function doImport() {
    setImporting(true);
    try {
      const n = await importLocalEmployees(localOnly);
      toast.success(`${n} employee${n === 1 ? "" : "s"} copied to Firebase`);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setImporting(false);
    }
  }

  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    return items
      .map(({ employee: e, settings: s, role }) => ({
        e,
        s,
        role,
        left: !!e.leavingDate && e.leavingDate < today,
      }))
      .filter(
        ({ e, s, role, left }) =>
          (!term ||
            matchesName(e.name, q) || // English or Tamil name search (offline)
            role.toLowerCase().includes(term) ||
            e.phone.replace(/\s/g, "").includes(term.replace(/\s/g, ""))) &&
          (type === "all" || s?.salaryType === type) &&
          (status === "all" || (status === "left" ? left : !left)),
      )
      .sort((a, b) => a.e.name.localeCompare(b.e.name));
  }, [items, q, type, status, today]);

  return (
    <>
      <PageHeader
        title="Employees"
        subtitle={`${items.length} total records`}
        action={
          <Button asChild size="lg" className="hidden md:inline-flex">
            <Link to="/employees/new">
              <UserPlus />
              Add Employee
            </Link>
          </Button>
        }
      />

      {error && (
        <div className="mb-4 rounded-lg bg-danger-soft p-3 text-sm text-destructive">{error}</div>
      )}

      {!loading && !error && localOnly.length > 0 && (
        <div className="mb-4 flex flex-col gap-3 rounded-xl border border-border bg-card p-4 shadow-card sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-semibold">
              {localOnly.length} employee{localOnly.length === 1 ? "" : "s"} found on this device
            </p>
            <p className="text-sm text-muted-foreground">
              Copy them to Firebase so HR and the manager can see them.
            </p>
          </div>
          <Button onClick={doImport} disabled={importing}>
            <Upload />
            {importing ? "Copying..." : "Copy to Firebase"}
          </Button>
        </div>
      )}

      {loading ? (
        <p className="text-muted-foreground">Loading employees...</p>
      ) : items.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No employees yet"
          text="Add your first employee to get started."
          action={
            <Button asChild size="lg">
              <Link to="/employees/new">
                <UserPlus />
                Add Employee
              </Link>
            </Button>
          }
        />
      ) : (
        <>
          <div className="grid gap-2 md:grid-cols-[1fr_220px_200px] mb-4">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-5 text-muted-foreground" />
              <Input
                placeholder="Search name (English or Tamil), role or phone"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                className="h-12 pl-10 bg-card"
              />
            </div>
            <div className="grid grid-cols-2 md:contents gap-2">
              <Select value={type} onValueChange={setType}>
                <SelectTrigger className="h-12 w-full bg-card">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All salary types</SelectItem>
                  {(Object.keys(SALARY_TYPE_SHORT) as SalaryType[]).map((t) => (
                    <SelectItem key={t} value={t}>
                      Type {t} – {SALARY_TYPE_SHORT[t]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={status} onValueChange={setStatus}>
                <SelectTrigger className="h-12 w-full bg-card">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All employees</SelectItem>
                  <SelectItem value="working">Currently employed</SelectItem>
                  <SelectItem value="left">Left employees</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {rows.length === 0 ? (
            <EmptyState icon={Search} title="No matching employees" />
          ) : (
            <>
              <ul className="md:hidden space-y-2">
                {rows.map(({ e, s, role, left }) => (
                  <li key={e.id}>
                    <Link
                      to="/employees/$id"
                      params={{ id: e.id }}
                      className="flex items-center gap-3 rounded-xl bg-card border border-border p-3 shadow-card active:bg-muted"
                    >
                      <EmployeeAvatar name={e.name} photo={e.photo} className="size-12" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold truncate">{e.name}</span>
                          <StatusBadge left={left} />
                        </div>
                        <div className="text-sm text-muted-foreground">
                          {role ? `${role} · ` : ""}
                          {e.phone}
                        </div>
                        <div className="text-xs text-muted-foreground mt-0.5 truncate">
                          {s ? `Type ${s.salaryType} · ${salarySummary(s)}` : "No salary set"}
                        </div>
                      </div>
                      <ChevronRight className="size-5 text-muted-foreground" />
                    </Link>
                  </li>
                ))}
              </ul>
              <div className="hidden md:block rounded-xl bg-card border border-border shadow-card overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-muted text-left text-muted-foreground">
                    <tr>
                      <th className="p-3">Employee</th>
                      <th className="p-3">Phone</th>
                      <th className="p-3">Joined</th>
                      <th className="p-3">Left</th>
                      <th className="p-3">Salary</th>
                      <th className="p-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {rows.map(({ e, s, role, left }) => (
                      <tr key={e.id} className="hover:bg-muted/50">
                        <td className="p-3">
                          <Link
                            to="/employees/$id"
                            params={{ id: e.id }}
                            className="flex items-center gap-3 font-medium hover:text-primary"
                          >
                            <EmployeeAvatar name={e.name} photo={e.photo} className="size-9" />
                            <span>
                              {e.name}
                              {role && (
                                <span className="block text-xs font-normal text-muted-foreground">
                                  {role}
                                </span>
                              )}
                            </span>
                          </Link>
                        </td>
                        <td className="p-3">{e.phone}</td>
                        <td className="p-3">{fmtDate(e.joiningDate)}</td>
                        <td className="p-3">{fmtDate(e.leavingDate)}</td>
                        <td className="p-3">
                          {s ? (
                            <>
                              <div className="font-medium">
                                Type {s.salaryType} – {SALARY_TYPE_SHORT[s.salaryType]}
                              </div>
                              <div className="text-xs text-muted-foreground">
                                {salarySummary(s)}
                              </div>
                            </>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="p-3">
                          <StatusBadge left={left} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}
    </>
  );
}
