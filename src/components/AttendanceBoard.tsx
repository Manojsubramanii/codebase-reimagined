import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { onAuthStateChanged } from "firebase/auth";
import { collection, doc, getDocs, writeBatch } from "firebase/firestore";
import {
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Search,
} from "lucide-react";
import { signOut } from "@/lib/db";
import { logoutUser } from "@/services/authService";
import {
  addDays,
  attendanceDocId,
  canMarkDate,
  parseISO,
  saveAttendance,
  todayISO,
  useAttendance,
  type AttStatus,
  type AttendanceEntry,
} from "@/services/attendanceService";
// @ts-ignore -- the JavaScript Firebase module has no declaration file.
import { auth, db } from "@/lib/firebase";

type Status = AttStatus;
type Employee = { id: string; name: string; role: string };

const OPTIONS: { value: Status; label: string; active: string }[] = [
  { value: "full", label: "Full", active: "border-[#510A06] bg-[#510A06] text-white" },
  { value: "half", label: "Half", active: "border-[#C2A181] bg-[#C2A181] text-[#3B2A14]" },
  { value: "leave", label: "Leave", active: "border-[#645B47] bg-[#645B47] text-white" },
];

const navBtn =
  "flex size-9 items-center justify-center rounded-lg border border-[#E3D5BE] bg-white text-[#645B47] hover:bg-[#F5EBDA] disabled:opacity-40";
const chip =
  "rounded-lg border border-[#E3D5BE] bg-white px-3 py-1.5 text-sm font-medium text-[#645B47] hover:bg-[#F5EBDA]";

function errorText(err: unknown) {
  const code =
    typeof err === "object" && err !== null && "code" in err ? String(err.code) : "";
  if (code.includes("permission-denied")) {
    return "Firestore blocked this request. Check your Firestore rules.";
  }
  return err instanceof Error ? err.message : "Something went wrong.";
}

/**
 * The attendance screen shared by HR and the owner.
 *   isOwner = false  ->  today only (the HR page)
 *   isOwner = true   ->  any date up to today (the owner page)
 *
 * embedded = true is for pages shown inside the app layout (which already has the
 * nav bar): no page header, no logout button, no full-screen background, and the
 * submit bar sticks to the bottom of the content instead of the whole screen.
 */
export function AttendanceBoard({
  isOwner,
  badge = "",
  embedded = false,
}: {
  isOwner: boolean;
  badge?: string;
  embedded?: boolean;
}) {
  const navigate = useNavigate();
  const today = useMemo(() => todayISO(), []);

  const [viewDate, setViewDate] = useState(today);
  const day = isOwner ? viewDate : today;

  const dateLabel = useMemo(
    () =>
      parseISO(day).toLocaleDateString("en-IN", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      }),
    [day],
  );

  const [employees, setEmployees] = useState<Employee[]>([]);
  // Unsaved marks for the date on screen, by employee id
  const [draft, setDraft] = useState<Record<string, Status>>({});
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  // Live attendance for the date on screen, from the shared attendance service
  const { records, loading: attLoading, error: attError } = useAttendance(day, day);

  // Only this date's records (the list can briefly hold the previous date's while switching)
  const recordByEmp = useMemo(
    () => new Map(records.filter((r) => r.date === day).map((r) => [r.employeeId, r])),
    [records, day],
  );

  const statusOf = (empId: string): Status | undefined =>
    draft[empId] ?? recordByEmp.get(empId)?.status;

  async function loadEmployees() {
    setLoading(true);
    setError("");
    try {
      const empSnap = await getDocs(collection(db, "employees"));
      const list: Employee[] = empSnap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }))
        .filter((e) => (e as Record<string, unknown>)["active"] !== false)
        .map((e) => ({
          id: e.id,
          name: String((e as Record<string, unknown>)["name"] ?? "Unnamed"),
          role: String((e as Record<string, unknown>)["role"] ?? ""),
        }))
        .sort((a, b) => a.name.localeCompare(b.name));
      setEmployees(list);
    } catch (err) {
      console.error("load error:", err);
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  }

  // Wait for Firebase to restore the signed-in user before reading Firestore
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user: unknown) => {
      if (user) {
        loadEmployees();
      } else {
        setLoading(false);
        setError("You are signed out. Please log in again.");
      }
    });
    return () => unsubscribe();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return employees;
    return employees.filter(
      (e) => e.name.toLowerCase().includes(q) || e.role.toLowerCase().includes(q),
    );
  }, [employees, search]);

  const counts = useMemo(() => {
    const c = { full: 0, half: 0, leave: 0 };
    employees.forEach((e) => {
      const s = draft[e.id] ?? recordByEmp.get(e.id)?.status;
      if (s) c[s]++;
    });
    return { ...c, unmarked: employees.length - c.full - c.half - c.leave };
  }, [employees, draft, recordByEmp]);

  const markedCount = employees.length - counts.unmarked;
  const draftCount = Object.keys(draft).length;

  const mark = (id: string, status: Status) => {
    if (!canMarkDate(day, isOwner)) return;
    setMessage("");
    const saved = recordByEmp.get(id)?.status;
    setDraft((prev) => {
      const next = { ...prev };
      // Choosing what is already saved is not a change
      if (saved === status) delete next[id];
      else next[id] = status;
      return next;
    });
  };

  // Owner only: switch to another date
  const goToDate = (next: string) => {
    const target = next > today ? today : next;
    if (!isOwner || target === day) return;
    if (
      draftCount > 0 &&
      !window.confirm("You have unsaved changes for this date. Discard them and change the date?")
    ) {
      return;
    }
    setDraft({});
    setMessage("");
    setViewDate(target);
  };

  async function submit() {
    const names = new Map(employees.map((e) => [e.id, e.name]));
    const entries: AttendanceEntry[] = Object.entries(draft).map(([empId, status]) => ({
      // Reuse the existing record's id when there is one, so no duplicate is created
      docId: recordByEmp.get(empId)?.id ?? attendanceDocId(day, empId),
      employeeId: empId,
      employeeName: names.get(empId) ?? "",
      date: day,
      status,
    }));
    if (entries.length === 0) return;

    setSaving(true);
    setError("");
    setMessage("");
    try {
      await saveAttendance(entries, { isOwner });
      setDraft({});
      const n = entries.length;
      setMessage(`Attendance submitted for ${n} employee${n === 1 ? "" : "s"}.`);
    } catch (err) {
      console.error("submit error:", err);
      setError(errorText(err));
    } finally {
      setSaving(false);
    }
  }

  // TEMPORARY: adds three test employees so you can see the page working.
  async function addSamples() {
    try {
      const batch = writeBatch(db);
      [
        ["Ravi Kumar", "Cashier"],
        ["Meena", "Sales Associate"],
        ["Arun", "Store Helper"],
      ].forEach(([name, role]) => {
        batch.set(doc(collection(db, "employees")), { name, role, active: true });
      });
      await batch.commit();
      await loadEmployees();
    } catch (err) {
      console.error("sample error:", err);
      setError(errorText(err));
    }
  }

  async function handleLogout() {
    signOut();
    await logoutUser();
    await navigate({ to: "/login" });
  }

  const shownError = error || attError;

  const submitBar = (
    <div
      className={
        embedded
          ? "sticky bottom-0 z-10 mt-6 rounded-xl border border-[#E3D5BE] bg-[#FFFBF5]/95 p-3 shadow-sm backdrop-blur"
          : "fixed inset-x-0 bottom-0 border-t border-[#E3D5BE] bg-[#FFFBF5]/95 p-3 backdrop-blur"
      }
    >
      <div
        className={`flex items-center justify-between gap-3 ${embedded ? "" : "mx-auto max-w-3xl"}`}
      >
        <div className="min-w-0 text-sm">
          {message ? (
            <span className="flex items-center gap-2 font-medium text-green-700">
              <CheckCircle2 className="size-4 shrink-0" />
              <span className="truncate">{message}</span>
            </span>
          ) : (
            <span className="text-[#8A7A63]">
              {attLoading ? "Loading attendance..." : `${markedCount} of ${employees.length} marked`}
              {draftCount > 0 && ` · ${draftCount} unsaved`}
            </span>
          )}
        </div>
        <button
          onClick={submit}
          disabled={saving || draftCount === 0}
          className="rounded-lg bg-[#510A06] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#6B1109] disabled:opacity-50"
        >
          {saving ? "Submitting..." : "Submit Attendance"}
        </button>
      </div>
    </div>
  );

  const header = embedded ? (
    <div>
      <h1
        className="text-2xl font-bold text-[#510A06]"
        style={{ fontFamily: "'El Messiri', serif" }}
      >
        Mark Attendance
      </h1>
      <p className="mt-1 text-sm text-[#8A7A63]">{dateLabel}</p>
    </div>
  ) : (
    <div className="flex items-start justify-between gap-3">
      <div>
        <p
          className="text-xs font-bold tracking-[0.3em] text-[#510A06]"
          style={{ fontFamily: "'El Messiri', serif" }}
        >
          MAAYON · {badge}
        </p>
        <h1
          className="mt-1 text-3xl font-bold text-[#510A06]"
          style={{ fontFamily: "'El Messiri', serif" }}
        >
          Attendance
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
  );

  return (
    <div className={embedded ? "text-[#2B1A12]" : "min-h-screen bg-[#FBF3E6] pb-28 text-[#2B1A12]"}>
      <div className={embedded ? "max-w-3xl" : "mx-auto max-w-3xl px-4 pt-6"}>
        {header}

        {/* Owner only: choose any date */}
        {isOwner && (
          <div className="mt-5 rounded-xl border border-[#E8DCC8] bg-[#FFFBF5] p-3">
            <p className="mb-2 flex items-center gap-2 text-xs font-semibold text-[#8A7A63]">
              <CalendarDays className="size-4" />
              Choose any date to mark attendance
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-label="Previous day"
                className={navBtn}
                onClick={() => goToDate(addDays(day, -1))}
              >
                <ChevronLeft className="size-4" />
              </button>
              <input
                type="date"
                value={day}
                max={today}
                onChange={(e) => e.target.value && goToDate(e.target.value)}
                className="h-9 rounded-lg border border-[#E3D5BE] bg-white px-2 text-sm outline-none focus:border-[#C2A181]"
              />
              <button
                type="button"
                aria-label="Next day"
                className={navBtn}
                disabled={day >= today}
                onClick={() => goToDate(addDays(day, 1))}
              >
                <ChevronRight className="size-4" />
              </button>
              <button type="button" className={chip} onClick={() => goToDate(today)}>
                Today
              </button>
              <button type="button" className={chip} onClick={() => goToDate(addDays(today, -1))}>
                Yesterday
              </button>
            </div>
            {day < today && (
              <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                You are marking attendance for an earlier date. Changes are saved against that date.
              </p>
            )}
          </div>
        )}

        {/* Summary */}
        <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            ["Full", counts.full],
            ["Half", counts.half],
            ["Leave", counts.leave],
            ["Not marked", counts.unmarked],
          ].map(([label, value]) => (
            <div
              key={label}
              className="rounded-xl border border-[#E8DCC8] bg-[#FFFBF5] px-3 py-2"
            >
              <p className="text-xs text-[#8A7A63]">{label}</p>
              <p className="text-xl font-bold text-[#510A06]">{value}</p>
            </div>
          ))}
        </div>

        {/* Search */}
        <div className="relative mt-4">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#8A7A63]" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name or role"
            className="h-11 w-full rounded-lg border border-[#E3D5BE] bg-[#FFFBF5] pl-10 pr-3 text-sm outline-none focus:border-[#C2A181]"
          />
        </div>

        {shownError && (
          <div className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-600">{shownError}</div>
        )}

        {/* List */}
        <ul className="mt-4 space-y-3">
          {loading && (
            <li className="rounded-xl border border-dashed border-[#E3D5BE] p-8 text-center text-sm text-[#8A7A63]">
              Loading employees...
            </li>
          )}

          {!loading && !shownError && employees.length === 0 && (
            <li className="rounded-xl border border-dashed border-[#D9C9AC] bg-[#FFFBF5] p-8 text-center">
              <p className="font-semibold">No employees yet</p>
              <p className="mt-1 text-sm text-[#8A7A63]">
                Add employees to the "employees" collection in Firebase.
              </p>
              <button
                onClick={addSamples}
                className="mt-4 rounded-lg bg-[#510A06] px-4 py-2 text-sm font-semibold text-white hover:bg-[#6B1109]"
              >
                Add 3 sample employees (testing)
              </button>
            </li>
          )}

          {!loading && employees.length > 0 && filtered.length === 0 && (
            <li className="rounded-xl border border-dashed border-[#E3D5BE] p-8 text-center text-sm text-[#8A7A63]">
              No employee matches "{search}".
            </li>
          )}

          {filtered.map((emp) => {
            const selected = statusOf(emp.id);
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
                    <p className="truncate font-semibold">{emp.name}</p>
                    <p className="truncate text-xs text-[#8A7A63]">{emp.role || "—"}</p>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 sm:w-64">
                  {OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => mark(emp.id, opt.value)}
                      className={`h-10 rounded-lg border text-sm font-semibold transition ${
                        selected === opt.value
                          ? opt.active
                          : "border-[#E3D5BE] bg-white text-[#645B47] hover:bg-[#F5EBDA]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </li>
            );
          })}
        </ul>

        {embedded && submitBar}
      </div>

      {!embedded && submitBar}
    </div>
  );
}