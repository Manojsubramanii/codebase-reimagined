import { createFileRoute } from "@tanstack/react-router";
import { HandCoins, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { PageHeader, EmptyState } from "@/components/AppShell";
import { Field, Panel, Pill, Sel, pageHead } from "@/components/ui-bits";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { fmtDate, inr, round2, todayISO } from "@/lib/calc";
import { useEmployees } from "@/services/employeeService";
import { addAdvance, advanceError, removeAdvance, useAdvances } from "@/services/advanceService";

export const Route = createFileRoute("/_app/advances")({
  head: pageHead("Advance Management", "Give and track salary advances for Maayon employees."),
  component: AdvancesPage,
});

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-xl bg-card border border-border p-3 shadow-card">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 text-xl font-bold">{value}</div>
    </div>
  );
}

function AdvancesPage() {
  const { items, loading: empLoading, error: empError } = useEmployees();
  const { records, loading, error: advError } = useAdvances();
  const error = empError || advError;

  const [emp, setEmp] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayISO());
  const [note, setNote] = useState("");
  const [filterId, setFilterId] = useState("");
  const [saving, setSaving] = useState(false);

  const today = todayISO();

  // Advances come off the monthly salary, so only monthly-salary staff can be given one here
  const eligible = useMemo(
    () =>
      items
        .filter(
          ({ employee: e, settings: s }) =>
            s?.monthlyBase != null &&
            e.joiningDate <= today &&
            (!e.leavingDate || e.leavingDate >= today),
        )
        .sort((a, b) => a.employee.name.localeCompare(b.employee.name)),
    [items, today],
  );

  const nameOf = (id: string, stored: string) =>
    items.find((r) => r.employee.id === id)?.employee.name ?? (stored || "Unknown");

  const pendingFor = (id: string) =>
    round2(
      records.filter((r) => r.employeeId === id && !r.deducted).reduce((t, r) => t + r.amount, 0),
    );

  const selected = items.find((r) => r.employee.id === emp);
  const limit = selected?.settings?.advanceLimit ?? 0; // 0 = no limit
  const pending = emp ? pendingFor(emp) : 0;
  const amt = Number(amount);
  const over = limit > 0 && pending + amt > limit;

  const totalPending = useMemo(
    () => round2(records.filter((r) => !r.deducted).reduce((t, r) => t + r.amount, 0)),
    [records],
  );
  const peoplePending = useMemo(
    () => new Set(records.filter((r) => !r.deducted).map((r) => r.employeeId)).size,
    [records],
  );

  const list = useMemo(
    () => (filterId ? records.filter((r) => r.employeeId === filterId) : records),
    [records, filterId],
  );

  const add = async () => {
    if (!selected || !(amt > 0)) {
      toast.error("Choose an employee and enter an amount.");
      return;
    }
    if (over) {
      toast.error(`This goes over the advance limit of ${inr(limit)}.`);
      return;
    }
    setSaving(true);
    try {
      // The service re-checks the limit against Firestore before saving
      await addAdvance(
        {
          employeeId: selected.employee.id,
          employeeName: selected.employee.name,
          amount: amt,
          date,
          note: note.trim(),
        },
        limit,
      );
      toast.success("Advance saved. It will be taken from the next salary.");
      setAmount("");
      setNote("");
    } catch (err) {
      toast.error(advanceError(err));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id: string) => {
    try {
      await removeAdvance(id);
    } catch (err) {
      toast.error(advanceError(err));
    }
  };

  return (
    <>
      <PageHeader
        title="Advance Management"
        subtitle="Money given before payday. It is taken from the next monthly salary."
      />

      {error && (
        <div className="mb-4 rounded-lg bg-danger-soft p-3 text-sm text-destructive">{error}</div>
      )}

      <div className="mb-4 grid grid-cols-2 gap-2">
        <Stat label="Total pending" value={inr(totalPending)} />
        <Stat label="Employees with pending" value={peoplePending} />
      </div>

      <Panel title="Give an advance" className="mb-5">
        <div className="grid gap-3 md:grid-cols-3">
          <Field label="Employee">
            <Sel value={emp} onChange={setEmp} className="w-full">
              <option value="">Choose…</option>
              {eligible.map(({ employee: e, role }) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                  {role ? ` — ${role}` : ""}
                </option>
              ))}
            </Sel>
          </Field>
          <Field label="Amount (₹)">
            <Input
              type="number"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="h-12"
            />
          </Field>
          <Field label="Date">
            <Input
              type="date"
              value={date}
              max={todayISO()}
              onChange={(e) => setDate(e.target.value)}
              className="h-12"
            />
          </Field>
          <div className="md:col-span-3">
            <Field label="Note (optional)">
              <Input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. medical, festival"
                className="h-12"
              />
            </Field>
          </div>
        </div>
        {emp && (
          <p
            className={
              over ? "mt-2 text-sm text-destructive" : "mt-2 text-sm text-muted-foreground"
            }
          >
            Already pending: {inr(pending)}
            {limit > 0
              ? ` · Limit ${inr(limit)} · Can still give ${inr(Math.max(0, limit - pending))}`
              : " · No limit set"}
          </p>
        )}
        <Button className="mt-3 h-12 w-full md:w-auto" onClick={add} disabled={saving || over}>
          {saving ? "Saving..." : "Save advance"}
        </Button>
      </Panel>

      <div className="mb-3 md:w-72">
        <Sel value={filterId} onChange={setFilterId} className="w-full">
          <option value="">All employees</option>
          {[...items]
            .sort((a, b) => a.employee.name.localeCompare(b.employee.name))
            .map(({ employee: e }) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
        </Sel>
      </div>

      {empLoading || loading ? (
        <p className="text-muted-foreground">Loading...</p>
      ) : list.length === 0 ? (
        <EmptyState icon={HandCoins} title="No advances yet" />
      ) : (
        <div className="space-y-2">
          {list.map((p) => (
            <div
              key={p.id}
              className="flex items-center gap-3 rounded-xl border border-border bg-card p-3"
            >
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{nameOf(p.employeeId, p.employeeName)}</div>
                <div className="truncate text-xs text-muted-foreground">
                  {fmtDate(p.date)}
                  {p.note ? ` · ${p.note}` : ""}
                </div>
              </div>
              <div className="font-semibold">{inr(p.amount)}</div>
              {p.deducted ? (
                <Pill tone="ok">Deducted</Pill>
              ) : (
                <>
                  <Pill tone="warn">Pending</Pill>
                  <button
                    aria-label="Remove"
                    onClick={() => remove(p.id)}
                    className="p-2 text-muted-foreground"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </>
  );
}
