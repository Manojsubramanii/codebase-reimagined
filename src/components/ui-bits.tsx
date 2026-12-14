import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { getDB } from "@/lib/db";
import { todayISO } from "@/lib/calc";

export const pageHead = (title: string, description: string) => () => ({
  meta: [
    { title: `${title} – Maayon HR` },
    { name: "description", content: description },
    { property: "og:title", content: `${title} – Maayon HR` },
    { property: "og:description", content: description },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ],
});

export function Panel({
  title,
  action,
  children,
  className,
}: {
  title?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("rounded-xl bg-card border border-border p-4 shadow-card", className)}>
      {(title || action) && (
        <div className="mb-3 flex items-center justify-between gap-2">
          {title && <h2 className="font-semibold text-primary">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Pill({
  tone = "muted",
  children,
}: {
  tone?: "ok" | "warn" | "bad" | "muted";
  children: ReactNode;
}) {
  const t = {
    ok: "bg-success-soft text-success",
    warn: "bg-warning-soft text-foreground",
    bad: "bg-danger-soft text-destructive",
    muted: "bg-muted text-muted-foreground",
  }[tone];
  return (
    <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-xs font-medium", t)}>
      {children}
    </span>
  );
}

export function Row({
  label,
  value,
  strong,
}: {
  label: string;
  value: ReactNode;
  strong?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex justify-between gap-3 py-1 text-sm",
        strong && "font-bold text-base border-t border-border pt-2 mt-1",
      )}
    >
      <span className={strong ? "" : "text-muted-foreground"}>{label}</span>
      <span>{value}</span>
    </div>
  );
}

/** Employees employed on a given date (or any day in a YYYY-MM month). */
export function activeEmployees(on: string = todayISO()) {
  const db = getDB();
  const isMonth = on.length === 7;
  return db.employees
    .filter((e) =>
      isMonth
        ? e.joiningDate.slice(0, 7) <= on && (!e.leavingDate || e.leavingDate.slice(0, 7) >= on)
        : e.joiningDate <= on && (!e.leavingDate || e.leavingDate >= on),
    )
    .sort((a, b) => a.name.localeCompare(b.name));
}

export const empName = (id: string) =>
  getDB().employees.find((e) => e.id === id)?.name ?? "Removed employee";
export const settingsOf = (id: string) => getDB().salarySettings.find((s) => s.employeeId === id);

export function Sel({
  value,
  onChange,
  children,
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  children: ReactNode;
  className?: string;
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={cn("h-12 rounded-lg border border-input bg-card px-3 text-sm", className)}
    >
      {children}
    </select>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium">{label}</span>
      {children}
    </label>
  );
}

export function downloadFile(name: string, content: string, type = "text/csv") {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
