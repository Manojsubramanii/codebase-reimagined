import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { onAuthStateChanged } from "firebase/auth";
import { collection, doc, getDocs, writeBatch } from "firebase/firestore";
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Search,
  XCircle,
} from "lucide-react";
import { findUnmarkedAttendance, weekStart, workingDatesInWeek } from "@/lib/calc";
import { signOut } from "@/lib/db";
import { logoutUser } from "@/services/authService";
import {
  addDays,
  attendanceDocId,
  parseISO,
  saveAttendance,
  todayISO,
  useAttendance,
  type AttStatus,
  type AttendanceEntry,
} from "@/services/attendanceService";
import { matchesName } from "@/lib/tamilSearch";
import { auth, db } from "@/lib/firebase";

/* ------------------------------------------------------------------ */
/* Text (Tamil by default, English available)                        */
/* ------------------------------------------------------------------ */

type Lang = "ta" | "en";
const LANG_KEY = "lang";

function readLang(): Lang {
  try {
    const v = localStorage.getItem(LANG_KEY);
    if (v === "ta" || v === "en") return v;
  } catch {
    /* storage not available */
  }
  return "ta";
}

const en = {
  attendance: "Attendance",
  markAttendance: "Mark Attendance",
  logout: "Logout",
  language: "Language",

  full: "Full",
  half: "Half",
  leave: "Leave",
  notMarked: "Not marked",

  chooseDate: "Choose any date to mark attendance",
  prevDay: "Previous day",
  nextDay: "Next day",
  today: "Today",
  yesterday: "Yesterday",
  backToToday: "Back to today",
  earlierWarning:
    "You are marking attendance for an earlier date. Changes are saved against that date.",
  discardConfirm: "You have unsaved changes for this date. Discard them and change the date?",
  hiddenNote: (n: number) =>
    `${n} employee${n === 1 ? "" : "s"} who had left or not yet joined on this date ${
      n === 1 ? "is" : "are"
    } not shown.`,
  lastDay: "Last working day",

  searchPlaceholder: "Search by name (English or Tamil) or role",
  loadingEmployees: "Loading employees...",
  noEmployeesTitle: "No employees yet",
  noEmployeesHint: 'Add employees to the "employees" collection in Firebase.',
  noneOnDate: "No employees were working on this date.",
  addSamples: "Add 3 sample employees (testing)",
  noMatch: (q: string) => `No employee matches "${q}".`,

  loadingAttendance: "Loading attendance...",
  markedOf: (marked: number, total: number) => `${marked} of ${total} marked`,
  unsaved: (n: number) => `${n} unsaved`,
  submit: "Submit Attendance",
  submitting: "Submitting...",
  submittedCount: (n: number) => `Attendance submitted for ${n} employee${n === 1 ? "" : "s"}.`,

  rowSaved: "Saved",
  rowUnsaved: "Not saved yet",
  rowUnmarked: "Unmarked",
  unmarkedAlertTitle: "Unmarked Attendance Alert",
  unmarkedTodayMsg: (n: number) => `${n} employee${n === 1 ? " is" : "s are"} unmarked today.`,
  unmarkedWeekDaysLabel: "Earlier working days this week with unmarked attendance:",
  showUnmarkedOnly: "Unmarked only",
  showAllStaff: "Show all",
  noUnmarkedOnDate: "All employees on this date have attendance marked.",

  successTitle: "Submitted successfully",
  successBody: (n: number, date: string) =>
    `Attendance for ${n} employee${n === 1 ? "" : "s"} on ${date} has been saved.`,
  errorTitle: "Could not submit",
  errorBody: "Your attendance was not saved. Please try again.",
  ok: "OK",

  signedOut: "You are signed out. Please log in again.",
  permissionDenied: "Firestore blocked this request. Check your Firestore rules.",
  somethingWrong: "Something went wrong.",
};

type Dict = typeof en;

const ta: Dict = {
  attendance: "வருகைப் பதிவு",
  markAttendance: "வருகை பதிவு செய்க",
  logout: "வெளியேறு",
  language: "மொழி",

  full: "முழு நாள்",
  half: "அரை நாள்",
  leave: "விடுப்பு",
  notMarked: "குறிக்கப்படவில்லை",

  chooseDate: "வருகை பதிவு செய்ய ஏதேனும் ஒரு தேதியைத் தேர்ந்தெடுக்கவும்",
  prevDay: "முந்தைய நாள்",
  nextDay: "அடுத்த நாள்",
  today: "இன்று",
  yesterday: "நேற்று",
  backToToday: "இன்றைக்குத் திரும்பு",
  earlierWarning: "நீங்கள் முந்தைய தேதிக்கு வருகை பதிவு செய்கிறீர்கள். மாற்றங்கள் அந்தத் தேதிக்கே சேமிக்கப்படும்.",
  discardConfirm: "இந்தத் தேதிக்கான சேமிக்கப்படாத மாற்றங்கள் உள்ளன. அவற்றை நீக்கிவிட்டுத் தேதியை மாற்றவா?",
  hiddenNote: (n: number) =>
    `இந்தத் தேதியில் பணியில் இல்லாத (விலகிய அல்லது இன்னும் சேராத) ${n} ஊழியர்கள் காட்டப்படவில்லை.`,
  lastDay: "கடைசி வேலை நாள்",

  searchPlaceholder: "பெயர் (ஆங்கிலம் அல்லது தமிழ்) அல்லது பணியின் மூலம் தேடுக",
  loadingEmployees: "ஊழியர்கள் ஏற்றப்படுகிறார்கள்...",
  noEmployeesTitle: "இன்னும் ஊழியர்கள் இல்லை",
  noEmployeesHint: 'Firebase-இல் உள்ள "employees" தொகுப்பில் ஊழியர்களைச் சேர்க்கவும்.',
  noneOnDate: "இந்தத் தேதியில் பணியில் இருந்த ஊழியர்கள் யாரும் இல்லை.",
  addSamples: "3 மாதிரி ஊழியர்களைச் சேர்க்கவும் (சோதனைக்கு)",
  noMatch: (q: string) => `"${q}" என்பதற்குப் பொருந்தும் ஊழியர் இல்லை.`,

  loadingAttendance: "வருகைப் பதிவு ஏற்றப்படுகிறது...",
  markedOf: (marked: number, total: number) => `${total} பேரில் ${marked} பேர் குறிக்கப்பட்டுள்ளனர்`,
  unsaved: (n: number) => `${n} சேமிக்கப்படவில்லை`,
  submit: "வருகையைச் சமர்ப்பிக்கவும்",
  submitting: "சமர்ப்பிக்கப்படுகிறது...",
  submittedCount: (n: number) =>
    `${n === 1 ? "1 ஊழியருக்கான" : `${n} ஊழியர்களுக்கான`} வருகை சமர்ப்பிக்கப்பட்டது.`,

  rowSaved: "சேமிக்கப்பட்டது",
  rowUnsaved: "இன்னும் சேமிக்கப்படவில்லை",
  rowUnmarked: "குறிக்கப்படவில்லை",
  unmarkedAlertTitle: "குறிக்கப்படாத வருகை அறிவிப்பு",
  unmarkedTodayMsg: (n: number) => `இன்று ${n} ஊழியர்களுக்கு வருகை குறிக்கப்படவில்லை.`,
  unmarkedWeekDaysLabel: "இந்த வாரத்தில் வருகை குறிக்கப்படாத முந்தைய நாட்கள்:",
  showUnmarkedOnly: "குறிக்காதவர்கள் மட்டும்",
  showAllStaff: "அனைவரையும் காட்டு",
  noUnmarkedOnDate: "இந்தத் தேதியில் அனைத்து ஊழியர்களுக்கும் வருகை குறிக்கப்பட்டுள்ளது.",

  successTitle: "வெற்றிகரமாகச் சமர்ப்பிக்கப்பட்டது",
  successBody: (n: number, date: string) =>
    `${date} அன்று ${n === 1 ? "1 ஊழியருக்கான" : `${n} ஊழியர்களுக்கான`} வருகை சேமிக்கப்பட்டது.`,
  errorTitle: "சமர்ப்பிக்க முடியவில்லை",
  errorBody: "உங்கள் வருகைப் பதிவு சேமிக்கப்படவில்லை. மீண்டும் முயற்சிக்கவும்.",
  ok: "சரி",

  signedOut: "நீங்கள் வெளியேறிவிட்டீர்கள். மீண்டும் உள்நுழையவும்.",
  permissionDenied: "Firestore இந்தக் கோரிக்கையைத் தடுத்துள்ளது. உங்கள் Firestore விதிகளைச் சரிபார்க்கவும்.",
  somethingWrong: "ஏதோ தவறு ஏற்பட்டுள்ளது.",
};

const TEXT: Record<Lang, Dict> = { ta, en };

/* ------------------------------------------------------------------ */
/* Helpers                                                           */
/* ------------------------------------------------------------------ */

type Status = AttStatus;

type Employee = {
  id: string;
  name: string;
  role: string;
  joiningDate: string; // YYYY-MM-DD, "" when unknown
  leavingDate: string; // YYYY-MM-DD, "" while still working
};

const OPTIONS: { value: Status; labelKey: "full" | "half" | "leave"; active: string }[] = [
  { value: "full", labelKey: "full", active: "border-[#510A06] bg-[#510A06] text-white" },
  { value: "half", labelKey: "half", active: "border-[#C2A181] bg-[#C2A181] text-[#3B2A14]" },
  { value: "leave", labelKey: "leave", active: "border-[#645B47] bg-[#645B47] text-white" },
];

const navBtn =
  "flex size-9 items-center justify-center rounded-lg border border-[#E3D5BE] bg-white text-[#645B47] hover:bg-[#F5EBDA] disabled:opacity-40";
const chip =
  "rounded-lg border border-[#E3D5BE] bg-white px-3 py-1.5 text-sm font-medium text-[#645B47] hover:bg-[#F5EBDA]";

type ErrState = { kind: "signedOut" | "permission" | "other"; text?: string } | null;

function toErr(err: unknown): NonNullable<ErrState> {
  const code =
    typeof err === "object" && err !== null && "code" in err
      ? String((err as { code: unknown }).code)
      : "";
  if (code.includes("permission-denied")) return { kind: "permission" };
  return err instanceof Error ? { kind: "other", text: err.message } : { kind: "other" };
}

function formatDate(iso: string, lang: Lang) {
  return parseISO(iso).toLocaleDateString(lang === "ta" ? "ta-IN" : "en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

// Joining / leaving dates may be saved as "YYYY-MM-DD" text or as a Firestore
// Timestamp. Always turn them into "YYYY-MM-DD" ("" when missing).
function toISODate(v: unknown): string {
  if (!v) return "";
  if (typeof v === "string") return v.slice(0, 10);
  let d: Date | null = null;
  if (v instanceof Date) d = v;
  else if (
    typeof v === "object" &&
    "toDate" in v &&
    typeof (v as { toDate: unknown }).toDate === "function"
  ) {
    d = (v as { toDate: () => Date }).toDate();
  }
  if (!d || Number.isNaN(d.getTime())) return "";
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

// Was this person working on the given day? The joining day and the last
// working day (the leaving date) both count as working days.
function employedOn(e: Employee, date: string) {
  return (!e.joiningDate || e.joiningDate <= date) && (!e.leavingDate || e.leavingDate >= date);
}

// First visible letter of a name. Tamil letters can be several characters long,
// so charAt(0) would cut them in half.
type SegmenterCtor = new (
  locale?: string,
  options?: { granularity: "grapheme" },
) => { segment(input: string): Iterable<{ segment: string }> };

function initialOf(name: string) {
  const s = name.trim();
  if (!s) return "?";
  try {
    const Seg = (Intl as unknown as { Segmenter?: SegmenterCtor }).Segmenter;
    if (Seg) {
      const first = [...new Seg(undefined, { granularity: "grapheme" }).segment(s)][0];
      if (first) return first.segment.toUpperCase();
    }
  } catch {
    /* fall through */
  }
  return s.charAt(0).toUpperCase();
}

/* ------------------------------------------------------------------ */
/* Result pop-up                                                     */
/* ------------------------------------------------------------------ */

function ResultModal({
  open,
  variant,
  title,
  message,
  detail,
  okLabel,
  onClose,
}: {
  open: boolean;
  variant: "success" | "error";
  title: string;
  message: string;
  detail?: string;
  okLabel: string;
  onClose: () => void;
}) {
  const okRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    okRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  const success = variant === "success";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
    >
      <style>{`@keyframes maayon-pop{from{opacity:0;transform:scale(.92)}to{opacity:1;transform:scale(1)}}`}</style>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="result-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-2xl border border-[#E3D5BE] bg-[#FFFBF5] p-6 text-center shadow-xl"
        style={{ animation: "maayon-pop .18s ease-out" }}
      >
        <div
          className={`mx-auto mb-4 flex size-16 items-center justify-center rounded-full ${
            success ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"
          }`}
        >
          {success ? <CheckCircle2 className="size-9" /> : <XCircle className="size-9" />}
        </div>
        <h2 id="result-title" className="text-xl font-bold leading-snug text-[#510A06]">
          {title}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-[#645B47]">{message}</p>
        {detail && <p className="mt-2 break-words text-xs text-red-600">{detail}</p>}
        <button
          ref={okRef}
          type="button"
          onClick={onClose}
          className="mt-6 h-12 w-full rounded-lg bg-[#510A06] text-sm font-semibold text-white transition hover:bg-[#6B1109] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C2A181] focus-visible:ring-offset-2"
        >
          {okLabel}
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Language toggle                                                   */
/* ------------------------------------------------------------------ */

function LangToggle({
  lang,
  label,
  onChange,
}: {
  lang: Lang;
  label: string;
  onChange: (l: Lang) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex shrink-0 overflow-hidden rounded-lg border border-[#E3D5BE] bg-white text-xs font-semibold"
    >
      {(["ta", "en"] as Lang[]).map((l) => (
        <button
          key={l}
          type="button"
          aria-pressed={lang === l}
          onClick={() => onChange(l)}
          className={`px-3 py-2 ${
            lang === l ? "bg-[#510A06] text-white" : "text-[#645B47] hover:bg-[#F5EBDA]"
          }`}
        >
          {l === "ta" ? "தமிழ்" : "EN"}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* One employee row                                                  */
/* ------------------------------------------------------------------ */

function EmployeeRow({
  emp,
  t,
  selected,
  isDraft,
  isSaved,
  isLastDay,
  onMark,
}: {
  emp: Employee;
  t: Dict;
  selected: Status | undefined;
  isDraft: boolean;
  isSaved: boolean;
  isLastDay: boolean;
  onMark: (status: Status) => void;
}) {
  return (
    <li className="flex flex-col gap-3 rounded-xl border border-[#E8DCC8] bg-[#FFFBF5] p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#510A06]/10 font-semibold text-[#510A06]">
          {initialOf(emp.name)}
        </div>
        <div className="min-w-0">
          <p className="truncate font-semibold">{emp.name}</p>
          <p className="truncate text-xs text-[#8A7A63]">{emp.role || "—"}</p>
          {isLastDay && <p className="mt-0.5 text-xs font-medium text-amber-700">{t.lastDay}</p>}
          {isDraft && <p className="mt-0.5 text-xs font-medium text-amber-700">{t.rowUnsaved}</p>}
          {!isDraft && !isSaved && (
            <p className="mt-0.5 inline-flex items-center gap-1 text-xs font-semibold text-amber-700">
              <AlertTriangle className="size-3" />
              {t.rowUnmarked}
            </p>
          )}
          {isSaved && (
            <p className="mt-0.5 flex items-center gap-1 text-xs font-medium text-green-700">
              <CheckCircle2 className="size-3" />
              {t.rowSaved}
            </p>
          )}
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2 sm:w-72">
        {OPTIONS.map((opt) => (
          <button
            key={opt.value}
            type="button"
            onClick={() => onMark(opt.value)}
            className={`h-10 rounded-lg border text-sm font-semibold transition ${
              selected === opt.value
                ? opt.active
                : "border-[#E3D5BE] bg-white text-[#645B47] hover:bg-[#F5EBDA]"
            }`}
          >
            {t[opt.labelKey]}
          </button>
        ))}
      </div>
    </li>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                              */
/* ------------------------------------------------------------------ */

/**
 * The attendance screen shared by HR and the owner.
 * Both can pick any date up to today (never a future date), mark attendance
 * for that date, and come back to today.
 *
 * Only employees who were working on the selected date are listed, so someone
 * who has left no longer appears for today, but can still be marked for any
 * earlier date up to their last working day.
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

  const [lang, setLangState] = useState<Lang>(readLang);
  const t = TEXT[lang];
  const isTa = lang === "ta";
  const changeLang = (l: Lang) => {
    setLangState(l);
    try {
      localStorage.setItem(LANG_KEY, l);
    } catch {
      /* ignore */
    }
  };

  // The date on screen. HR and the owner can both change it.
  const [viewDate, setViewDate] = useState(today);
  const day = viewDate;

  const dateLabel = useMemo(() => formatDate(day, lang), [day, lang]);

  // Every employee record, including people who have left
  const [employees, setEmployees] = useState<Employee[]>([]);
  // Unsaved marks for the date on screen, by employee id
  const [draft, setDraft] = useState<Record<string, Status>>({});
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<ErrState>(null);
  // The pop-up shown after submitting
  const [result, setResult] = useState<
    { type: "success"; count: number; date: string } | { type: "error" } | null
  >(null);
  const closeResult = useCallback(() => setResult(null), []);

  // Live attendance for the date on screen, and for this Mon–Sat week up to today for unmarked alerts
  const { records, error: attError } = useAttendance(day, day);
  const currentWeekMon = useMemo(() => weekStart(today), [today]);
  const weekAtt = useAttendance(currentWeekMon, today);
  const [onlyUnmarked, setOnlyUnmarked] = useState(false);

  // Only this date's records (the list can briefly hold the previous date's while switching)
  const recordByEmp = useMemo(
    () => new Map(records.filter((r) => r.date === day).map((r) => [r.employeeId, r])),
    [records, day],
  );

  // The people who were working on the date on screen
  const roster = useMemo(() => employees.filter((e) => employedOn(e, day)), [employees, day]);
  const hiddenCount = employees.length - roster.length;

  const statusOf = (empId: string): Status | undefined =>
    draft[empId] ?? recordByEmp.get(empId)?.status;

  const weekUnmarked = useMemo(() => {
    if (loading || employees.length === 0) return [];
    const dates = workingDatesInWeek(currentWeekMon).filter((d) => d <= today);
    return findUnmarkedAttendance({
      employees: employees.map((e) => ({
        id: e.id,
        name: e.name,
        joiningDate: e.joiningDate,
        leavingDate: e.leavingDate || null,
      })),
      records: weekAtt.records.map((r) => ({ employeeId: r.employeeId, date: r.date })),
      dates,
    });
  }, [loading, employees, weekAtt.records, currentWeekMon, today]);

  const todayUnmarkedEntry = weekUnmarked.find((x) => x.date === today);
  const earlierUnmarked = weekUnmarked.filter((x) => x.date !== today);

  async function loadEmployees() {
    setLoading(true);
    setError(null);
    try {
      const empSnap = await getDocs(collection(db, "employees"));
      const list: Employee[] = empSnap.docs
        .map((d) => ({ id: d.id, data: d.data() as Record<string, unknown> }))
        .filter(({ data }) => {
          // Skip records switched off without a leaving date. People who have a
          // leaving date are kept so earlier days can still be marked.
          return data["active"] !== false || Boolean(toISODate(data["leavingDate"]));
        })
        .map(({ id, data }) => ({
          id,
          name: String(data["name"] ?? "Unnamed"),
          role: String(data["role"] ?? ""),
          joiningDate: toISODate(data["joiningDate"]),
          leavingDate: toISODate(data["leavingDate"]),
        }))
        .sort((a, b) => a.name.localeCompare(b.name));
      setEmployees(list);
    } catch (err) {
      console.error("load error:", err);
      setError(toErr(err));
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
        setError({ kind: "signedOut" });
      }
    });
    return () => unsubscribe();
  }, []);

  // Search by name in English (Tanglish) or Tamil, or by role.
  // Example: typing "mur" finds முருகன், முருகேசன், முரளி (works offline).
  const filtered = useMemo(() => {
    const q = search.trim();
    const lower = q.toLowerCase();
    return roster.filter((e) => {
      if (onlyUnmarked && (draft[e.id] ?? recordByEmp.get(e.id)?.status) !== undefined) {
        return false;
      }
      if (!q) return true;
      return matchesName(e.name, q) || e.role.toLowerCase().includes(lower);
    });
  }, [roster, search, onlyUnmarked, draft, recordByEmp]);

  const counts = useMemo(() => {
    const c = { full: 0, half: 0, leave: 0 };
    roster.forEach((e) => {
      const s = draft[e.id] ?? recordByEmp.get(e.id)?.status;
      if (s) c[s]++;
    });
    return { ...c, unmarked: roster.length - c.full - c.half - c.leave };
  }, [roster, draft, recordByEmp]);

  const draftCount = Object.keys(draft).length;

  const mark = (id: string, status: Status) => {
    // HR and the owner can mark today or any earlier date, never a future date.
    if (day > today) return;
    const saved = recordByEmp.get(id)?.status;
    setDraft((prev) => {
      const next = { ...prev };
      // Choosing what is already saved is not a change
      if (saved === status) delete next[id];
      else next[id] = status;
      return next;
    });
  };

  // Switch to another date (HR and owner). Future dates are not allowed.
  const goToDate = (next: string) => {
    const target = next > today ? today : next;
    if (target === day) return;
    if (draftCount > 0 && !window.confirm(t.discardConfirm)) {
      return;
    }
    setDraft({});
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
    setError(null);
    setResult(null);
    try {
      await saveAttendance(entries, { isOwner });
      setDraft({});
      // Only reached when the save really succeeded
      setResult({ type: "success", count: entries.length, date: day });
    } catch (err) {
      console.error("submit error:", err);
      setError(toErr(err));
      setResult({ type: "error" });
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
      setError(toErr(err));
    }
  }

  async function handleLogout() {
    signOut();
    await logoutUser();
    await navigate({ to: "/login" });
  }

  const errorMessage = error
    ? error.kind === "signedOut"
      ? t.signedOut
      : error.kind === "permission"
        ? t.permissionDenied
        : error.text || t.somethingWrong
    : "";
  const shownError = errorMessage || attError;

  // Fonts: English headings keep El Messiri, Tamil headings use its pair, Arima.
  // Body text uses Manrope, with Noto Serif Tamil for the Tamil letters.
  const headingFont = isTa ? "'Arima', 'Noto Serif Tamil', serif" : "'El Messiri', serif";
  const bodyStyle = {
    fontFamily: "'Manrope', 'Noto Serif Tamil', sans-serif",
    lineHeight: isTa ? 1.65 : undefined,
  } as const;

  const langToggle = <LangToggle lang={lang} label={t.language} onChange={changeLang} />;

  const submitBar = (
    <div
      className={
        embedded
          ? "sticky bottom-0 z-10 mt-6 rounded-xl border border-[#E3D5BE] bg-[#FFFBF5]/95 p-3 shadow-sm backdrop-blur"
          : "fixed inset-x-0 bottom-0 border-t border-[#E3D5BE] bg-[#FFFBF5]/95 p-3 backdrop-blur"
      }
    >
      <div className={embedded ? "" : "mx-auto max-w-3xl"}>
        <button
          onClick={submit}
          disabled={saving || draftCount === 0}
          className="w-full rounded-lg bg-[#510A06] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#6B1109] disabled:opacity-50"
        >
          {saving ? t.submitting : t.submit}
        </button>
      </div>
    </div>
  );

  const header = embedded ? (
    <div className="flex items-start justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold text-[#510A06]" style={{ fontFamily: headingFont }}>
          {t.markAttendance}
        </h1>
        <p className="mt-1 text-sm text-[#8A7A63]">{dateLabel}</p>
      </div>
      {langToggle}
    </div>
  ) : (
    <div className="flex items-start justify-between gap-3">
      <div>
        <p
          className={`text-xs font-bold text-[#510A06] ${isTa ? "" : "tracking-[0.3em]"}`}
          style={{ fontFamily: headingFont }}
        >
          {isTa ? "மாயோன்" : "MAAYON"} · {badge}
        </p>
        <h1 className="mt-1 text-3xl font-bold text-[#510A06]" style={{ fontFamily: headingFont }}>
          {t.attendance}
        </h1>
        <p className="mt-1 text-sm text-[#8A7A63]">{dateLabel}</p>
      </div>
      <div className="flex flex-col items-end gap-2">
        <button
          onClick={handleLogout}
          className="flex items-center gap-2 rounded-lg border border-[#E3D5BE] bg-[#FFFBF5] px-3 py-2 text-sm font-medium text-[#645B47] hover:bg-[#F5EBDA]"
        >
          <LogOut className="size-4" />
          {t.logout}
        </button>
        {langToggle}
      </div>
    </div>
  );

  const summary = [
    { key: "full", label: t.full, value: counts.full },
    { key: "half", label: t.half, value: counts.half },
    { key: "leave", label: t.leave, value: counts.leave },
    { key: "unmarked", label: t.notMarked, value: counts.unmarked },
  ];

  return (
    <div
      lang={lang}
      style={bodyStyle}
      className={embedded ? "text-[#2B1A12]" : "min-h-screen bg-[#FBF3E6] pb-28 text-[#2B1A12]"}
    >
      <div className={embedded ? "max-w-3xl" : "mx-auto max-w-3xl px-4 pt-6"}>
        {header}

        {/* Choose any date (HR and owner) */}
        <div className="mt-5 rounded-xl border border-[#E8DCC8] bg-[#FFFBF5] p-3">
          <p className="mb-2 flex items-center gap-2 text-xs font-semibold text-[#8A7A63]">
            <CalendarDays className="size-4 shrink-0" />
            {t.chooseDate}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              aria-label={t.prevDay}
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
              aria-label={t.nextDay}
              className={navBtn}
              disabled={day >= today}
              onClick={() => goToDate(addDays(day, 1))}
            >
              <ChevronRight className="size-4" />
            </button>
            <button type="button" className={chip} onClick={() => goToDate(today)}>
              {t.today}
            </button>
            <button type="button" className={chip} onClick={() => goToDate(addDays(today, -1))}>
              {t.yesterday}
            </button>
          </div>
          {day < today && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
              <span>{t.earlierWarning}</span>
              <button
                type="button"
                onClick={() => goToDate(today)}
                className="rounded-md border border-amber-300 bg-white px-2 py-1 font-semibold text-amber-800 hover:bg-amber-100"
              >
                {t.backToToday}
              </button>
            </div>
          )}
          {!loading && hiddenCount > 0 && (
            <p className="mt-3 text-xs text-[#8A7A63]">{t.hiddenNote(hiddenCount)}</p>
          )}
        </div>

        {/* Unmarked attendance notification (today + earlier Mon–Sat days this week) */}
        {(todayUnmarkedEntry || earlierUnmarked.length > 0) && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-amber-950"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold text-sm">
                <AlertTriangle className="size-4 shrink-0 text-amber-700" />
                <span>{t.unmarkedAlertTitle}</span>
              </div>
              {counts.unmarked > 0 && (
                <button
                  type="button"
                  onClick={() => setOnlyUnmarked((v) => !v)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                    onlyUnmarked
                      ? "border-[#510A06] bg-[#510A06] text-white"
                      : "border-amber-300 bg-white text-amber-900 hover:bg-amber-100"
                  }`}
                >
                  {onlyUnmarked ? t.showAllStaff : `${t.showUnmarkedOnly} (${counts.unmarked})`}
                </button>
              )}
            </div>
            {todayUnmarkedEntry && (
              <p className="mt-1.5 text-xs">
                {t.unmarkedTodayMsg(todayUnmarkedEntry.unmarked.length)}{" "}
                <span className="font-medium">
                  (
                  {todayUnmarkedEntry.unmarked
                    .slice(0, 4)
                    .map((u) => u.name)
                    .join(", ")}
                  {todayUnmarkedEntry.unmarked.length > 4
                    ? ` +${todayUnmarkedEntry.unmarked.length - 4}`
                    : ""}
                  )
                </span>
              </p>
            )}
            {earlierUnmarked.length > 0 && (
              <div className="mt-2">
                <p className="text-xs text-amber-900">{t.unmarkedWeekDaysLabel}</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {earlierUnmarked.map((item) => {
                    const label = parseISO(item.date).toLocaleDateString(
                      lang === "ta" ? "ta-IN" : "en-IN",
                      { weekday: "short", day: "numeric", month: "short" },
                    );
                    return (
                      <button
                        key={item.date}
                        type="button"
                        onClick={() => goToDate(item.date)}
                        className={`rounded-md border px-2 py-1 text-xs font-semibold transition ${
                          day === item.date
                            ? "border-[#510A06] bg-[#510A06] text-white"
                            : "border-amber-300 bg-white text-amber-900 hover:bg-amber-100"
                        }`}
                      >
                        {label} ({item.unmarked.length})
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Summary */}
        <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {summary.map((s) => (
            <div key={s.key} className="rounded-xl border border-[#E8DCC8] bg-[#FFFBF5] px-3 py-2">
              <p className="text-xs text-[#8A7A63]">{s.label}</p>
              <p className="text-xl font-bold text-[#510A06]">{s.value}</p>
            </div>
          ))}
        </div>

        {/* Search */}
        <div className="relative mt-4">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#8A7A63]" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.searchPlaceholder}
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
              {t.loadingEmployees}
            </li>
          )}

          {!loading && !shownError && employees.length === 0 && (
            <li className="rounded-xl border border-dashed border-[#D9C9AC] bg-[#FFFBF5] p-8 text-center">
              <p className="font-semibold">{t.noEmployeesTitle}</p>
              <p className="mt-1 text-sm text-[#8A7A63]">{t.noEmployeesHint}</p>
              <button
                onClick={addSamples}
                className="mt-4 rounded-lg bg-[#510A06] px-4 py-2 text-sm font-semibold text-white hover:bg-[#6B1109]"
              >
                {t.addSamples}
              </button>
            </li>
          )}

          {!loading && !shownError && employees.length > 0 && roster.length === 0 && (
            <li className="rounded-xl border border-dashed border-[#E3D5BE] p-8 text-center text-sm text-[#8A7A63]">
              {t.noneOnDate}
            </li>
          )}

          {!loading && roster.length > 0 && filtered.length === 0 && (
            <li className="rounded-xl border border-dashed border-[#E3D5BE] p-8 text-center text-sm text-[#8A7A63]">
              {onlyUnmarked && !search.trim() ? t.noUnmarkedOnDate : t.noMatch(search)}
            </li>
          )}

          {filtered.map((emp) => (
            <EmployeeRow
              key={emp.id}
              emp={emp}
              t={t}
              selected={statusOf(emp.id)}
              isDraft={draft[emp.id] !== undefined}
              isSaved={draft[emp.id] === undefined && recordByEmp.has(emp.id)}
              isLastDay={emp.leavingDate !== "" && emp.leavingDate === day}
              onMark={(status) => mark(emp.id, status)}
            />
          ))}
        </ul>

        {embedded && submitBar}
      </div>

      {!embedded && submitBar}

      <ResultModal
        open={result !== null}
        variant={result?.type === "error" ? "error" : "success"}
        title={result?.type === "error" ? t.errorTitle : t.successTitle}
        message={
          result?.type === "error"
            ? t.errorBody
            : result?.type === "success"
              ? t.successBody(result.count, formatDate(result.date, lang))
              : ""
        }
        {...(result?.type === "error" && errorMessage !== undefined
          ? { detail: errorMessage }
          : {})}
        okLabel={t.ok}
        onClose={closeResult}
      />
    </div>
  );
}
