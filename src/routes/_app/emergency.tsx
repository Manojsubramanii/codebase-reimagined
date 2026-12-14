import { createFileRoute } from "@tanstack/react-router";
import { AlertTriangle, Plus, Trash2, X } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { PageHeader, EmptyState } from "@/components/AppShell";
import { Field, Panel, Pill, Row, Sel, pageHead } from "@/components/ui-bits";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/useAuth";
import { logAudit } from "@/lib/audit";
import {
  daysInMonth,
  emergencyStatus,
  fmtDate,
  fmtMonth,
  inr,
  nextMonth,
  round2,
  todayISO,
} from "@/lib/calc";
import type { EmergencyRepayment } from "@/lib/types";
import { useEmployees } from "@/services/employeeService";
import {
  addEmergencyAdvance,
  addTopUp,
  deleteEmergencyAdvance,
  deleteRepayment,
  emergencyError,
  recordRepayment,
  removeTopUp,
  setPaused,
  useEmergencies,
  type EmergencyRecord,
  type RepaymentRecord,
  type TopUp,
} from "@/services/emergencyService";

export const Route = createFileRoute("/_app/emergency")({
  head: pageHead(
    "Emergency Advances",
    "Emergency money given to employees and what they have repaid.",
  ),
  component: EmergencyPage,
});

type Item = { a: EmergencyRecord; reps: RepaymentRecord[]; repaid: number; owed: number };

const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);

/** Same day-of-month in another month (clamped, e.g. 31 -> 28 in February). */
const dateInMonth = (month: string, day: number) => {
  const [y = 1970, m = 1] = month.split("-").map(Number);
  return `${month}-${String(Math.min(day, daysInMonth(y, m))).padStart(2, "0")}`;
};

/** Default first deduction: the 1st of the month after the date given. */
const defaultFirst = (given: string) => (isDate(given) ? `${nextMonth(given.slice(0, 7))}-01` : "");

type Slot = {
  month: string;
  date: string; // the day this month's amount is deducted
  kind: "paid" | "due" | "paused";
  amount: number;
  balance: number; // still owed after this month
  rep?: RepaymentRecord;
};

/**
 * One row per payroll month, starting at the first deduction month and carrying on month by month
 * (1 Dec -> 1 Jan -> 1 Feb ...) until the balance is cleared. Added amounts join in their own month.
 */
function buildSchedule(a: EmergencyRecord, reps: RepaymentRecord[]): Slot[] {
  const rows: Slot[] = [];
  if (!a.startMonth) return rows;
  const day = Number((a.firstDeductionDate || `${a.startMonth}-01`).slice(8, 10)) || 1;
  const lastSaved = reps.reduce((mx, r) => (r.month > mx ? r.month : mx), a.startMonth);
  const lastTop = a.topUps.reduce(
    (mx, t) => (t.date.slice(0, 7) > mx ? t.date.slice(0, 7) : mx),
    a.startMonth,
  );
  const lastKey = lastSaved > lastTop ? lastSaved : lastTop;

  let left = round2(a.baseAmount);
  let m = a.startMonth;
  for (let i = 0; i < 240; i++, m = nextMonth(m)) {
    // money added this month (and anything added before the first deduction month, on the first pass)
    const added = a.topUps
      .filter((t) => (i === 0 ? t.date.slice(0, 7) <= m : t.date.slice(0, 7) === m))
      .reduce((s, t) => s + t.amount, 0);
    left = round2(left + added);

    const date = dateInMonth(m, day);
    const rep = reps.find((r) => r.month === m);
    if (left <= 0 && !rep) {
      if (m >= lastKey) break;
      continue;
    }
    if (rep) {
      left = round2(Math.max(0, left - rep.amount));
      rows.push({ month: m, date, kind: "paid", amount: rep.amount, balance: left, rep });
    } else if (a.pausedMonths.includes(m)) {
      rows.push({ month: m, date, kind: "paused", amount: 0, balance: left });
    } else {
      const amt = round2(Math.min(a.monthlyRepayment, left));
      left = round2(left - amt);
      rows.push({ month: m, date, kind: "due", amount: amt, balance: left });
    }
  }
  return rows;
}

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
  const [fDate, setFDate] = useState(todayISO());
  const [fFirst, setFFirst] = useState(defaultFirst(todayISO()));
  const [busy, setBusy] = useState(false);

  const loading = !ready || emg.loading || emps.loading;

  const sortedEmployees = useMemo(
    () => emps.items.map((r) => r.employee).sort((a, b) => a.name.localeCompare(b.name)),
    [emps.items],
  );
  const names = useMemo(
    () => new Map(sortedEmployees.map((e) => [e.id, e.name])),
    [sortedEmployees],
  );
  const nameOf = (a: { employeeId: string; employeeName: string }) =>
    names.get(a.employeeId) || a.employeeName || "Unknown";
  // One emergency record per employee
  const hasRecord = useMemo(() => new Set(emg.advances.map((a) => a.employeeId)), [emg.advances]);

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
        .sort(
          (x, y) =>
            y.a.startMonth.localeCompare(x.a.startMonth) ||
            y.a.createdAt.localeCompare(x.a.createdAt),
        ),
    [emg.advances, emg.repayments],
  );

  const forEmp = items.filter((i) => !filterEmp || i.a.employeeId === filterEmp);
  const visible = forEmp.filter((i) => show === "all" || i.owed > 0);
  const given = round2(forEmp.reduce((t, i) => t + i.a.amount, 0));
  const repaid = round2(forEmp.reduce((t, i) => t + i.repaid, 0));
  const owed = round2(forEmp.reduce((t, i) => t + i.owed, 0));

  const startMonth = isDate(fFirst) ? fFirst.slice(0, 7) : "";

  const addAdvance = async (): Promise<unknown> => {
    const amount = round2(Number(fAmount));
    const monthly = round2(Number(fMonthly));
    const months = Number(fMonths);
    if (!fEmp) return toast.error("Choose an employee.");
    if (hasRecord.has(fEmp)) {
      setFilterEmp(fEmp);
      setShow("all");
      return toast.error(
        "This employee already has an emergency record. Use the “+ Add” button on it to add more.",
      );
    }
    if (!(amount > 0)) return toast.error("Enter the emergency amount.");
    if (!(monthly > 0)) return toast.error("Enter the monthly repayment.");
    if (monthly > amount) return toast.error("Monthly repayment cannot exceed the amount.");
    if (!Number.isInteger(months) || months < 1 || months > 120)
      return toast.error("Enter the duration in whole months.");
    if (!isDate(fDate)) return toast.error("Choose the date given.");
    if (!startMonth) return toast.error("Choose the first deduction date.");
    if (fFirst < fDate) return toast.error("First deduction cannot be before the date given.");
    const employeeName = names.get(fEmp) ?? "";
    setBusy(true);
    try {
      await addEmergencyAdvance({
        employeeId: fEmp,
        employeeName,
        amount,
        monthlyRepayment: monthly,
        durationMonths: months,
        startMonth,
        givenDate: fDate,
        firstDeductionDate: fFirst,
      });
      void logAudit("Emergency advance given", `${employeeName} · ${inr(amount)} · ${fDate}`);
      toast.success("Emergency advance saved.");
      setFAmount("");
      setFMonthly("");
      setFMonths("");
      setFDate(todayISO());
      setFFirst(defaultFirst(todayISO()));
    } catch (e) {
      toast.error(emergencyError(e));
    } finally {
      setBusy(false);
    }
    return undefined;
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
                {sortedEmployees.map((e) => (
                  <option key={e.id} value={e.id} disabled={hasRecord.has(e.id)}>
                    {e.name}
                    {hasRecord.has(e.id) ? " (already has one, use + Add)" : ""}
                  </option>
                ))}
              </Sel>
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Amount (₹)">
                <Input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  value={fAmount}
                  onChange={(e) => setFAmount(e.target.value)}
                  className="h-12"
                />
              </Field>
              <Field label="Monthly repayment (₹)">
                <Input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  value={fMonthly}
                  onChange={(e) => setFMonthly(e.target.value)}
                  className="h-12"
                />
              </Field>
              <Field label="Duration (months)">
                <Input
                  type="number"
                  inputMode="numeric"
                  min="1"
                  value={fMonths}
                  onChange={(e) => setFMonths(e.target.value)}
                  className="h-12"
                />
              </Field>
              <Field label="Date given">
                <Input
                  type="date"
                  value={fDate}
                  className="h-12"
                  onChange={(e) => {
                    if (!e.target.value) return;
                    setFDate(e.target.value);
                    setFFirst(defaultFirst(e.target.value)); // you can still change it below
                  }}
                />
              </Field>
              <Field label="First deduction date">
                <Input
                  type="date"
                  value={fFirst}
                  onChange={(e) => e.target.value && setFFirst(e.target.value)}
                  className="h-12"
                />
              </Field>
            </div>
            {startMonth && (
              <p className="text-xs text-muted-foreground">
                Given {fmtDate(fDate)}. First deduction in {fmtMonth(startMonth)} payroll (
                {fmtDate(fFirst)}), then the same day every month: {fmtMonth(nextMonth(startMonth))}
                , and so on.
              </p>
            )}
            <Button className="h-12 w-full" onClick={addAdvance} disabled={busy}>
              Save advance
            </Button>
          </div>
        </Panel>
      ) : (
        <p className="mb-4 text-xs text-muted-foreground">
          Only the owner can add or change emergency advances.
        </p>
      )}

      <div className="mb-4 grid grid-cols-2 gap-2 md:flex">
        <Sel value={filterEmp} onChange={setFilterEmp}>
          <option value="">All employees</option>
          {sortedEmployees.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}
            </option>
          ))}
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

  // Record a payment (calendar date)
  const [repDate, setRepDate] = useState(todayISO());
  const [repAmt, setRepAmt] = useState("");
  // Small "+ Add" to increase Given
  const [showAdd, setShowAdd] = useState(false);
  const [topDate, setTopDate] = useState(todayISO());
  const [topAmt, setTopAmt] = useState("");
  // Pause
  const [pauseMonth, setPauseMonth] = useState(todayISO().slice(0, 7));
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState(false);

  const repMonth = isDate(repDate) ? repDate.slice(0, 7) : "";
  const monthlyDue = round2(Math.min(a.monthlyRepayment, owed));
  const paused = [...a.pausedMonths].sort();
  const isPaused = a.pausedMonths.includes(pauseMonth);
  const schedule = useMemo(() => buildSchedule(a, reps), [a, reps]);
  const topUps = [...a.topUps].sort((x, y) => x.date.localeCompare(y.date));

  // Default view: months already repaid/paused + only the next due month.
  const firstDue = schedule.findIndex((s) => s.kind === "due");
  const shownSchedule =
    showAll || firstDue === -1
      ? schedule
      : schedule.filter((s, i) => i <= firstDue || s.kind !== "due");
  const hiddenCount = schedule.length - shownSchedule.length;
  const lastSlot = schedule[schedule.length - 1];

  const givenOn = a.givenDate || (a.createdAt ? a.createdAt.slice(0, 10) : "");

  const repay = async (): Promise<unknown> => {
    const amount = round2(Number(repAmt || monthlyDue));
    if (!repMonth) return toast.error("Choose the payment date.");
    if (!(amount > 0)) return toast.error("Enter an amount.");
    // One repayment per month: saving again for the same month replaces it
    const existing = reps.find((r) => r.month === repMonth);
    const max = round2(owed + (existing?.amount ?? 0));
    if (amount > max) return toast.error(`Only ${inr(max)} can be recorded for this advance.`);
    if (
      existing &&
      !confirm(
        `${fmtMonth(repMonth)} already has a repayment of ${inr(existing.amount)}. Replace it with ${inr(amount)}?`,
      )
    )
      return;
    setBusy(true);
    try {
      await recordRepayment(a.id, a.employeeId, repMonth, amount, repDate);
      void logAudit(
        "Emergency repayment recorded",
        `${name} · ${fmtDate(repDate)} · ${inr(amount)}`,
      );
      toast.success("Payment saved.");
      setRepAmt("");
    } catch (e) {
      toast.error(emergencyError(e));
    } finally {
      setBusy(false);
    }
    return undefined;
  };

  const addGiven = async (): Promise<unknown> => {
    const amount = round2(Number(topAmt));
    if (!(amount > 0)) return toast.error("Enter the amount to add.");
    if (!isDate(topDate)) return toast.error("Choose the date.");
    setBusy(true);
    try {
      await addTopUp(a.id, topDate, amount);
      void logAudit("Emergency amount added", `${name} · +${inr(amount)} · ${fmtDate(topDate)}`);
      toast.success(`${inr(amount)} added to Given.`);
      setTopAmt("");
      setShowAdd(false);
    } catch (e) {
      toast.error(emergencyError(e));
    } finally {
      setBusy(false);
    }
    return undefined;
  };

  const deleteTopUp = async (t: TopUp) => {
    if (!confirm(`Remove the ${inr(t.amount)} added on ${fmtDate(t.date)}?`)) return;
    try {
      await removeTopUp(a.id, t);
      void logAudit(
        "Emergency added amount removed",
        `${name} · ${inr(t.amount)} · ${fmtDate(t.date)}`,
      );
    } catch (e) {
      toast.error(emergencyError(e));
    }
  };

  const togglePause = async (month: string, pause: boolean) => {
    if (!/^\d{4}-\d{2}$/.test(month)) return;
    setBusy(true);
    try {
      await setPaused(a.id, month, pause);
      void logAudit(
        pause ? "Emergency deduction paused" : "Emergency deduction resumed",
        `${name} · ${fmtMonth(month)}`,
      );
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
      void logAudit(
        "Emergency repayment deleted",
        `${name} · ${fmtMonth(r.month)} · ${inr(r.amount)}`,
      );
    } catch (e) {
      toast.error(emergencyError(e));
    }
  };

  const removeAdvance = async () => {
    if (!confirm(`Delete this ${inr(a.amount)} advance for ${name} and all its repayments?`))
      return;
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
            {inr(a.monthlyRepayment)} a month · deduction from{" "}
            {a.startMonth ? fmtMonth(a.startMonth) : "—"} payroll
            {givenOn ? ` · given ${fmtDate(givenOn)}` : ""}
          </div>
        </div>
        <Pill tone={owed > 0 ? "warn" : "ok"}>{owed > 0 ? "Owed" : "Settled"}</Pill>
        {isOwner && (
          <button
            onClick={removeAdvance}
            aria-label="Delete advance"
            className="text-muted-foreground hover:text-destructive"
          >
            <Trash2 className="size-4" />
          </button>
        )}
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2 text-center text-sm">
        <div>
          <div className="flex items-center justify-center gap-1 text-xs text-muted-foreground">
            Given
            {isOwner && (
              <button
                onClick={() => setShowAdd((v) => !v)}
                aria-label="Add to given amount"
                className="inline-flex items-center gap-0.5 rounded-full border border-border px-1.5 py-0.5 text-[10px] font-medium text-foreground hover:bg-muted"
              >
                <Plus className="size-3" />
                Add
              </button>
            )}
          </div>
          <div className="font-semibold">{inr(a.amount)}</div>
        </div>
        <div>
          <div className="text-xs text-muted-foreground">Repaid</div>
          <div className="font-semibold">{inr(repaid)}</div>
        </div>
        <div>
          <div className="text-xs text-muted-foreground">Owed</div>
          <div className="font-semibold">{inr(owed)}</div>
        </div>
      </div>

      {/* Add more to Given: opens when the small Add button is tapped */}
      {isOwner && showAdd && (
        <div className="mt-3 rounded-lg bg-muted/50 p-2">
          <div className="flex flex-wrap items-center gap-2">
            <Input
              type="date"
              value={topDate}
              onChange={(e) => e.target.value && setTopDate(e.target.value)}
              className="h-11 w-auto"
            />
            <Input
              type="number"
              inputMode="decimal"
              min="0"
              placeholder="₹ amount"
              autoFocus
              value={topAmt}
              onChange={(e) => setTopAmt(e.target.value)}
              className="h-11 w-28 flex-1"
            />
            <Button className="h-11" onClick={addGiven} disabled={busy}>
              Add
            </Button>
            <Button variant="outline" className="h-11" onClick={() => setShowAdd(false)}>
              Cancel
            </Button>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Given becomes {inr(round2(a.amount + (Number(topAmt) > 0 ? Number(topAmt) : 0)))}.
          </p>
        </div>
      )}

      {/* What makes up Given */}
      <div className="mt-3 space-y-1 border-t border-border/60 pt-3 text-xs">
        <div className="flex items-center gap-2">
          <span className="flex-1 text-muted-foreground">
            Given {givenOn ? fmtDate(givenOn) : ""}
          </span>
          <span className="font-medium">{inr(a.baseAmount)}</span>
        </div>
        {topUps.map((t) => (
          <div key={t.id} className="flex items-center gap-2">
            <span className="flex-1 text-muted-foreground">Added {fmtDate(t.date)}</span>
            <span className="font-medium">+ {inr(t.amount)}</span>
            {isOwner && (
              <button
                onClick={() => deleteTopUp(t)}
                aria-label="Remove added amount"
                className="text-muted-foreground hover:text-destructive"
              >
                <Trash2 className="size-3.5" />
              </button>
            )}
          </div>
        ))}
      </div>

      {paused.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border/60 pt-3 text-xs">
          <span className="text-muted-foreground">No deduction in:</span>
          {paused.map((m) => (
            <span
              key={m}
              className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-1"
            >
              {fmtMonth(m)}
              {isOwner && (
                <button
                  onClick={() => togglePause(m, false)}
                  disabled={busy}
                  aria-label={`Resume ${fmtMonth(m)}`}
                  className="text-muted-foreground hover:text-foreground"
                >
                  <X className="size-3" />
                </button>
              )}
            </span>
          ))}
        </div>
      )}

      {schedule.length > 0 && (
        <div className="mt-3 divide-y divide-border/60 border-t border-border/60">
          {shownSchedule.map((s) => (
            <div key={s.month} className="flex items-center gap-2 py-1.5 text-sm">
              <span className="flex-1 min-w-0">
                <span className="font-medium">{fmtMonth(s.month)} payroll</span>
                <span className="block text-xs text-muted-foreground">
                  {s.kind === "paid"
                    ? `paid ${fmtDate(s.rep?.date || s.date)}`
                    : s.kind === "paused"
                      ? "no deduction"
                      : `deduct ${fmtDate(s.date)}`}
                  {" · balance after "}
                  {inr(s.balance)}
                </span>
              </span>
              {s.kind === "paused" && <span className="text-xs text-muted-foreground">Paused</span>}
              {s.kind === "paid" && (
                <>
                  <Pill tone="ok">Repaid</Pill>
                  <span className="font-medium">{inr(s.amount)}</span>
                </>
              )}
              {s.kind === "due" && (
                <>
                  <Pill tone="warn">Due</Pill>
                  <span className="font-medium">{inr(s.amount)}</span>
                  {isOwner && (
                    <button
                      onClick={() => {
                        setRepDate(s.date);
                        setRepAmt(String(s.amount));
                      }}
                      className="text-xs underline"
                    >
                      Use
                    </button>
                  )}
                </>
              )}
              {isOwner && s.rep && (
                <button
                  onClick={() => removeRepayment(s.rep!)}
                  aria-label="Delete repayment"
                  className="text-muted-foreground hover:text-destructive"
                >
                  <Trash2 className="size-3.5" />
                </button>
              )}
            </div>
          ))}
          {(hiddenCount > 0 || showAll) && (
            <button
              onClick={() => setShowAll((v) => !v)}
              className="w-full py-2 text-xs text-muted-foreground underline"
            >
              {showAll
                ? "Hide upcoming months"
                : `${hiddenCount} more month${hiddenCount === 1 ? "" : "s"} of ${inr(a.monthlyRepayment)}${lastSlot ? ` · ends ${fmtMonth(lastSlot.month)}` : ""} — show`}
            </button>
          )}
        </div>
      )}

      {isOwner && owed > 0 && (
        <div className="mt-3 space-y-4 border-t border-border/60 pt-3">
          <div>
            <div className="mb-1 text-xs font-medium">Record payment</div>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                type="date"
                value={repDate}
                onChange={(e) => e.target.value && setRepDate(e.target.value)}
                className="h-11 w-auto"
              />
              <Input
                type="number"
                inputMode="decimal"
                min="0"
                placeholder={`₹ ${monthlyDue}`}
                value={repAmt}
                onChange={(e) => setRepAmt(e.target.value)}
                className="h-11 w-28 flex-1"
              />
              <Button variant="outline" className="h-11" onClick={() => setRepAmt(String(owed))}>
                Full
              </Button>
              <Button className="h-11" onClick={repay} disabled={busy}>
                Record
              </Button>
            </div>
            {repMonth && (
              <p className="mt-1 text-xs text-muted-foreground">
                Counts for {fmtMonth(repMonth)} payroll.
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Input
              type="month"
              value={pauseMonth}
              onChange={(e) => e.target.value && setPauseMonth(e.target.value)}
              className="h-11 w-auto"
            />
            <Button
              variant="outline"
              className="h-11"
              onClick={() => togglePause(pauseMonth, !isPaused)}
              disabled={busy}
            >
              {isPaused ? "Resume deduction" : "Pause deduction"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
