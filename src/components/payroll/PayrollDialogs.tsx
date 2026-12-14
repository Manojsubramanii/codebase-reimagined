import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  MessageCircle,
  Printer,
  RotateCcw,
  Save,
} from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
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
import {
  WEEKS,
  buildWhatsAppMessage,
  cleanWhatsAppPhone,
  defaultRefNo,
  formatPaymentDate,
  type PayrollEmployeeRow,
  type WeekNumber,
} from "./payrollTypes";

/* ------------------------------------------------------------------ */
/* Employee Payroll Detail Dialog                                      */
/* ------------------------------------------------------------------ */

export function EmployeePayrollDialog({
  row,
  month,
  busy,
  onClose,
  onSave,
  onMarkPaidClick,
  onEditRefClick,
  onPrintPayslip,
  onUndo,
}: {
  row: PayrollEmployeeRow | null;
  month: string;
  busy: boolean;
  onClose: () => void;
  onSave: (row: PayrollEmployeeRow) => void;
  onMarkPaidClick: (row: PayrollEmployeeRow) => void;
  onEditRefClick: (row: PayrollEmployeeRow) => void;
  onPrintPayslip: (row: PayrollEmployeeRow) => void;
  onUndo: (row: PayrollEmployeeRow) => void;
}) {
  if (!row) return null;
  const v = row.slip;
  const sp = row.saved;

  return (
    <Dialog open={!!row} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto bg-card">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center justify-between gap-2 pr-6 text-primary">
            <span>{row.rec.employee.name}</span>
            <span className="text-xs font-medium text-muted-foreground">
              {fmtMonth(month)}
            </span>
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
                <div className="text-[11px] font-medium text-muted-foreground">
                  Week {w}
                </div>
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
                  {amt === null
                    ? "Off"
                    : isPaid
                      ? "Paid"
                      : sp
                        ? "Pending"
                        : "Draft"}
                </div>
              </div>
            );
          })}
        </div>

        {/* Full Maayon salary calculation */}
        <div className="rounded-lg border border-border bg-background/50 px-3.5 py-2.5">
          <Row label="Base salary" value={inr(v.baseSalary)} />
          <Row label={`Eligible (${v.eligibleDays} days)`} value={inr(v.eligibleBase)} />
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
            <span className="font-semibold tabular-nums">
              {formatPaymentDate(row.paymentDate)}
            </span>
          </div>
          <div>
            <span className="text-muted-foreground">Ref No.: </span>
            <span className="font-mono font-semibold">{row.refNo || "—"}</span>
          </div>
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
              onClick={() => onEditRefClick(row)}
            >
              Edit Ref / Date
            </Button>
          )}
          <Button type="button" variant="outline" onClick={() => onPrintPayslip(row)}>
            <Printer />
            Payslip
          </Button>
          {sp && (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => onUndo(row)}
            >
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
/* Payment Date & Ref No. Dialog (Mark Paid / Week Pay / Edit Ref)     */
/* ------------------------------------------------------------------ */

export type PaymentPromptState =
  | { kind: "employee-pay"; row: PayrollEmployeeRow }
  | { kind: "employee-edit"; row: PayrollEmployeeRow }
  | { kind: "week-pay"; week: WeekNumber }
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
  onConfirm: (data: { paidOn: string; refNo: string }) => void;
}) {
  const [paidOn, setPaidOn] = useState(todayISO());
  const [refNo, setRefNo] = useState("");

  useEffect(() => {
    if (!prompt) return;
    if (prompt.kind === "week-pay") {
      setPaidOn(todayISO());
      setRefNo(`WK${prompt.week}-${month.replace("-", "").slice(2)}`);
    } else {
      setPaidOn(prompt.row.paymentDate || todayISO());
      setRefNo(prompt.row.refNo || defaultRefNo(month, prompt.row.index));
    }
  }, [prompt, month]);

  if (!prompt) return null;

  const title =
    prompt.kind === "week-pay"
      ? `Mark Week ${prompt.week} as Paid`
      : prompt.kind === "employee-edit"
        ? `Update Payment Details — ${prompt.row.rec.employee.name}`
        : `Mark Salary Paid — ${prompt.row.rec.employee.name}`;

  const desc =
    prompt.kind === "week-pay"
      ? `Record payment date and transaction reference for Week ${prompt.week} (${fmtMonth(month)}).`
      : `Confirm payment date and transaction reference number (${inr(prompt.row.slip.netSalary)}).`;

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
            onConfirm({ paidOn: paidOn || todayISO(), refNo: refNo.trim() });
          }}
        >
          <div>
            <label className="mb-1 block text-xs font-semibold text-foreground">
              Payment Date
            </label>
            <Input
              type="date"
              value={paidOn}
              onChange={(e) => setPaidOn(e.target.value)}
              className="bg-background"
              required
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-foreground">
              Transaction / Reference No.
            </label>
            <Input
              type="text"
              value={refNo}
              onChange={(e) => setRefNo(e.target.value)}
              placeholder="e.g. TXN00123 or UPI Ref"
              className="bg-background font-mono"
            />
          </div>

          <DialogFooter className="gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              <CheckCircle2 />
              {busy ? "Saving…" : prompt.kind === "employee-edit" ? "Update Details" : "Confirm Paid"}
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
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setCopiedId(null);
    }
  }, [open]);

  const copyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      toast.success("Message copied to clipboard.");
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
    } catch {
      toast.error("Could not copy message.");
    }
  };

  const copyAll = async () => {
    const all = rows
      .map(
        (r) =>
          `--- ${r.rec.employee.name} (${r.rec.employee.phone || "No phone"}) ---\n${buildWhatsAppMessage({
            template,
            includeDetails,
            row: r,
            month,
          })}`,
      )
      .join("\n\n");
    await copyText("__all__", all);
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
            Click &ldquo;Send on WhatsApp&rdquo; for each employee to open their pre-filled message in WhatsApp.
          </DialogDescription>
        </DialogHeader>

        <div className="flex items-center justify-between gap-2 border-b border-border pb-3">
          <span className="text-xs text-muted-foreground">
            {rows.length} employee{rows.length === 1 ? "" : "s"} in list ·{" "}
            {Object.values(sentIds).filter(Boolean).length} opened
          </span>
          <Button type="button" size="sm" variant="outline" onClick={copyAll}>
            {copiedId === "__all__" ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
            Copy All Messages
          </Button>
        </div>

        <div className="space-y-2.5">
          {rows.map((r) => {
            const phone = cleanWhatsAppPhone(r.rec.employee.phone);
            const msg = buildWhatsAppMessage({
              template,
              includeDetails,
              row: r,
              month,
            });
            const href = phone
              ? `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`
              : undefined;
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

                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-8 text-xs"
                      onClick={() => copyText(r.rec.employee.id, msg)}
                    >
                      {copiedId === r.rec.employee.id ? (
                        <Check className="size-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="size-3.5" />
                      )}
                      Copy
                    </Button>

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
                          onClick={() =>
                            setSentIds((prev) => ({
                              ...prev,
                              [r.rec.employee.id]: true,
                            }))
                          }
                        >
                          {sent ? <Check className="size-3.5" /> : <ExternalLink className="size-3.5" />}
                          {sent ? "Opened" : "Send on WhatsApp"}
                        </a>
                      </Button>
                    ) : (
                      <span className="rounded-md bg-muted px-2.5 py-1 text-xs text-muted-foreground">
                        Add phone to send
                      </span>
                    )}
                  </div>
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
