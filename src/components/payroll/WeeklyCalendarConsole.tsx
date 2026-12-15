import { Calendar, CheckCircle2, ChevronLeft, ChevronRight, Save } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { addDays, fmtDate, inr, monToSunWeek, todayISO, type SundayPayPolicy } from "@/lib/calc";
import { cn } from "@/lib/utils";

type Props = {
  startDate: string;
  endDate: string;
  sundayWorkedByDate: Map<string, number>;
  sundayPolicy: SundayPayPolicy;
  deductPf: boolean;
  deductCarry: boolean;
  isAutoFirstWeek: boolean;
  totals: {
    employeeCount: number;
    sundayStaffCount: number;
    monSatCount: number;
    sundayCount: number;
    totalRegular: number;
    totalPf: number;
    totalCarryForward: number;
    totalEmergency: number;
    totalSunday: number;
    totalIncentive: number;
    totalAdvances: number;
    totalNet: number;
    savedCount: number;
    paidCount: number;
  };
  busy: string;
  ready: boolean;
  onChangeRange: (start: string, end: string) => void;
  onChangeSundayPolicy: (policy: SundayPayPolicy) => void;
  onToggleDeductPf: (v: boolean) => void;
  onToggleDeductCarry: (v: boolean) => void;
  onSaveSnapshot: () => void;
  onMarkRangePaid: () => void;
};

const WEEKDAY_HEADERS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"] as const;

const pad2 = (n: number) => String(n).padStart(2, "0");

function shiftMonth(ym: string, delta: number): string {
  const [y = 2026, m = 1] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}`;
}

function monthTitle(ym: string): string {
  const [y = 2026, m = 1] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

function buildCalendarCells(ym: string): { date: string; inMonth: boolean; isSunday: boolean }[] {
  const [y = 2026, m = 1] = ym.split("-").map(Number);
  const firstIso = `${ym}-01`;
  const firstDow = new Date(`${firstIso}T00:00:00Z`).getUTCDay();
  const offset = (firstDow + 6) % 7; // Monday = 0 .. Sunday = 6
  const gridStart = addDays(firstIso, -offset);

  const daysInThisMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const totalSlots = Math.ceil((offset + daysInThisMonth) / 7) * 7;

  const cells: { date: string; inMonth: boolean; isSunday: boolean }[] = [];
  for (let i = 0; i < totalSlots; i++) {
    const date = addDays(gridStart, i);
    const dow = new Date(`${date}T00:00:00Z`).getUTCDay();
    cells.push({
      date,
      inMonth: date.startsWith(ym),
      isSunday: dow === 0,
    });
  }
  return cells;
}

export function WeeklyCalendarConsole({
  startDate,
  endDate,
  sundayWorkedByDate,
  sundayPolicy,
  deductPf,
  deductCarry,
  isAutoFirstWeek,
  totals,
  busy,
  ready,
  onChangeRange,
  onChangeSundayPolicy,
  onToggleDeductPf,
  onToggleDeductCarry,
  onSaveSnapshot,
  onMarkRangePaid,
}: Props) {
  const [viewMonth, setViewMonth] = useState(() => startDate.slice(0, 7));
  const [pickAnchor, setPickAnchor] = useState<string | null>(null);
  const [hoverDate, setHoverDate] = useState<string | null>(null);
  const [customOpen, setCustomOpen] = useState(
    () => sundayPolicy.mode === "fixed" || ![1, 1.5, 2].includes(sundayPolicy.multiplier),
  );

  const cells = useMemo(() => buildCalendarCells(viewMonth), [viewMonth]);
  const today = todayISO();

  const previewLo = useMemo(() => {
    if (!pickAnchor) return startDate;
    const other = hoverDate ?? pickAnchor;
    return pickAnchor <= other ? pickAnchor : other;
  }, [pickAnchor, hoverDate, startDate]);

  const previewHi = useMemo(() => {
    if (!pickAnchor) return endDate;
    const other = hoverDate ?? pickAnchor;
    return pickAnchor <= other ? other : pickAnchor;
  }, [pickAnchor, hoverDate, endDate]);

  const handleDayClick = (date: string) => {
    if (!pickAnchor) {
      setPickAnchor(date);
      setHoverDate(date);
      return;
    }
    const lo = pickAnchor <= date ? pickAnchor : date;
    const hi = pickAnchor <= date ? date : pickAnchor;
    setPickAnchor(null);
    setHoverDate(null);
    onChangeRange(lo, hi);
  };

  const applyPreset = (anchorDate: string) => {
    const w = monToSunWeek(anchorDate);
    setPickAnchor(null);
    setHoverDate(null);
    setViewMonth(w.start.slice(0, 7));
    onChangeRange(w.start, w.end);
  };

  const sundayPolicyLabel =
    sundayPolicy.mode === "fixed"
      ? `${inr(sundayPolicy.fixedAmount)}/day fixed`
      : `${sundayPolicy.multiplier}× daily rate`;

  const isBusy = busy !== "";
  const hasEmployees = totals.employeeCount > 0;
  const allPaid = hasEmployees && totals.paidCount === totals.employeeCount;

  return (
    <section className="mb-5 grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* Left: Interactive Custom-Range Calendar */}
      <div className="rounded-xl border border-border bg-card p-4 shadow-card lg:col-span-7">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="size-8 p-0 bg-background"
              onClick={() => setViewMonth((m) => shiftMonth(m, -1))}
              aria-label="Previous month"
            >
              <ChevronLeft className="size-4" />
            </Button>
            <h2 className="min-w-[140px] text-center text-sm font-bold text-primary">
              {monthTitle(viewMonth)}
            </h2>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="size-8 p-0 bg-background"
              onClick={() => setViewMonth((m) => shiftMonth(m, 1))}
              aria-label="Next month"
            >
              <ChevronRight className="size-4" />
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 bg-background text-xs whitespace-nowrap"
              onClick={() => applyPreset(today)}
            >
              This Week
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 bg-background text-xs whitespace-nowrap"
              onClick={() => applyPreset(addDays(today, -7))}
            >
              Last Week
            </Button>
            {pickAnchor && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-8 text-xs text-muted-foreground whitespace-nowrap"
                onClick={() => {
                  setPickAnchor(null);
                  setHoverDate(null);
                }}
              >
                Cancel pick
              </Button>
            )}
          </div>
        </div>

        {/* Weekday Headers */}
        <div className="mb-1 grid grid-cols-7 gap-1 text-center text-[11px] font-semibold">
          {WEEKDAY_HEADERS.map((d) => (
            <div
              key={d}
              className={cn("py-1", d === "Su" ? "text-amber-700" : "text-muted-foreground")}
            >
              {d}
            </div>
          ))}
        </div>

        {/* Calendar Grid */}
        <div
          className="grid grid-cols-7 gap-1"
          onMouseLeave={() => pickAnchor && setHoverDate(null)}
        >
          {cells.map((cell) => {
            const inRange = cell.date >= previewLo && cell.date <= previewHi;
            const isStart = cell.date === previewLo;
            const isEnd = cell.date === previewHi;
            const isEndpoint = isStart || isEnd;
            const sundayWorked = cell.isSunday ? (sundayWorkedByDate.get(cell.date) ?? 0) : 0;
            const dayNum = Number(cell.date.slice(8, 10));
            const isToday = cell.date === today;

            return (
              <button
                key={cell.date}
                type="button"
                onClick={() => handleDayClick(cell.date)}
                onMouseEnter={() => pickAnchor && setHoverDate(cell.date)}
                aria-pressed={inRange}
                className={cn(
                  "group relative flex min-h-[50px] flex-col items-start justify-between rounded-lg border px-2 py-1.5 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  !cell.inMonth && !inRange && "opacity-45",
                  isEndpoint
                    ? "border-primary bg-primary text-primary-foreground"
                    : inRange
                      ? cell.isSunday
                        ? sundayWorked > 0
                          ? "border-emerald-300 bg-emerald-50 text-emerald-950"
                          : "border-amber-200 bg-amber-50/90 text-amber-950"
                        : "border-primary/25 bg-primary/10 text-foreground"
                      : cell.isSunday
                        ? "border-border/70 bg-muted/45 text-foreground hover:border-amber-300 hover:bg-amber-50/60"
                        : "border-border/70 bg-background/60 text-foreground hover:border-primary/40 hover:bg-muted/40",
                )}
              >
                <div className="flex w-full items-center justify-between gap-1">
                  <span
                    className={cn(
                      "text-xs font-semibold tabular-nums",
                      isToday && !isEndpoint && "underline decoration-primary underline-offset-2",
                    )}
                  >
                    {dayNum}
                  </span>
                  {cell.isSunday && (
                    <span
                      className={cn(
                        "text-[10px] font-medium",
                        isEndpoint
                          ? "text-primary-foreground/85"
                          : sundayWorked > 0
                            ? "text-emerald-700"
                            : "text-amber-700/85",
                      )}
                    >
                      Sun
                    </span>
                  )}
                </div>

                {cell.isSunday ? (
                  <span
                    className={cn(
                      "w-full truncate text-[10px] leading-tight font-medium tabular-nums",
                      isEndpoint
                        ? "text-primary-foreground/90"
                        : sundayWorked > 0
                          ? "text-emerald-700"
                          : "text-muted-foreground",
                    )}
                  >
                    {sundayWorked > 0 ? `${sundayWorked} worked` : "Holiday"}
                  </span>
                ) : (
                  <span
                    className={cn(
                      "w-full truncate text-[10px] leading-tight",
                      isEndpoint ? "text-primary-foreground/80" : "text-transparent",
                    )}
                  >
                    {isStart && isEnd ? "Selected" : isStart ? "Start" : isEnd ? "End" : ""}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2.5 text-xs text-muted-foreground">
          <span>
            {pickAnchor
              ? `Start: ${fmtDate(pickAnchor)} — click an end date on the calendar`
              : "Click a start date, then an end date to calculate that period."}
          </span>
          <span>Sundays are holiday by default · paid if marked present</span>
        </div>
      </div>

      {/* Right: Period Breakdown & Sunday Rate Policy Console */}
      <div className="flex flex-col justify-between rounded-xl border border-border bg-card p-4 shadow-card lg:col-span-5">
        <div className="space-y-3.5">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <Calendar className="size-3.5 text-primary" />
              <span>Selected Payable Period</span>
            </div>
            <div className="mt-0.5 text-base font-bold text-primary tabular-nums">
              {fmtDate(startDate)} – {fmtDate(endDate)}
            </div>
            <div className="mt-0.5 text-xs text-muted-foreground tabular-nums">
              {totals.monSatCount} working {totals.monSatCount === 1 ? "day" : "days"} (Mon–Sat)
              {" · "}
              {totals.sundayCount} {totals.sundayCount === 1 ? "Sunday" : "Sundays"}
            </div>
          </div>

          {/* Sunday Special / Double Rate Control */}
          <div className="border-t border-border/70 pt-3">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-foreground">Sunday Present Pay Rule</span>
              <span className="text-xs text-muted-foreground tabular-nums">
                {sundayPolicyLabel}
              </span>
            </div>

            <div
              className="grid grid-cols-4 overflow-hidden rounded-md border border-border bg-background"
              role="group"
              aria-label="Sunday pay rate"
            >
              {[
                { label: "2× Double", mult: 2 },
                { label: "1.5×", mult: 1.5 },
                { label: "1× Normal", mult: 1 },
              ].map((opt) => {
                const active =
                  !customOpen &&
                  sundayPolicy.mode === "multiplier" &&
                  sundayPolicy.multiplier === opt.mult;
                return (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => {
                      setCustomOpen(false);
                      onChangeSundayPolicy({
                        mode: "multiplier",
                        multiplier: opt.mult,
                        fixedAmount: sundayPolicy.fixedAmount,
                      });
                    }}
                    className={cn(
                      "px-2 py-1.5 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer",
                      active
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:bg-muted/60",
                    )}
                  >
                    {opt.label}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setCustomOpen(true)}
                className={cn(
                  "px-2 py-1.5 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer",
                  customOpen
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-muted/60",
                )}
              >
                Custom
              </button>
            </div>

            {customOpen && (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <div className="flex overflow-hidden rounded-md border border-border bg-background text-xs">
                  <button
                    type="button"
                    onClick={() =>
                      onChangeSundayPolicy({
                        ...sundayPolicy,
                        mode: "multiplier",
                        multiplier: sundayPolicy.multiplier || 2,
                      })
                    }
                    className={cn(
                      "px-2.5 py-1 font-medium cursor-pointer",
                      sundayPolicy.mode === "multiplier"
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground",
                    )}
                  >
                    Multiplier (×)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeSundayPolicy({
                        ...sundayPolicy,
                        mode: "fixed",
                        fixedAmount: sundayPolicy.fixedAmount || 1000,
                      })
                    }
                    className={cn(
                      "px-2.5 py-1 font-medium cursor-pointer",
                      sundayPolicy.mode === "fixed"
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground",
                    )}
                  >
                    Fixed ₹/day
                  </button>
                </div>

                <Input
                  type="number"
                  min={0}
                  step="any"
                  aria-label={
                    sundayPolicy.mode === "fixed"
                      ? "Custom Sunday daily pay in rupees"
                      : "Custom Sunday rate multiplier"
                  }
                  value={
                    sundayPolicy.mode === "fixed"
                      ? sundayPolicy.fixedAmount || ""
                      : sundayPolicy.multiplier || ""
                  }
                  onChange={(e) => {
                    const val = Math.max(0, Number(e.target.value) || 0);
                    if (sundayPolicy.mode === "fixed") {
                      onChangeSundayPolicy({ ...sundayPolicy, fixedAmount: val });
                    } else {
                      onChangeSundayPolicy({ ...sundayPolicy, multiplier: val });
                    }
                  }}
                  className="h-8 w-28 bg-background text-right text-xs font-semibold tabular-nums"
                />
              </div>
            )}
          </div>

          {/* Monthly Deductions for Selected Period */}
          <div className="border-t border-border/70 pt-3">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-foreground">Period Deductions</span>
              <span className="text-[11px] text-muted-foreground">
                {isAutoFirstWeek ? "First week detected" : "Mid/late month"}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={deductPf}
                  onChange={(e) => onToggleDeductPf(e.target.checked)}
                  className="size-3.5 accent-primary"
                />
                <span className="font-medium text-foreground">Deduct PF (1st week)</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={deductCarry}
                  onChange={(e) => onToggleDeductCarry(e.target.checked)}
                  className="size-3.5 accent-primary"
                />
                <span className="font-medium text-foreground">Deduct Shortfall (C/F)</span>
              </label>
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Advances &amp; emergency repayments in selected dates are deducted automatically.
            </p>
          </div>

          {/* Period Totals Table */}
          <div className="border-t border-border/70 pt-2.5 text-sm">
            <div className="flex items-center justify-between py-1">
              <span className="text-muted-foreground">
                Regular Mon–Sat Pay ({totals.employeeCount} staff)
              </span>
              <span className="font-medium tabular-nums text-foreground">
                {inr(totals.totalRegular)}
              </span>
            </div>
            <div className="flex items-center justify-between py-1">
              <span className="text-muted-foreground">
                Sunday Present ({totals.sundayStaffCount} staff · {sundayPolicyLabel})
              </span>
              <span
                className={cn(
                  "font-medium tabular-nums",
                  totals.totalSunday > 0 ? "text-emerald-700" : "text-muted-foreground",
                )}
              >
                {totals.totalSunday > 0 ? `+ ${inr(totals.totalSunday)}` : "₹0.00"}
              </span>
            </div>
            {totals.totalIncentive > 0 && (
              <div className="flex items-center justify-between py-1">
                <span className="text-muted-foreground">Incentives</span>
                <span className="font-medium tabular-nums text-emerald-700">
                  + {inr(totals.totalIncentive)}
                </span>
              </div>
            )}
            {totals.totalPf > 0 && (
              <div className="flex items-center justify-between py-1">
                <span className="text-muted-foreground">PF (First Week)</span>
                <span className="font-medium tabular-nums text-destructive">
                  − {inr(totals.totalPf)}
                </span>
              </div>
            )}
            {totals.totalCarryForward > 0 && (
              <div className="flex items-center justify-between py-1">
                <span className="text-muted-foreground">Before-Month Carry Forward (C/F)</span>
                <span className="font-medium tabular-nums text-destructive">
                  − {inr(totals.totalCarryForward)}
                </span>
              </div>
            )}
            {totals.totalEmergency > 0 && (
              <div className="flex items-center justify-between py-1">
                <span className="text-muted-foreground">Emergency Repayment</span>
                <span className="font-medium tabular-nums text-destructive">
                  − {inr(totals.totalEmergency)}
                </span>
              </div>
            )}
            {totals.totalAdvances > 0 && (
              <div className="flex items-center justify-between py-1">
                <span className="text-muted-foreground">Advances in Period</span>
                <span className="font-medium tabular-nums text-destructive">
                  − {inr(totals.totalAdvances)}
                </span>
              </div>
            )}
            <div className="mt-1 flex items-center justify-between border-t border-border pt-2">
              <div>
                <div className="text-sm font-bold text-foreground">Net Weekly Payable</div>
                <div className="text-xs text-muted-foreground tabular-nums">
                  {totals.paidCount} of {totals.employeeCount} paid
                  {totals.savedCount > totals.paidCount
                    ? ` · ${totals.savedCount - totals.paidCount} saved pending`
                    : ""}
                </div>
              </div>
              <span className="text-xl font-bold text-primary tabular-nums">
                {inr(totals.totalNet)}
              </span>
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border/70 pt-3">
          <Button
            type="button"
            variant="outline"
            className="h-9 flex-1 bg-background text-xs font-semibold whitespace-nowrap"
            disabled={!ready || !hasEmployees || isBusy}
            onClick={onSaveSnapshot}
          >
            <Save className="size-3.5" />
            {busy === "weekly-save" ? "Saving…" : "Save Period"}
          </Button>
          <Button
            type="button"
            className="h-9 flex-1 text-xs font-semibold whitespace-nowrap"
            disabled={!ready || !hasEmployees || allPaid || isBusy}
            onClick={onMarkRangePaid}
          >
            <CheckCircle2 className="size-3.5" />
            {allPaid ? "All Paid" : busy === "weekly-pay-all" ? "Paying…" : "Mark Range Paid"}
          </Button>
        </div>
      </div>
    </section>
  );
}
