import {
  CalendarDays,
  CheckCircle2,
  Clock,
  MessageCircle,
  Play,
  Printer,
  RotateCcw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { fmtDate, inr } from "@/lib/calc";
import { cn } from "@/lib/utils";
import type { WeekNumber, WeekSummary } from "./payrollTypes";

type Props = {
  summaries: WeekSummary[];
  month: string;
  monthLabel: string;
  busy: string;
  ready: boolean;
  hasEmployees: boolean;
  selectedWeek: WeekNumber;
  onStartWeek: (week: WeekNumber) => void;
  onMarkWeekPaid: (week: WeekNumber) => void;
  onRollbackWeek?: (week: WeekNumber) => void;
  onSelectWeek: (week: WeekNumber) => void;
  onPrintWeek: (week: WeekNumber) => void;
  onWhatsAppWeek?: (week: WeekNumber) => void;
  whatsAppHrefFor?: (week: WeekNumber) => string;
};

const TOP_BAR_STYLE = {
  paid: "bg-emerald-600",
  pending: "bg-amber-500",
  not_started: "bg-slate-300",
} as const;

const pad2 = (n: number) => String(n).padStart(2, "0");

export function PayrollWeekCards({
  summaries,
  month,
  monthLabel,
  busy,
  ready,
  hasEmployees,
  selectedWeek,
  onStartWeek,
  onMarkWeekPaid,
  onRollbackWeek,
  onSelectWeek,
  onPrintWeek,
  onWhatsAppWeek,
  whatsAppHrefFor,
}: Props) {
  const isBusy = busy !== "";

  return (
    <section className="mb-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CalendarDays className="size-5 text-primary" />
          <h2 className="text-lg font-bold text-primary">Weekly Pay</h2>
        </div>
        <span className="text-xs font-medium text-muted-foreground">
          {monthLabel} · Day 1 → Saturday · Sundays excluded
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {summaries.map((w) => {
          const isSelected = selectedWeek === w.week;
          const fromStr = fmtDate(`${month}-${pad2(w.fromDay)}`).replace(/\s+\d{4}$/, "");
          const toStr = fmtDate(`${month}-${pad2(w.toDay)}`).replace(/\s+\d{4}$/, "");
          const [yy, mm] = month.split("-").map(Number) as [number, number];
          let dayCount = 0;
          for (let d = w.fromDay; d <= w.toDay; d++) {
            if (new Date(Date.UTC(yy, mm - 1, d)).getUTCDay() !== 0) dayCount++;
          }
          dayCount = Math.max(1, dayCount);
          const dayLabel = `${dayCount} ${dayCount === 1 ? "day" : "days"}`;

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
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectWeek(w.week)}
                    className="text-left cursor-pointer"
                  >
                    <div className="text-sm font-semibold text-foreground hover:text-primary">
                      {w.label}
                    </div>
                    <div className="mt-1 inline-flex items-center rounded border border-amber-300 bg-amber-100/90 px-2 py-0.5 text-[11px] font-bold text-amber-950 tabular-nums">
                      {fromStr} – {toStr} ({dayLabel})
                    </div>
                  </button>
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
                    onRollbackWeek ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="col-span-2 h-9 border-amber-300 text-xs font-medium text-amber-800 hover:bg-amber-50 whitespace-nowrap"
                        disabled={!ready || !hasEmployees || isBusy}
                        onClick={() => onRollbackWeek(w.week)}
                      >
                        <RotateCcw className="size-3.5" />
                        {busy === `week-rollback-${w.week}` ? "Rolling back…" : "Rollback"}
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant={isSelected ? "default" : "outline"}
                        size="sm"
                        className="col-span-2 h-9 text-xs font-medium whitespace-nowrap"
                        disabled={!ready || !hasEmployees}
                        onClick={() => onSelectWeek(w.week)}
                      >
                        <CheckCircle2 className="size-3.5" />
                        {isSelected ? "Selected" : "Select Week"}
                      </Button>
                    )
                  ) : w.status === "pending" ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="col-span-2 h-9 text-xs font-medium whitespace-nowrap"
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
                      className="col-span-2 h-9 text-xs font-medium whitespace-nowrap"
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
                    onClick={() => onPrintWeek(w.week)}
                  >
                    <Printer className="size-3.5" />
                    Payslip
                  </Button>

                  {ready && whatsAppHrefFor && w.employeeCount > 0 ? (
                    <Button
                      asChild
                      variant="outline"
                      size="sm"
                      className="h-9 border-emerald-200 text-xs font-medium text-emerald-700 hover:bg-emerald-50 hover:text-emerald-800 whitespace-nowrap"
                    >
                      <a
                        href={whatsAppHrefFor(w.week)}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => onWhatsAppWeek?.(w.week)}
                      >
                        <MessageCircle className="size-3.5" />
                        WhatsApp
                      </a>
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-9 border-emerald-200 text-xs font-medium text-emerald-700 hover:bg-emerald-50 hover:text-emerald-800 whitespace-nowrap"
                      disabled={!ready || w.employeeCount === 0 || !onWhatsAppWeek}
                      onClick={() => onWhatsAppWeek?.(w.week)}
                    >
                      <MessageCircle className="size-3.5" />
                      WhatsApp
                    </Button>
                  )}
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
