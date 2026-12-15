import {
  Check,
  CheckCircle2,
  ExternalLink,
  MessageCircle,
  Printer,
  RotateCcw,
  Save,
  Send,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Row } from "@/components/ui-bits";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { fmtDate, fmtMonth, inr, todayISO } from "@/lib/calc";
import { buildWhatsAppUrl } from "@/lib/whatsapp";
import {
  WEEKS,
  buildWhatsAppMessage,
  formatPaymentDate,
  type PayrollEmployeeRow,
  type WeekNumber,
} from "./payrollTypes";
import type { WeeklyRangeEmployeeRow } from "./WeeklyPayTable";

/* ------------------------------------------------------------------ */
/* Employee Payroll Detail Dialog                                      */
/* ------------------------------------------------------------------ */

export function EmployeePayrollDialog({
  row,
  month,
  busy,
  onClose,
  onSave,
  onSaveIncentive,
  onMarkPaidClick,
  onEditDateClick,
  onPrintPayslip,
  onUndo,
}: {
  row: PayrollEmployeeRow | null;
  month: string;
  busy: boolean;
  onClose: () => void;
  onSave: (row: PayrollEmployeeRow) => void;
  onSaveIncentive: (row: PayrollEmployeeRow, incentive: number) => void;
  onMarkPaidClick: (row: PayrollEmployeeRow) => void;
  onEditDateClick: (row: PayrollEmployeeRow) => void;
  onPrintPayslip: (row: PayrollEmployeeRow) => void;
  onUndo: (row: PayrollEmployeeRow) => void;
}) {
  const [incInput, setIncInput] = useState("");

  useEffect(() => {
    if (!row) return;
    const cur = row.slip.incentive ?? 0;
    setIncInput(cur > 0 ? String(cur) : "");
  }, [row]);

  if (!row) return null;
  const v = row.slip;
  const sp = row.saved;
  const currentIncentive = v.incentive ?? 0;
  const parsedInc = Math.max(0, Number(incInput) || 0);
  const incDirty = parsedInc !== currentIncentive;

  return (
    <Dialog open={!!row} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto bg-card">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center justify-between gap-2 pr-6 text-primary">
            <span>{row.rec.employee.name}</span>
            <span className="text-xs font-medium text-muted-foreground">{fmtMonth(month)}</span>
          </DialogTitle>
          <DialogDescription>
            {row.rec.role ? `${row.rec.role} · ` : ""}
            {row.rec.employee.phone || "No phone number"}
          </DialogDescription>
        </DialogHeader>

        {/* Week 1 - 4 breakdown */}
        <div className="grid grid-cols-2 gap-2 rounded-lg border border-border bg-muted/40 p-2.5 sm:grid-cols-4">
          {WEEKS.map((w) => {
            const amt = row.weekAmounts[w];
            const isPaid = row.status === "paid" || row.paidWeeks.includes(w);
            return (
              <div
                key={w}
                className="rounded-md border border-border/70 bg-card px-2.5 py-2 text-center"
              >
                <div className="text-[11px] font-medium text-muted-foreground">Week {w}</div>
                <div className="mt-0.5 text-sm font-bold tabular-nums text-foreground">
                  {amt === null ? "—" : inr(amt)}
                </div>
                <div
                  className={`mt-0.5 text-[10px] font-semibold ${
                    amt === null
                      ? "text-muted-foreground"
                      : isPaid
                        ? "text-emerald-700"
                        : sp
                          ? "text-amber-700"
                          : "text-slate-500"
                  }`}
                >
                  {amt === null ? "Off" : isPaid ? "Paid" : sp ? "Pending" : "Draft"}
                </div>
              </div>
            );
          })}
        </div>

        {/* Full Maayon salary calculation */}
        <div className="rounded-lg border border-border bg-background/50 px-3.5 py-2.5">
          <Row label="Base salary" value={inr(v.baseSalary)} />
          <Row label={`Eligible (${v.eligibleDays} days)`} value={inr(v.eligibleBase)} />
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/50 py-1.5 text-sm">
            <span className="text-muted-foreground">Incentives</span>
            <div className="flex items-center gap-1.5">
              <div className="relative w-28">
                <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                  ₹
                </span>
                <Input
                  type="number"
                  min={0}
                  step="any"
                  value={incInput}
                  onChange={(e) => setIncInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && incDirty && !busy) {
                      e.preventDefault();
                      onSaveIncentive(row, parsedInc);
                    }
                  }}
                  placeholder="0"
                  aria-label="Incentive amount"
                  className="h-7 bg-card pl-5 pr-2 text-right text-xs tabular-nums"
                />
              </div>
              {incDirty && (
                <Button
                  type="button"
                  size="sm"
                  className="h-7 px-2.5 text-xs"
                  disabled={busy}
                  onClick={() => onSaveIncentive(row, parsedInc)}
                >
                  Apply
                </Button>
              )}
            </div>
          </div>
          <Row label="PF" value={`− ${inr(v.pf)}`} />
          <Row
            label={`Leave (${v.fullLeave} full, ${v.halfLeave} half)`}
            value={`− ${inr(v.leaveDeduction)}`}
          />
          {v.leaveLines.length > 0 && (
            <div className="pl-3 pb-1 text-xs text-muted-foreground">
              {v.leaveLines
                .map((l) => `${fmtDate(l.date)} (${l.kind === "full" ? "Full" : "Half"})`)
                .join(" · ")}
            </div>
          )}

          <Row label="Advances" value={`− ${inr(v.previousDeduction)}`} />
          {v.advanceLines.map((l) => (
            <div key={l.id} className="pl-3 pb-1 text-xs text-muted-foreground">
              {fmtDate(l.date)}
              {l.note ? ` · ${l.note}` : ""} — {inr(l.amount)}
            </div>
          ))}

          <Row label="Emergency repayment" value={`− ${inr(v.emergencyDeduction)}`} />
          {v.emergencyLines.map((l) => (
            <div key={l.advanceId} className="pl-3 pb-1 text-xs text-muted-foreground">
              {l.paused ? "Paused this month · " : `${inr(l.amount)} · `}
              of {inr(l.total)} given {fmtDate(l.givenOn)} · balance after {inr(l.balanceAfter)}
            </div>
          ))}

          {v.carryIn > 0 && (
            <>
              <Row label="Previous month shortfall" value={`− ${inr(v.carryIn)}`} />
              <div className="pl-3 pb-1 text-xs text-muted-foreground">
                Not covered by last month&apos;s salary
              </div>
            </>
          )}

          <Row label="Net salary" value={inr(v.netSalary)} strong />
        </div>

        {v.shortfall > 0 && (
          <p className="rounded-md bg-danger-soft p-2.5 text-xs text-destructive">
            Deductions exceed salary. {inr(v.shortfall)} will carry forward to next month.
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs">
          <div>
            <span className="text-muted-foreground">Payment Date: </span>
            <span className="font-semibold tabular-nums">{formatPaymentDate(row.paymentDate)}</span>
          </div>
          {currentIncentive > 0 && (
            <div>
              <span className="text-muted-foreground">Incentives: </span>
              <span className="font-semibold text-emerald-700 tabular-nums">
                + {inr(currentIncentive)}
              </span>
            </div>
          )}
        </div>

        <DialogFooter className="gap-2 sm:gap-2">
          {!sp && (
            <Button type="button" disabled={busy} onClick={() => onSave(row)}>
              <Save />
              Save Record
            </Button>
          )}
          {sp && row.status !== "paid" && (
            <Button type="button" disabled={busy} onClick={() => onMarkPaidClick(row)}>
              <CheckCircle2 />
              Mark as Paid
            </Button>
          )}
          {sp && row.status === "paid" && (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => onEditDateClick(row)}
            >
              Edit Payment Date
            </Button>
          )}
          <Button type="button" variant="outline" onClick={() => onPrintPayslip(row)}>
            <Printer />
            Payslip
          </Button>
          {sp && (
            <Button type="button" variant="outline" disabled={busy} onClick={() => onUndo(row)}>
              <RotateCcw />
              Undo
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* Payment Date Dialog (Mark Paid / Week Pay / Edit Date)              */
/* ------------------------------------------------------------------ */

export type PaymentPromptState =
  | { kind: "employee-pay"; row: PayrollEmployeeRow }
  | { kind: "employee-edit"; row: PayrollEmployeeRow }
  | { kind: "week-pay"; week: WeekNumber }
  | { kind: "weekly-range-pay"; row: WeeklyRangeEmployeeRow }
  | { kind: "weekly-range-edit"; row: WeeklyRangeEmployeeRow }
  | {
      kind: "weekly-range-pay-all";
      startDate: string;
      endDate: string;
      count: number;
      totalNet: number;
    }
  | null;

export function PaymentRefDialog({
  prompt,
  month,
  busy,
  onClose,
  onConfirm,
}: {
  prompt: PaymentPromptState;
  month: string;
  busy: boolean;
  onClose: () => void;
  onConfirm: (data: { paidOn: string }) => void;
}) {
  const [paidOn, setPaidOn] = useState(todayISO());

  useEffect(() => {
    if (!prompt) return;
    if (prompt.kind === "week-pay" || prompt.kind === "weekly-range-pay-all") {
      setPaidOn(todayISO());
    } else if (prompt.kind === "weekly-range-pay" || prompt.kind === "weekly-range-edit") {
      setPaidOn(prompt.row.paymentDate || todayISO());
    } else {
      setPaidOn(prompt.row.paymentDate || todayISO());
    }
  }, [prompt, month]);

  if (!prompt) return null;

  const title =
    prompt.kind === "week-pay"
      ? `Mark Week ${prompt.week} as Paid`
      : prompt.kind === "weekly-range-pay-all"
        ? `Mark Weekly Period Paid`
        : prompt.kind === "weekly-range-edit"
          ? `Update Payment Date — ${prompt.row.rec.employee.name}`
          : prompt.kind === "weekly-range-pay"
            ? `Mark Weekly Pay Paid — ${prompt.row.rec.employee.name}`
            : prompt.kind === "employee-edit"
              ? `Update Payment Date — ${prompt.row.rec.employee.name}`
              : `Mark Salary Paid — ${prompt.row.rec.employee.name}`;

  const desc =
    prompt.kind === "week-pay"
      ? `Record payment date for Week ${prompt.week} (${fmtMonth(month)}).`
      : prompt.kind === "weekly-range-pay-all"
        ? `Mark ${prompt.count} employee${prompt.count === 1 ? "" : "s"} paid for ${fmtDate(prompt.startDate)} – ${fmtDate(prompt.endDate)} (${inr(prompt.totalNet)}).`
        : prompt.kind === "weekly-range-pay" || prompt.kind === "weekly-range-edit"
          ? `Confirm payment date (${inr(prompt.row.calc.netPayable)}).`
          : `Confirm payment date (${inr(prompt.row.slip.netSalary)}).`;

  return (
    <Dialog open={!!prompt} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md bg-card">
        <DialogHeader>
          <DialogTitle className="text-primary">{title}</DialogTitle>
          <DialogDescription>{desc}</DialogDescription>
        </DialogHeader>

        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            onConfirm({ paidOn: paidOn || todayISO() });
          }}
        >
          <div>
            <label className="mb-1 block text-xs font-semibold text-foreground">Payment Date</label>
            <Input
              type="date"
              value={paidOn}
              onChange={(e) => setPaidOn(e.target.value)}
              className="bg-background"
              required
            />
          </div>

          <DialogFooter className="gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              <CheckCircle2 />
              {busy
                ? "Saving…"
                : prompt.kind === "employee-edit" || prompt.kind === "weekly-range-edit"
                  ? "Update Date"
                  : "Confirm Paid"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* WhatsApp Send Queue Dialog (no window.open — direct wa.me links)    */
/* ------------------------------------------------------------------ */

export function WhatsAppQueueDialog({
  open,
  rows,
  month,
  template,
  includeDetails,
  onClose,
}: {
  open: boolean;
  rows: PayrollEmployeeRow[];
  month: string;
  template: string;
  includeDetails: boolean;
  onClose: () => void;
}) {
  const [sentIds, setSentIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!open) {
      setSentIds({});
    }
  }, [open]);

  const items = useMemo(
    () =>
      rows.map((r) => {
        const msg = buildWhatsAppMessage({
          template,
          includeDetails,
          row: r,
          month,
        });
        const href = buildWhatsAppUrl(r.rec.employee.phone, msg);
        return { row: r, msg, href };
      }),
    [rows, template, includeDetails, month],
  );

  const sendableItems = items.filter((item) => Boolean(item.href));
  const pendingItems = sendableItems.filter((item) => !sentIds[item.row.rec.employee.id]);
  const nextItem = pendingItems[0];
  const openedCount = sendableItems.length - pendingItems.length;

  const markOpened = (id: string) => {
    setTimeout(() => {
      setSentIds((prev) => ({
        ...prev,
        [id]: true,
      }));
    }, 0);
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[88vh] max-w-2xl overflow-y-auto bg-card">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-primary">
            <MessageCircle className="size-5 text-emerald-600" />
            WhatsApp Payroll Messages · {fmtMonth(month)}
          </DialogTitle>
          <DialogDescription>
            Send each employee individually on WhatsApp using &ldquo;Send on WhatsApp&rdquo;.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2.5 border-b border-border pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-muted-foreground">
              {rows.length} employee{rows.length === 1 ? "" : "s"} · {openedCount} of{" "}
              {sendableItems.length} sent
            </span>
            {openedCount > 0 && (
              <Button type="button" size="sm" variant="ghost" onClick={() => setSentIds({})}>
                <RotateCcw className="size-3.5" />
                Reset
              </Button>
            )}
          </div>

          {sendableItems.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2.5">
              {nextItem && nextItem.href ? (
                <>
                  <div className="text-xs">
                    <span className="font-semibold text-emerald-950">
                      Next ({openedCount + 1} of {sendableItems.length}):{" "}
                      {nextItem.row.rec.employee.name}
                    </span>
                    <span className="ml-2 text-emerald-800">{nextItem.row.rec.employee.phone}</span>
                  </div>
                  <Button
                    asChild
                    size="sm"
                    className="h-8 bg-emerald-700 text-xs font-semibold text-white hover:bg-emerald-800"
                  >
                    <a
                      href={nextItem.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => markOpened(nextItem.row.rec.employee.id)}
                    >
                      <Send className="size-3.5" />
                      Send on WhatsApp ({openedCount + 1}/{sendableItems.length})
                    </a>
                  </Button>
                </>
              ) : (
                <div className="flex w-full items-center justify-between gap-2 text-xs font-semibold text-emerald-800">
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="size-4" />
                    All {sendableItems.length} employee WhatsApp messages sent!
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 bg-white text-xs"
                    onClick={() => setSentIds({})}
                  >
                    Send Again
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="space-y-2.5">
          {items.map(({ row: r, msg, href }) => {
            const sent = sentIds[r.rec.employee.id];

            return (
              <div
                key={r.rec.employee.id}
                className="rounded-lg border border-border bg-background/60 p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-foreground">
                      {r.rec.employee.name}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {r.rec.employee.phone ? r.rec.employee.phone : "No phone number saved"} ·{" "}
                      <span className="font-medium tabular-nums">{inr(r.slip.netSalary)}</span>
                    </div>
                  </div>

                  {href ? (
                    <Button
                      asChild
                      size="sm"
                      className={`h-8 text-xs text-white ${
                        sent
                          ? "bg-emerald-800 hover:bg-emerald-900"
                          : "bg-emerald-600 hover:bg-emerald-700"
                      }`}
                    >
                      <a
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => markOpened(r.rec.employee.id)}
                      >
                        {sent ? (
                          <Check className="size-3.5" />
                        ) : (
                          <ExternalLink className="size-3.5" />
                        )}
                        {sent ? "Sent" : "Send on WhatsApp"}
                      </a>
                    </Button>
                  ) : (
                    <span className="rounded-md bg-muted px-2.5 py-1 text-xs text-muted-foreground">
                      Add phone to send
                    </span>
                  )}
                </div>

                <pre className="mt-2 whitespace-pre-wrap rounded-md bg-muted/50 px-2.5 py-2 font-sans text-xs text-muted-foreground">
                  {msg}
                </pre>
              </div>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* Rollback Paid Payroll Dialog                                        */
/* ------------------------------------------------------------------ */

export function RollbackPaidDialog({
  open,
  paidCount,
  month,
  busy,
  onClose,
  onRollbackToFirstTwoWeeks,
  onRollbackToPending,
}: {
  open: boolean;
  paidCount: number;
  month: string;
  busy: boolean;
  onClose: () => void;
  onRollbackToFirstTwoWeeks: () => void;
  onRollbackToPending: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(v) => !v && !busy && onClose()}>
      <DialogContent className="max-w-md bg-card">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-primary">
            <RotateCcw className="size-5 text-amber-600" />
            Rollback Paid Status · {fmtMonth(month)}
          </DialogTitle>
          <DialogDescription>
            {paidCount} employee payroll record{paidCount === 1 ? " is" : "s are"} currently marked
            as Paid. Choose how to roll back their status:
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2.5 py-1 text-xs text-muted-foreground">
          <div className="rounded-lg border border-sky-200 bg-sky-50/70 p-3 text-sky-950">
            <div className="font-semibold">Keep First 2 Weeks Paid (Partial)</div>
            <p className="mt-0.5 text-sky-800">
              Sets Monthly Payroll status to <strong>Partial</strong> with Week 1 &amp; Week 2 kept
              as Paid and Week 3 &amp; Week 4 reopened as Pending.
            </p>
          </div>
          <div className="rounded-lg border border-border bg-muted/40 p-3">
            <div className="font-semibold text-foreground">Reset All Weeks to Pending</div>
            <p className="mt-0.5">
              Sets Monthly Payroll status to <strong>Pending</strong> with all 4 weeks unpaid.
            </p>
          </div>
        </div>

        <DialogFooter className="flex-col gap-2 sm:flex-col">
          <Button
            type="button"
            className="w-full bg-primary text-primary-foreground hover:bg-primary/90"
            disabled={busy || paidCount === 0}
            onClick={onRollbackToFirstTwoWeeks}
          >
            <RotateCcw className="size-4" />
            {busy ? "Rolling back…" : "Keep First 2 Weeks Paid (Partial)"}
          </Button>
          <div className="flex w-full gap-2">
            <Button
              type="button"
              variant="outline"
              className="flex-1"
              disabled={busy || paidCount === 0}
              onClick={onRollbackToPending}
            >
              Reset to Pending
            </Button>
            <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>
              Cancel
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* Employee Incentive Dialog                                           */
/* ------------------------------------------------------------------ */

export function IncentiveDialog({
  row,
  month,
  busy,
  onClose,
  onSave,
}: {
  row: PayrollEmployeeRow | null;
  month: string;
  busy: boolean;
  onClose: () => void;
  onSave: (row: PayrollEmployeeRow, incentive: number) => void;
}) {
  const [amount, setAmount] = useState("");

  useEffect(() => {
    if (!row) return;
    const cur = row.slip.incentive ?? 0;
    setAmount(cur > 0 ? String(cur) : "");
  }, [row]);

  if (!row) return null;

  const current = row.slip.incentive ?? 0;
  const parsed = Math.max(0, Math.round((Number(amount) || 0) * 100) / 100);
  const deductions =
    row.slip.pf +
    row.slip.leaveDeduction +
    row.slip.previousDeduction +
    row.slip.emergencyDeduction +
    row.slip.carryIn;
  const previewNet = Math.max(
    0,
    Math.round((row.slip.eligibleBase + parsed - deductions) * 100) / 100,
  );

  return (
    <Dialog open={!!row} onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="max-w-md bg-card">
        <DialogHeader>
          <DialogTitle className="text-primary">Incentive — {row.rec.employee.name}</DialogTitle>
          <DialogDescription>
            Add or update incentive for {fmtMonth(month)}. This is added directly to net salary.
          </DialogDescription>
        </DialogHeader>

        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            onSave(row, parsed);
          }}
        >
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-foreground">
              Incentive Amount (₹)
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-medium text-muted-foreground">
                ₹
              </span>
              <Input
                type="number"
                min={0}
                step="any"
                autoFocus
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0"
                className="h-11 bg-background pl-7 text-base font-semibold tabular-nums"
              />
            </div>

            <div className="mt-2 flex flex-wrap gap-1.5">
              {[250, 500, 1000, 2000].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setAmount(String(parsed + preset))}
                  className="rounded-md border border-border bg-muted/50 px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-muted cursor-pointer"
                >
                  + {inr(preset)}
                </button>
              ))}
              {parsed > 0 && (
                <button
                  type="button"
                  onClick={() => setAmount("")}
                  className="ml-auto rounded-md border border-border px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          <div className="rounded-lg border border-border bg-muted/40 p-3 text-xs space-y-1">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Eligible base salary</span>
              <span className="font-medium tabular-nums">{inr(row.slip.eligibleBase)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Current net salary</span>
              <span className="font-medium tabular-nums">{inr(row.slip.netSalary)}</span>
            </div>
            <div className="flex justify-between border-t border-border pt-1.5 text-sm font-bold text-primary">
              <span>Updated net salary</span>
              <span className="tabular-nums">{inr(previewNet)}</span>
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              <Save className="size-4" />
              {busy ? "Saving…" : current > 0 ? "Update Incentive" : "Add Incentive"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function WeeklyIncentiveDialog({
  row,
  busy,
  onClose,
  onSave,
}: {
  row: WeeklyRangeEmployeeRow | null;
  busy: boolean;
  onClose: () => void;
  onSave: (row: WeeklyRangeEmployeeRow, incentive: number) => void;
}) {
  const [amount, setAmount] = useState("");

  useEffect(() => {
    if (!row) return;
    const cur = row.calc.incentive;
    setAmount(cur > 0 ? String(cur) : "");
  }, [row]);

  if (!row) return null;

  const current = row.calc.incentive;
  const parsed = Math.max(0, Math.round((Number(amount) || 0) * 100) / 100);
  const previewNet = Math.max(
    0,
    Math.round(
      (row.calc.regularPay +
        row.calc.sundayPay +
        parsed -
        row.calc.pfDeduction -
        row.calc.carryForward -
        row.calc.emergencyDeduction -
        row.calc.advancesDeduction) *
        100,
    ) / 100,
  );

  return (
    <Dialog open={!!row} onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="max-w-md bg-card">
        <DialogHeader>
          <DialogTitle className="text-primary">
            Weekly Incentive — {row.rec.employee.name}
          </DialogTitle>
          <DialogDescription>
            {fmtDate(row.calc.startDate)} – {fmtDate(row.calc.endDate)}
          </DialogDescription>
        </DialogHeader>

        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            onSave(row, parsed);
          }}
        >
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-foreground">
              Incentive Amount (₹)
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-medium text-muted-foreground">
                ₹
              </span>
              <Input
                type="number"
                min={0}
                step="any"
                autoFocus
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0"
                className="h-11 bg-background pl-7 text-base font-semibold tabular-nums"
              />
            </div>

            <div className="mt-2 flex flex-wrap gap-1.5">
              {[250, 500, 1000, 2000].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setAmount(String(parsed + preset))}
                  className="rounded-md border border-border bg-muted/50 px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-muted cursor-pointer"
                >
                  + {inr(preset)}
                </button>
              ))}
              {parsed > 0 && (
                <button
                  type="button"
                  onClick={() => setAmount("")}
                  className="ml-auto rounded-md border border-border px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          <div className="space-y-1 rounded-lg border border-border bg-muted/40 p-3 text-xs">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Mon–Sat + Sunday Pay</span>
              <span className="font-medium tabular-nums">
                {inr(row.calc.regularPay + row.calc.sundayPay)}
              </span>
            </div>
            {row.calc.pfDeduction > 0 && (
              <div className="flex justify-between text-destructive">
                <span>PF (First Week)</span>
                <span className="font-medium tabular-nums">− {inr(row.calc.pfDeduction)}</span>
              </div>
            )}
            {row.calc.carryForward > 0 && (
              <div className="flex justify-between text-destructive">
                <span>Before-Month C/F</span>
                <span className="font-medium tabular-nums">− {inr(row.calc.carryForward)}</span>
              </div>
            )}
            {row.calc.emergencyDeduction > 0 && (
              <div className="flex justify-between text-destructive">
                <span>Emergency Repayment</span>
                <span className="font-medium tabular-nums">
                  − {inr(row.calc.emergencyDeduction)}
                </span>
              </div>
            )}
            {row.calc.advancesDeduction > 0 && (
              <div className="flex justify-between text-destructive">
                <span>Advances</span>
                <span className="font-medium tabular-nums">
                  − {inr(row.calc.advancesDeduction)}
                </span>
              </div>
            )}
            <div className="flex justify-between border-t border-border pt-1.5 text-sm font-bold text-primary">
              <span>Updated Net Payable</span>
              <span className="tabular-nums">{inr(previewNet)}</span>
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              <Save className="size-4" />
              {busy ? "Saving…" : current > 0 ? "Update Incentive" : "Add Incentive"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
