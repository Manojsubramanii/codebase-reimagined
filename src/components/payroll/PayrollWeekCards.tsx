import { CalendarDays, CheckCircle2, Clock, Download, Eye, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { inr } from "@/lib/calc";
import { cn } from "@/lib/utils";
import type { WeekNumber, WeekSummary } from "./payrollTypes";

type Props = {
  summaries: WeekSummary[];
  monthLabel: string;
  busy: string;
  ready: boolean;
  hasEmployees: boolean;
  selectedWeek: WeekNumber | null;
  onStartWeek: (week: WeekNumber) => void;
  onMarkWeekPaid: (week: WeekNumber) => void;
  onViewWeek: (week: WeekNumber) => void;
  onDownloadWeek: (week: WeekNumber) => void;
};

const TOP_BAR_STYLE = {
  paid: "bg-emerald-600",
  pending: "bg-amber-500",
  not_started: "bg-slate-300",
} as const;

export function PayrollWeekCards({
  summaries,
  monthLabel,
  busy,
  ready,
  hasEmployees,
  selectedWeek,
  onStartWeek,
  onMarkWeekPaid,
  onViewWeek,
  onDownloadWeek,
}: Props) {
  const isBusy = busy !== "";

  return (
    <section className="mb-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CalendarDays className="size-5 text-primary" />
          <h2 className="text-lg font-bold text-primary">Weekly Payroll</h2>
        </div>
        <span className="text-xs font-medium text-muted-foreground">
          {monthLabel} · 4-Week Breakdown
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {summaries.map((w) => {
          const isSelected = selectedWeek === w.week;
          return (
            <div
              key={w.week}
              className={cn(
                "overflow-hidden rounded-xl border bg-card shadow-card transition-colors",
                isSelected ? "border-primary ring-1 ring-primary/30" : "border-border",
              )}
            >
              <div className={cn("h-1.5 w-full", TOP_BAR_STYLE[w.status])} />
              <div className="p-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-foreground">{w.label}</div>
                    <div className="text-[11px] text-muted-foreground">
                      Days {w.fromDay}–{w.toDay}
                    </div>
                  </div>
                  <WeekStatusBadge status={w.status} />
                </div>

                <div className="mt-2.5 text-2xl font-bold tracking-tight text-foreground tabular-nums">
                  {inr(w.total)}
                </div>

                <div className="mt-1 text-xs text-muted-foreground tabular-nums">
                  {w.employeeCount === 0
                    ? "No active employees"
                    : `${w.paidCount} of ${w.employeeCount} paid`}
                </div>

                <div className="mt-3.5 grid grid-cols-2 gap-2">
                  {w.status === "paid" ? (
                    <Button
                      type="button"
                      variant={isSelected ? "default" : "outline"}
                      size="sm"
                      className="h-9 text-xs font-medium whitespace-nowrap"
                      disabled={!ready || !hasEmployees}
                      onClick={() => onViewWeek(w.week)}
                    >
                      <Eye className="size-3.5" />
                      View Details
                    </Button>
                  ) : w.status === "pending" ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-9 text-xs font-medium whitespace-nowrap"
                      disabled={!ready || !hasEmployees || isBusy}
                      onClick={() => onMarkWeekPaid(w.week)}
                    >
                      <CheckCircle2 className="size-3.5 text-amber-600" />
                      {busy === `week-pay-${w.week}` ? "Paying…" : "Mark as Paid"}
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-9 text-xs font-medium whitespace-nowrap"
                      disabled={!ready || !hasEmployees || isBusy}
                      onClick={() => onStartWeek(w.week)}
                    >
                      <Play className="size-3.5" />
                      {busy === `week-start-${w.week}` ? "Starting…" : "Start"}
                    </Button>
                  )}

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-9 text-xs font-medium whitespace-nowrap"
                    disabled={!ready || w.employeeCount === 0}
                    onClick={() => onDownloadWeek(w.week)}
                  >
                    <Download className="size-3.5" />
                    Download
                  </Button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function WeekStatusBadge({ status }: { status: WeekSummary["status"] }) {
  if (status === "paid") {
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 border border-emerald-200/80">
        <CheckCircle2 className="size-3.5 text-emerald-600" />
        Paid
      </span>
    );
  }
  if (status === "pending") {
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700 border border-amber-200/80">
        <Clock className="size-3.5 text-amber-600" />
        Pending
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 border border-slate-200">
      <Play className="size-3 fill-current text-slate-500" />
      Not Started
    </span>
  );
}
