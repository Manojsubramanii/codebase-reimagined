import { createFileRoute } from "@tanstack/react-router";
import { AlertTriangle, Trash2, X } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { PageHeader, EmptyState } from "@/components/AppShell";
import { Field, Panel, Pill, Row, Sel, pageHead } from "@/components/ui-bits";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/useAuth";
import { logAudit } from "@/lib/audit";
import { emergencyStatus, fmtDate, fmtMonth, inr, round2, thisMonth } from "@/lib/calc";
import type { EmergencyRepayment } from "@/lib/types";
import { useEmployees } from "@/services/employeeService";
import {
  addEmergencyAdvance,
  deleteEmergencyAdvance,
  deleteRepayment,
  emergencyError,
  recordRepayment,
  setPaused,
  useEmergencies,
  type EmergencyRecord,
} from "@/services/emergencyService";

export const Route = createFileRoute("/_app/emergency")({
  head: pageHead("Emergency Advances", "Emergency money given to employees and what they have repaid."),
  component: EmergencyPage,
});

type Item = { a: EmergencyRecord; reps: EmergencyRepayment[]; repaid: number; owed: number };

function EmergencyPage() {
  const { role, ready } = useAuth();
  const isOwner = role === "owner";

  const emg = useEmergencies();
  const emps = useEmployees();

  const [filterEmp, setFilterEmp] = useState("");
  const [show, setShow] = useState<"open" | "all">("open");

  // New advance form
  const [fEmp, setFEmp] = useState("");
  const [fAmount, setFAmount] = useState("");
  const [fMonthly, setFMonthly] = useState("");
  const [fMonths, setFMonths] = useState("");
  const [fStart, setFStart] = useState(thisMonth());
  const [busy, setBusy] = useState(false);

  const loading = !ready || emg.loading || emps.loading;

  const sortedEmployees = useMemo(
    () => emps.items.map((r) => r.employee).sort((a, b) => a.name.localeCompare(b.name)),
    [emps.items],
  );
  const names = useMemo(() => new Map(sortedEmployees.map((e) => [e.id, e.name])), [sortedEmployees]);
  const nameOf = (a: { employeeId: string; employeeName: string }) =>
    names.get(a.employeeId) || a.employeeName || "Unknown";

  const items: Item[] = useMemo(
    () =>
      emg.advances
        .map((a) => {
          const reps = emg.repayments
            .filter((r) => r.advanceId === a.id)
            .sort((x, y) => y.month.localeCompare(x.month));
          const repaid = round2(reps.reduce((t, r) => t + r.amount, 0));
          const owed = Math.max(0, round2(emergencyStatus(a, emg.repayments).outstanding));
          return { a, reps, repaid, owed };
        })
        .sort((x, y) => y.a.startMonth.localeCompare(x.a.startMonth) || y.a.createdAt.localeCompare(x.a.createdAt)),
    [emg.advances, emg.repayments],
  );

  const forEmp = items.filter((i) => !filterEmp || i.a.employeeId === filterEmp);
  const visible = forEmp.filter((i) => show === "all" || i.owed > 0);
  const given = round2(forEmp.reduce((t, i) => t + i.a.amount, 0));
  const repaid = round2(forEmp.reduce((t, i) => t + i.repaid, 0));
  const owed = round2(forEmp.reduce((t, i) => t + i.owed, 0));

  const addAdvance = async (): Promise<any> => {
    const amount = round2(Number(fAmount));
    const monthly = round2(Number(fMonthly));
    const months = Number(fMonths);
    if (!fEmp) return toast.error("Choose an employee.");
    if (!(amount > 0)) return toast.error("Enter the emergency amount.");
    if (!(monthly > 0)) return toast.error("Enter the monthly repayment.");
    if (monthly > amount) return toast.error("Monthly repayment cannot exceed the amount.");
    if (!Number.isInteger(months) || months < 1 || months > 120) return toast.error("Enter the duration in whole months.");
    if (!/^\d{4}-\d{2}$/.test(fStart)) return toast.error("Choose a start month.");
    if (items.some((i) => i.a.employeeId === fEmp && i.owed > 0)) {
      return toast.error("This employee still owes an earlier emergency advance.");
    }
    const employeeName = names.get(fEmp) ?? "";
    setBusy(true);
    try {
      await addEmergencyAdvance({
        employeeId: fEmp,
        employeeName,
        amount,
        monthlyRepayment: monthly,
        durationMonths: months,
        startMonth: fStart,
      });
      void logAudit("Emergency advance given", `${employeeName} · ${inr(amount)}`);
      toast.success("Emergency advance saved.");
      setFAmount(""); setFMonthly(""); setFMonths(""); setFStart(thisMonth());
    } catch (e) {
      toast.error(emergencyError(e));
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <p className="py-8 text-center text-muted-foreground">Loading…</p>;

  const loadError = emg.error || emps.error;

  return (
    <>
      <PageHeader title="Emergency Advances" subtitle={`${inr(owed)} still owed`} />

      {loadError && <p className="mb-3 text-sm text-destructive">{loadError}</p>}

      <Panel title="Summary" className="mb-4">
        <Row label="Total given" value={inr(given)} />
        <Row label="Total repaid" value={inr(repaid)} />
        <Row label="Still owed" value={inr(owed)} strong />
      </Panel>

      {isOwner ? (
        <Panel title="New emergency advance" className="mb-4">
          <div className="space-y-3">
            <Field label="Employee">
              <Sel value={fEmp} onChange={setFEmp}>
                <option value="">Choose employee</option>
                {sortedEmployees.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
              </Sel>
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Amount (₹)">
                <Input type="number" inputMode="decimal" min="0" value={fAmount} onChange={(e) => setFAmount(e.target.value)} className="h-12" />
              </Field>
              <Field label="Monthly repayment (₹)">
                <Input type="number" inputMode="decimal" min="0" value={fMonthly} onChange={(e) => setFMonthly(e.target.value)} className="h-12" />
              </Field>
              <Field label="Duration (months)">
                <Input type="number" inputMode="numeric" min="1" value={fMonths} onChange={(e) => setFMonths(e.target.value)} className="h-12" />
              </Field>
              <Field label="Start month">
                <Input type="month" value={fStart} onChange={(e) => e.target.value && setFStart(e.target.value)} className="h-12" />
              </Field>
            </div>
            <Button className="h-12 w-full" onClick={addAdvance} disabled={busy}>Save advance</Button>
          </div>
        </Panel>
      ) : (
        <p className="mb-4 text-xs text-muted-foreground">Only the owner can add or change emergency advances.</p>
      )}

      <div className="mb-4 grid grid-cols-2 gap-2 md:flex">
        <Sel value={filterEmp} onChange={setFilterEmp}>
          <option value="">All employees</option>
          {sortedEmployees.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
        </Sel>
        <Sel value={show} onChange={(v) => setShow(v as "open" | "all")}>
          <option value="open">Still owed only</option>
          <option value="all">Include settled</option>
        </Sel>
      </div>

      {visible.length === 0 ? (
        <EmptyState icon={AlertTriangle} title="No emergency advances found" />
      ) : (
        <div className="space-y-3">
          {visible.map((item) => (
            <AdvanceCard key={item.a.id} item={item} name={nameOf(item.a)} isOwner={isOwner} />
          ))}
        </div>
      )}
    </>
  );
}

function AdvanceCard({ item, name, isOwner }: { item: Item; name: string; isOwner: boolean }) {
  const { a, reps, repaid, owed } = item;
  const [repMonth, setRepMonth] = useState(thisMonth());
  const [repAmt, setRepAmt] = useState("");
  const [pauseMonth, setPauseMonth] = useState(thisMonth());
  const [busy, setBusy] = useState(false);

  const monthlyDue = round2(Math.min(a.monthlyRepayment, owed));
  const paused = [...a.pausedMonths].sort();
  const isPaused = a.pausedMonths.includes(pauseMonth);

  const repay = async (): Promise<any> => {
    const amount = round2(Number(repAmt || monthlyDue));
    if (!/^\d{4}-\d{2}$/.test(repMonth)) return toast.error("Choose the month.");
    if (!(amount > 0)) return toast.error("Enter an amount.");
    // One repayment per month: saving again for the same month replaces it
    const existing = reps.find((r) => r.month === repMonth);
    const max = round2(owed + (existing?.amount ?? 0));
    if (amount > max) return toast.error(`Only ${inr(max)} can be recorded for this advance.`);
    if (existing && !confirm(`${fmtMonth(repMonth)} already has a repayment of ${inr(existing.amount)}. Replace it with ${inr(amount)}?`)) return;
    setBusy(true);
    try {
      await recordRepayment(a.id, a.employeeId, repMonth, amount);
      void logAudit("Emergency repayment recorded", `${name} · ${fmtMonth(repMonth)} · ${inr(amount)}`);
      toast.success("Repayment saved.");
      setRepAmt("");
    } catch (e) {
      toast.error(emergencyError(e));
    } finally {
      setBusy(false);
    }
  };

  const togglePause = async (month: string, pause: boolean) => {
    if (!/^\d{4}-\d{2}$/.test(month)) return;
    setBusy(true);
    try {
      await setPaused(a.id, month, pause);
      void logAudit(pause ? "Emergency deduction paused" : "Emergency deduction resumed", `${name} · ${fmtMonth(month)}`);
    } catch (e) {
      toast.error(emergencyError(e));
    } finally {
      setBusy(false);
    }
  };

  const removeRepayment = async (r: EmergencyRepayment) => {
    if (!confirm(`Delete the ${fmtMonth(r.month)} repayment of ${inr(r.amount)}?`)) return;
    try {
      await deleteRepayment(r.id);
      void logAudit("Emergency repayment deleted", `${name} · ${fmtMonth(r.month)} · ${inr(r.amount)}`);
    } catch (e) {
      toast.error(emergencyError(e));
    }
  };

  const removeAdvance = async () => {
    if (!confirm(`Delete this ${inr(a.amount)} advance for ${name} and all its repayments?`)) return;
    try {
      await deleteEmergencyAdvance(a.id);
      void logAudit("Emergency advance deleted", `${name} · ${inr(a.amount)}`);
    } catch (e) {
      toast.error(emergencyError(e));
    }
  };

  return (
    <div className="rounded-xl border border-border bg-card p-3">
      <div className="flex items-start gap-3">
        <div className="flex-1 min-w-0">
          <div className="font-medium truncate">{name}</div>
          <div className="text-xs text-muted-foreground">
            {inr(a.monthlyRepayment)} a month for {a.durationMonths} {a.durationMonths === 1 ? "month" : "months"}, from {a.startMonth ? fmtMonth(a.startMonth) : "—"}
            {a.createdAt ? ` · given ${fmtDate(a.createdAt.slice(0, 10))}` : ""}
          </div>
        </div>
        <Pill tone={owed > 0 ? "warn" : "ok"}>{owed > 0 ? "Owed" : "Settled"}</Pill>
        {isOwner && (
          <button onClick={removeAdvance} aria-label="Delete advance" className="text-muted-foreground hover:text-destructive">
            <Trash2 className="size-4" />
          </button>
        )}
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2 text-center text-sm">
        <div><div className="text-xs text-muted-foreground">Given</div><div className="font-semibold">{inr(a.amount)}</div></div>
        <div><div className="text-xs text-muted-foreground">Repaid</div><div className="font-semibold">{inr(repaid)}</div></div>
        <div><div className="text-xs text-muted-foreground">Owed</div><div className="font-semibold">{inr(owed)}</div></div>
      </div>

      {paused.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border/60 pt-3 text-xs">
          <span className="text-muted-foreground">No deduction in:</span>
          {paused.map((m) => (
            <span key={m} className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-1">
              {fmtMonth(m)}
              {isOwner && (
                <button onClick={() => togglePause(m, false)} disabled={busy} aria-label={`Resume ${fmtMonth(m)}`} className="text-muted-foreground hover:text-foreground">
                  <X className="size-3" />
                </button>
              )}
            </span>
          ))}
        </div>
      )}

      {reps.length > 0 && (
        <div className="mt-3 divide-y divide-border/60 border-t border-border/60">
          {reps.map((r) => (
            <div key={r.id} className="flex items-center gap-2 py-1.5 text-sm">
              <span className="flex-1 text-muted-foreground">Repaid for {fmtMonth(r.month)}</span>
              <span className="font-medium">{inr(r.amount)}</span>
              {isOwner && (
                <button onClick={() => removeRepayment(r)} aria-label="Delete repayment" className="text-muted-foreground hover:text-destructive">
                  <Trash2 className="size-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {isOwner && (
        <div className="mt-3 space-y-3 border-t border-border/60 pt-3">
          {owed > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <Input type="month" value={repMonth} onChange={(e) => e.target.value && setRepMonth(e.target.value)} className="h-11 w-auto" />
              <Input
                type="number" inputMode="decimal" min="0" placeholder={`₹ ${monthlyDue}`}
                value={repAmt} onChange={(e) => setRepAmt(e.target.value)} className="h-11 w-28 flex-1"
              />
              <Button variant="outline" className="h-11" onClick={() => setRepAmt(String(owed))}>Full</Button>
              <Button className="h-11" onClick={repay} disabled={busy}>Record</Button>
            </div>
          )}
          {owed > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <Input type="month" value={pauseMonth} onChange={(e) => e.target.value && setPauseMonth(e.target.value)} className="h-11 w-auto" />
              <Button variant="outline" className="h-11" onClick={() => togglePause(pauseMonth, !isPaused)} disabled={busy}>
                {isPaused ? "Resume deduction" : "Pause deduction"}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}