import { useEffect, useMemo, useState } from "react";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { onAuthStateChanged } from "firebase/auth";
import {
  addDoc,
  collection,
  doc,
  getDocs,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from "firebase/firestore";
import { CheckCircle2, LogOut, Search } from "lucide-react";
import { currentUser, signOut } from "@/lib/db";
import { logoutUser } from "@/services/authService";
// @ts-ignore -- the JavaScript Firebase module has no declaration file.
import { auth, db } from "@/lib/firebase";

export const Route = createFileRoute("/manager")({
  ssr: false,
  beforeLoad: () => {
    const u = currentUser();
    // Managers can open this page; the owner can too, for previewing.
    if (!u || !(u.roles.includes("manager") || u.roles.includes("owner"))) {
      throw redirect({ to: "/login" });
    }
  },
  component: ManagerPage,
});

type Employee = {
  id: string;
  name: string;
  role: string;
  salaryType: string;
  // The full employee document from Firebase, used to find the wage amount
  raw: Record<string, unknown>;
};
type WageMode = "daily" | "weekly";
type Advance = {
  id: string;
  employeeId: string;
  employeeName: string;
  amount: number;
  date: string;
  note: string;
  createdMs: number;
};

// ---------- helpers ----------
function toISO(d: Date) {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}
const todayISO = () => toISO(new Date());

function mondayOfThisWeek() {
  const d = new Date();
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // Monday = start of week
  return d;
}
function weekLabel() {
  const start = mondayOfThisWeek();
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  const f = (d: Date) => d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  return `${f(start)} – ${f(end)}`;
}

const inr = (n: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(n);

// Finds the wage amount in an employee document, whatever the field is called.
// Looks at every numeric field whose name sounds like money (wage, salary, pay,
// amount, rate...). For the daily list it prefers a field with "day" in the name,
// for the weekly list one with "week"; otherwise it uses the first money-like field.
function flatten(
  data: Record<string, unknown>,
  prefix = "",
  depth = 0,
): [string, unknown][] {
  const out: [string, unknown][] = [];
  for (const [k, v] of Object.entries(data)) {
    const path = prefix ? `${prefix}.${k}` : k;
    const isPlainObject =
      v !== null &&
      typeof v === "object" &&
      !Array.isArray(v) &&
      typeof (v as { toMillis?: unknown }).toMillis !== "function";
    if (isPlainObject && depth < 2) out.push(...flatten(v as Record<string, unknown>, path, depth + 1));
    else out.push([path, v]);
  }
  return out;
}

const MONEY_KEY =
  /wage|salary|sal\b|pay|amount|amt|rate|rupee|inr|earn|price|cost|income|per.?day|per.?week|^daily$|^weekly$/i;

// Every numeric field in the employee document whose name sounds like money
function wageCandidates(data: Record<string, unknown>): [string, number][] {
  const out: [string, number][] = [];
  for (const [key, value] of flatten(data)) {
    if (!MONEY_KEY.test(key)) continue;
    if (value === null || value === undefined || value === "" || typeof value === "boolean")
      continue;
    // Firestore numbers, numeric strings like "600" or "₹600"
    const n = typeof value === "number" ? value : Number(String(value).replace(/[₹,\s]/g, ""));
    if (Number.isFinite(n)) out.push([key, n]);
  }
  return out;
}

function findWage(data: Record<string, unknown>, mode: WageMode): number | null {
  const modeKey = mode === "daily" ? /daily|day/i : /weekly|week/i;
  const otherKey = mode === "daily" ? /weekly|week|monthly|month/i : /daily|day|monthly|month/i;
  const candidates = wageCandidates(data);
  if (candidates.length === 0) return null;

  const forThisMode = candidates.find(([k]) => modeKey.test(k));
  if (forThisMode) return forThisMode[1];
  // Skip fields clearly meant for the other mode (e.g. weeklyWage in the daily list)
  const neutral = candidates.find(([k]) => !otherKey.test(k));
  return neutral ? neutral[1] : null;
}

// Which list an employee belongs in: their salaryType when it is set; otherwise guessed
// from the wage field names (dailyWage -> daily, weeklyWage -> weekly). null = can't tell.
function wageTypeOf(e: Employee): WageMode | null {
  const t = e.salaryType;
  if (/week/.test(t)) return "weekly";
  if (/dai|day/.test(t)) return "daily";
  const keys = wageCandidates(e.raw).map(([k]) => k);
  const hasDaily = keys.some((k) => /daily|day/i.test(k));
  const hasWeekly = keys.some((k) => /weekly|week/i.test(k));
  if (hasDaily && !hasWeekly) return "daily";
  if (hasWeekly && !hasDaily) return "weekly";
  return null;
}

// The amount to show for an employee in the daily / weekly list.
// A daily-wage employee only gets an amount in the daily list, a weekly one in the weekly list.
function wageAmount(e: Employee, mode: WageMode): number | null {
  if (wageTypeOf(e) !== mode) return null;
  return findWage(e.raw, mode);
}

function errorText(err: unknown) {
  const code =
    typeof err === "object" && err !== null && "code" in err ? String(err.code) : "";
  if (code.includes("permission-denied")) {
    return "Firestore blocked this request. Check your Firestore rules.";
  }
  return err instanceof Error ? err.message : "Something went wrong.";
}

function Segmented<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
}) {
  return (
    <div className="grid grid-cols-2 gap-1 rounded-xl border border-[#E3D5BE] bg-[#F5EBDA] p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={`h-10 rounded-lg text-sm font-semibold transition ${
            value === o.value
              ? "bg-[#510A06] text-white shadow-sm"
              : "text-[#645B47] hover:bg-[#EADFC9]"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ---------- page ----------
function ManagerPage() {
  const navigate = useNavigate();
  const [tab, setTab] = useState<"wages" | "advances">("wages");
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const dateLabel = useMemo(
    () =>
      new Date().toLocaleDateString("en-IN", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      }),
    [],
  );

  // Wait for Firebase to restore the signed-in user before reading Firestore
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user: unknown) => {
      if (!user) {
        setLoading(false);
        setError("You are signed out. Please log in again.");
        return;
      }
      try {
        const snap = await getDocs(collection(db, "employees"));
        const list: Employee[] = snap.docs
          .map((d) => ({ id: d.id, data: d.data() as Record<string, unknown> }))
          .filter((e) => e.data["active"] !== false)
          .map((e) => ({
            id: e.id,
            name: String(e.data["name"] ?? "Unnamed"),
            role: String(e.data["role"] ?? ""),
            salaryType: String(e.data["salaryType"] ?? "").toLowerCase(),
            raw: e.data,
          }))
          .sort((a, b) => a.name.localeCompare(b.name));
        // Helps check which fields your employee documents really have
        if (list[0]) console.log("employee fields:", Object.keys(list[0].raw));
        setEmployees(list);
      } catch (err) {
        console.error("employees load error:", err);
        setError(errorText(err));
      } finally {
        setLoading(false);
      }
    });
    return () => unsubscribe();
  }, []);

  async function handleLogout() {
    signOut();
    await logoutUser();
    await navigate({ to: "/login" });
  }

  return (
    <div className="min-h-screen bg-[#FBF3E6] pb-28 text-[#2B1A12]">
      <div className="mx-auto max-w-3xl px-4 pt-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p
              className="text-xs font-bold tracking-[0.3em] text-[#510A06]"
              style={{ fontFamily: "'El Messiri', serif" }}
            >
              MAAYON · MANAGER
            </p>
            <h1
              className="mt-1 text-3xl font-bold text-[#510A06]"
              style={{ fontFamily: "'El Messiri', serif" }}
            >
              {tab === "wages" ? "Wages" : "Advances"}
            </h1>
            <p className="mt-1 text-sm text-[#8A7A63]">{dateLabel}</p>
          </div>
          <button
            onClick={handleLogout}
            className="flex items-center gap-2 rounded-lg border border-[#E3D5BE] bg-[#FFFBF5] px-3 py-2 text-sm font-medium text-[#645B47] hover:bg-[#F5EBDA]"
          >
            <LogOut className="size-4" />
            Logout
          </button>
        </div>

        <div className="mt-5">
          <Segmented
            value={tab}
            onChange={setTab}
            options={[
              { value: "wages", label: "Wages" },
              { value: "advances", label: "Advances" },
            ]}
          />
        </div>

        {error && (
          <div className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-600">{error}</div>
        )}

        {loading && (
          <div className="mt-4 rounded-xl border border-dashed border-[#E3D5BE] p-8 text-center text-sm text-[#8A7A63]">
            Loading employees...
          </div>
        )}

        {!loading && !error && employees.length === 0 && (
          <div className="mt-4 rounded-xl border border-dashed border-[#D9C9AC] bg-[#FFFBF5] p-8 text-center">
            <p className="font-semibold">No employees yet</p>
            <p className="mt-1 text-sm text-[#8A7A63]">
              Add employees to the "employees" collection in Firebase.
            </p>
          </div>
        )}

        {!loading && !error && employees.length > 0 &&
          (tab === "wages" ? (
            <WagesTab employees={employees} />
          ) : (
            <AdvancesTab employees={employees} />
          ))}
      </div>
    </div>
  );
}

// ---------- Tab 1: did they get their daily / weekly wages? ----------
function WagesTab({ employees }: { employees: Employee[] }) {
  const [mode, setMode] = useState<WageMode>("daily");
  const today = useMemo(() => todayISO(), []);
  const weekStart = useMemo(() => toISO(mondayOfThisWeek()), []);
  const period = mode === "daily" ? today : weekStart;

  const [paid, setPaid] = useState<Record<string, boolean>>({});
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  // Daily-wage employees only show under Daily, weekly-wage ones only under Weekly.
  // If an employee's type can't be told (no salaryType), they show in both so nobody is missed.
  const list = useMemo(
    () =>
      employees.filter((e) => {
        const type = wageTypeOf(e);
        return type === null || type === mode;
      }),
    [employees, mode],
  );

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (e) => e.name.toLowerCase().includes(q) || e.role.toLowerCase().includes(q),
    );
  }, [list, search]);

  // Load what was already saved for this day / week
  useEffect(() => {
    let cancelled = false;
    setPaid({});
    setMessage("");
    setError("");
    (async () => {
      try {
        const snap = await getDocs(
          query(collection(db, "wages"), where("period", "==", period)),
        );
        const existing: Record<string, boolean> = {};
        snap.docs.forEach((d) => {
          const v = d.data();
          if (v["type"] === mode) existing[String(v["employeeId"])] = v["paid"] === true;
        });
        if (!cancelled) setPaid(existing);
      } catch (err) {
        console.error("wages load error:", err);
        if (!cancelled) setError(errorText(err));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [mode, period]);

  const counts = useMemo(() => {
    let p = 0;
    let n = 0;
    list.forEach((e) => {
      if (paid[e.id] === true) p++;
      else if (paid[e.id] === false) n++;
    });
    return { paid: p, notPaid: n, unmarked: list.length - p - n };
  }, [list, paid]);

  const markedCount = list.length - counts.unmarked;

  const setValue = (id: string, value: boolean) => {
    setMessage("");
    setPaid((prev) => ({ ...prev, [id]: value }));
  };

  async function submit() {
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const batch = writeBatch(db);
      let n = 0;
      for (const emp of list) {
        if (paid[emp.id] === undefined) continue;
        // One document per employee per day/week, so saving again just updates it
        batch.set(doc(db, "wages", `${mode}_${period}_${emp.id}`), {
          employeeId: emp.id,
          employeeName: emp.name,
          type: mode,
          period,
          paid: paid[emp.id],
          amount: wageAmount(emp, mode), // amount at the time it was marked
          markedBy: auth.currentUser?.uid ?? null,
          updatedAt: serverTimestamp(),
        });
        n++;
      }
      await batch.commit();
      setMessage(`Saved ${mode} wages for ${n} employee${n === 1 ? "" : "s"}.`);
    } catch (err) {
      console.error("wages save error:", err);
      setError(errorText(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div className="mt-4">
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { value: "daily", label: "Daily wages" },
            { value: "weekly", label: "Weekly wages" },
          ]}
        />
        <p className="mt-2 text-sm text-[#8A7A63]">
          {mode === "daily" ? "Today" : `This week: ${weekLabel()}`}
        </p>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2">
        {[
          ["Paid", counts.paid],
          ["Not paid", counts.notPaid],
          ["Not marked", counts.unmarked],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl border border-[#E8DCC8] bg-[#FFFBF5] px-3 py-2">
            <p className="text-xs text-[#8A7A63]">{label}</p>
            <p className="text-xl font-bold text-[#510A06]">{value}</p>
          </div>
        ))}
      </div>

      <div className="relative mt-4">
        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#8A7A63]" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by name or role"
          className="h-11 w-full rounded-lg border border-[#E3D5BE] bg-[#FFFBF5] pl-10 pr-3 text-sm outline-none focus:border-[#C2A181]"
        />
      </div>

      {error && <div className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-600">{error}</div>}

      <ul className="mt-4 space-y-3">
        {list.length === 0 && (
          <li className="rounded-xl border border-dashed border-[#E3D5BE] bg-[#FFFBF5] p-8 text-center text-sm text-[#8A7A63]">
            No {mode}-wage employees. Set <b>salaryType</b> to "{mode}" on an employee in
            Firebase.
          </li>
        )}

        {list.length > 0 && visible.length === 0 && (
          <li className="rounded-xl border border-dashed border-[#E3D5BE] p-8 text-center text-sm text-[#8A7A63]">
            No employee matches "{search}".
          </li>
        )}

        {visible.map((emp) => {
          const value = paid[emp.id];
          const amt = wageAmount(emp, mode);
          return (
            <li
              key={emp.id}
              className="flex flex-col gap-3 rounded-xl border border-[#E8DCC8] bg-[#FFFBF5] p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#510A06]/10 font-semibold text-[#510A06]">
                  {emp.name.charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="truncate font-semibold">{emp.name}</p>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold ${
                        amt !== null
                          ? "bg-[#510A06]/10 text-[#510A06]"
                          : "bg-[#EADFC9] text-[#8A7A63]"
                      }`}
                    >
                      {amt !== null
                        ? `${inr(amt)} / ${mode === "daily" ? "day" : "week"}`
                        : wageTypeOf(emp) === null
                          ? "Set salaryType"
                          : "No amount set"}
                    </span>
                  </div>
                  <p className="truncate text-xs text-[#8A7A63]">{emp.role || "—"}</p>
                  {amt === null && (
                    <p className="mt-1 break-words text-[10px] text-[#B0A18A]">
                      Fields found: {flatten(emp.raw).map(([k]) => k).join(", ")}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 sm:w-56">
                <button
                  type="button"
                  onClick={() => setValue(emp.id, true)}
                  className={`h-10 rounded-lg border text-sm font-semibold transition ${
                    value === true
                      ? "border-[#510A06] bg-[#510A06] text-white"
                      : "border-[#E3D5BE] bg-white text-[#645B47] hover:bg-[#F5EBDA]"
                  }`}
                >
                  Paid
                </button>
                <button
                  type="button"
                  onClick={() => setValue(emp.id, false)}
                  className={`h-10 rounded-lg border text-sm font-semibold transition ${
                    value === false
                      ? "border-[#645B47] bg-[#645B47] text-white"
                      : "border-[#E3D5BE] bg-white text-[#645B47] hover:bg-[#F5EBDA]"
                  }`}
                >
                  Not paid
                </button>
              </div>
            </li>
          );
        })}
      </ul>

      <div className="fixed inset-x-0 bottom-0 border-t border-[#E3D5BE] bg-[#FFFBF5]/95 p-3 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
          <div className="min-w-0 text-sm">
            {message ? (
              <span className="flex items-center gap-2 font-medium text-green-700">
                <CheckCircle2 className="size-4 shrink-0" />
                <span className="truncate">{message}</span>
              </span>
            ) : (
              <span className="text-[#8A7A63]">
                {markedCount} of {list.length} marked
              </span>
            )}
          </div>
          <button
            onClick={submit}
            disabled={saving || markedCount === 0}
            className="rounded-lg bg-[#510A06] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#6B1109] disabled:opacity-50"
          >
            {saving ? "Saving..." : "Submit"}
          </button>
        </div>
      </div>
    </>
  );
}

// ---------- Tab 2: enter an advance (deducted from salary later) ----------
function AdvancesTab({ employees }: { employees: Employee[] }) {
  const [employeeId, setEmployeeId] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayISO());
  const [note, setNote] = useState("");
  const [advances, setAdvances] = useState<Advance[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function loadAdvances() {
    try {
      // Only advances not yet deducted from a salary
      const snap = await getDocs(
        query(collection(db, "advances"), where("deducted", "==", false)),
      );
      const list: Advance[] = snap.docs
        .map((d) => {
          const v = d.data();
          return {
            id: d.id,
            employeeId: String(v["employeeId"] ?? ""),
            employeeName: String(v["employeeName"] ?? ""),
            amount: Number(v["amount"] ?? 0),
            date: String(v["date"] ?? ""),
            note: String(v["note"] ?? ""),
            createdMs: v["createdAt"]?.toMillis?.() ?? 0,
          };
        })
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdMs - a.createdMs);
      setAdvances(list);
    } catch (err) {
      console.error("advances load error:", err);
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAdvances();
  }, []);

  const outstanding = useMemo(() => {
    const map = new Map<string, { name: string; total: number }>();
    advances.forEach((a) => {
      const cur = map.get(a.employeeId) ?? { name: a.employeeName, total: 0 };
      cur.total += a.amount;
      map.set(a.employeeId, cur);
    });
    return map;
  }, [advances]);

  const totalOutstanding = useMemo(
    () => advances.reduce((t, a) => t + a.amount, 0),
    [advances],
  );

  const selectedOutstanding = employeeId ? outstanding.get(employeeId)?.total ?? 0 : 0;

  async function save() {
    setError("");
    setMessage("");
    const emp = employees.find((e) => e.id === employeeId);
    const value = Number(amount);
    if (!emp) {
      setError("Choose an employee.");
      return;
    }
    if (!Number.isFinite(value) || value <= 0) {
      setError("Enter an amount greater than 0.");
      return;
    }
    setSaving(true);
    try {
      await addDoc(collection(db, "advances"), {
        employeeId: emp.id,
        employeeName: emp.name,
        amount: value,
        date,
        note: note.trim(),
        deducted: false, // payroll will subtract it and set this to true
        givenBy: auth.currentUser?.uid ?? null,
        createdAt: serverTimestamp(),
      });
      setMessage(`Advance of ${inr(value)} saved for ${emp.name}.`);
      setAmount("");
      setNote("");
      await loadAdvances();
    } catch (err) {
      console.error("advance save error:", err);
      setError(errorText(err));
    } finally {
      setSaving(false);
    }
  }

  const inputClass =
    "h-11 w-full rounded-lg border border-[#E3D5BE] bg-white px-3 text-sm outline-none focus:border-[#C2A181]";

  return (
    <>
      <section className="mt-4 rounded-xl border border-[#E8DCC8] bg-[#FFFBF5] p-4 shadow-sm">
        <h2 className="font-semibold text-[#510A06]">New advance</h2>

        <div className="mt-3 space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#8A7A63]">Employee</label>
            <select
              value={employeeId}
              onChange={(e) => {
                setEmployeeId(e.target.value);
                setMessage("");
              }}
              className={inputClass}
            >
              <option value="">Select employee</option>
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                  {e.role ? ` — ${e.role}` : ""}
                </option>
              ))}
            </select>
            {employeeId && (
              <p className="mt-1 text-xs text-[#8A7A63]">
                Already outstanding: <b>{inr(selectedOutstanding)}</b>
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#8A7A63]">Amount (₹)</label>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0"
                className={inputClass}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#8A7A63]">Date</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#8A7A63]">Note (optional)</label>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. medical, festival"
              className={inputClass}
            />
          </div>

          {error && <div className="rounded-lg bg-red-50 p-3 text-sm text-red-600">{error}</div>}
          {message && (
            <div className="flex items-center gap-2 rounded-lg bg-green-50 p-3 text-sm font-medium text-green-700">
              <CheckCircle2 className="size-4 shrink-0" />
              {message}
            </div>
          )}

          <button
            onClick={save}
            disabled={saving}
            className="h-11 w-full rounded-lg bg-[#510A06] text-sm font-semibold text-white transition hover:bg-[#6B1109] disabled:opacity-50"
          >
            {saving ? "Saving..." : "Save advance"}
          </button>
        </div>
      </section>

      <section className="mt-4 rounded-xl border border-[#E8DCC8] bg-[#FFFBF5] p-4 shadow-sm">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-[#510A06]">Outstanding advances</h2>
          <span className="text-sm font-bold text-[#510A06]">{inr(totalOutstanding)}</span>
        </div>
        <p className="mt-1 text-xs text-[#8A7A63]">Will be deducted from salary.</p>

        {loading ? (
          <p className="mt-3 text-sm text-[#8A7A63]">Loading...</p>
        ) : outstanding.size === 0 ? (
          <p className="mt-3 text-sm text-[#8A7A63]">No outstanding advances.</p>
        ) : (
          <ul className="mt-3 divide-y divide-[#EDE2CE]">
            {[...outstanding.entries()]
              .sort((a, b) => a[1].name.localeCompare(b[1].name))
              .map(([id, v]) => (
                <li key={id} className="flex items-center justify-between py-2 text-sm">
                  <span className="truncate pr-3">{v.name}</span>
                  <span className="font-semibold">{inr(v.total)}</span>
                </li>
              ))}
          </ul>
        )}
      </section>

      <section className="mt-4 rounded-xl border border-[#E8DCC8] bg-[#FFFBF5] p-4 shadow-sm">
        <h2 className="font-semibold text-[#510A06]">Recent advances</h2>
        {advances.length === 0 ? (
          <p className="mt-3 text-sm text-[#8A7A63]">Nothing yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-[#EDE2CE]">
            {advances.slice(0, 10).map((a) => (
              <li key={a.id} className="flex items-start justify-between gap-3 py-2 text-sm">
                <div className="min-w-0">
                  <p className="truncate font-medium">{a.employeeName}</p>
                  <p className="truncate text-xs text-[#8A7A63]">
                    {a.date}
                    {a.note ? ` · ${a.note}` : ""}
                  </p>
                </div>
                <span className="font-semibold">{inr(a.amount)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}