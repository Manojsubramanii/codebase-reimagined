import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import {
  collection,
  doc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  where,
} from "firebase/firestore";
import { CheckCircle2, ChevronLeft, ChevronRight, LogOut, Search, XCircle } from "lucide-react";
import { addDays, computeDailyWage, computeWeeklyWage, round2, saturdayOfWeek } from "@/lib/calc";
import { currentUser, signOut } from "@/lib/db";
import { fieldsFor, type SalarySettings } from "@/lib/types";
import { logoutUser } from "@/services/authService";
import { useAttendance } from "@/services/attendanceService";
import { useEmployees } from "@/services/employeeService";
import { addAdvance, AdvanceLimitError } from "@/services/advanceService";
import {
  addExpense,
  EXPENSE_CATEGORIES as CATEGORIES,
  type ExpenseAccount,
  type ExpenseCategory,
} from "@/services/expenseService";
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

type WageMode = "daily" | "weekly";
type ManagerTab = "wages" | "advances" | "expenses";

// Only what this page needs. Phone, address, photo etc. are not kept here.
type Employee = {
  id: string;
  name: string;
  role: string;
  joiningDate: string;
  leavingDate: string | null;
  wageType: WageMode | null; // from the salary type set by the owner
  dailyRate: number | null;
  weeklyRate: number | null;
  advanceLimit: number; // 0 = no limit
};

type Advance = {
  id: string;
  employeeId: string;
  employeeName: string;
  amount: number;
  date: string;
  note: string;
  createdMs: number;
};

/* ------------------------------------------------------------------ */
/* Language (Tamil by default, English available)                       */
/* ------------------------------------------------------------------ */

type Lang = "ta" | "en";
const LANG_KEY = "lang"; // same key as the attendance page, so the choice is shared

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
  manager: "MANAGER",
  wages: "Wages",
  advances: "Advances",
  expenses: "Expenses",
  logout: "Logout",
  language: "Language",

  loadingEmployees: "Loading employees...",
  noEmployeesTitle: "No employees yet",
  noEmployeesHint: "Ask the owner to add employees.",

  signedOut: "You are signed out. Please log in again.",
  permissionDenied: "You do not have permission to do this. Please contact the owner.",
  somethingWrong: "Something went wrong. Please try again.",
  chooseEmployee: "Choose an employee.",
  chooseCategory: "Choose a category.",
  badAmount: "Enter an amount greater than 0.",
  overLimit: (limit: string, used: string, left: string) =>
    `Advance limit is ${limit}. ${used} is already outstanding, so at most ${left} more can be given.`,

  ok: "OK",
  errorTitle: "Could not save",
  errorBody: "Your changes were not saved. Please try again.",

  // wages tab
  dailyWages: "Daily wages",
  weeklyWages: "Weekly wages",
  today: "Today",
  thisWeek: (label: string) => `Week (Mon–Sat): ${label}`,
  paydaySaturday: (sat: string) => `Saturday payday: ${sat}`,
  prevWeek: "Previous week",
  nextWeek: "Next week",
  currentWeekBtn: "This week",
  paid: "Paid",
  pending: "Pending",
  totalPayable: "Total payable",
  payable: "Payable",
  absentDeduction: (absent: number, half: number, ded: string) => {
    const parts: string[] = [];
    if (absent > 0) parts.push(`${absent}d absent`);
    if (half > 0) parts.push(`${half} half`);
    return `${parts.join(", ")} (-${ded})`;
  },
  workedDaysLabel: (worked: number) => `${worked}/6 days worked`,
  unmarkedDaysLabel: (n: number) => `${n} day${n === 1 ? "" : "s"} attendance unmarked`,
  dailyPresent: "Full day",
  dailyHalf: (ded: string) => `Half day (-${ded})`,
  dailyLeave: "Absent (Leave)",
  dailyUnmarked: "Attendance not marked",
  pay: "Pay",
  undo: "Undo",
  searchPlaceholder: "Search by name or role",
  perDay: "day",
  perWeek: "week",
  noAmount: "No amount set",
  noWageEmployees: (mode: WageMode) => `No ${mode}-wage employees.`,
  noMatch: (q: string) => `No employee matches "${q}".`,
  paidOf: (paid: number, total: number) => `${paid} of ${total} paid`,
  paidAtLabel: (time: string) => `Paid at ${time}`,
  paidToast: (name: string, amount: string | null) =>
    amount ? `${name}: ${amount} paid.` : `${name} marked as paid.`,
  undoToast: (name: string) => `${name}: payment mark removed.`,
  payFailed: "The payment was not saved. Please try again.",
  saving: "Saving...",

  // advances tab
  newAdvance: "New advance",
  employee: "Employee",
  selectEmployee: "Select employee",
  alreadyOutstanding: "Already outstanding:",
  limitLabel: "Advance limit:",
  canStillGive: "Can still give:",
  amountLabel: "Amount (₹)",
  dateLabel: "Date",
  noteLabel: "Note (optional)",
  notePlaceholder: "e.g. medical, festival",
  saveAdvance: "Save advance",
  outstandingTitle: "Outstanding advances",
  deductNote: "Will be deducted from salary.",
  loading: "Loading...",
  noOutstanding: "No outstanding advances.",
  recentTitle: "Recent advances",
  nothingYet: "Nothing yet.",
  advanceSavedMsg: (name: string, amount: string) => `Advance of ${amount} saved for ${name}.`,
  advanceSuccessTitle: "Advance saved successfully",

  // expenses tab
  newExpense: "New expense",
  timeLabel: "Time",
  categoryLabel: "Category",
  selectCategory: "Select category",
  accountLabel: "Account",
  cash: "Cash",
  gpayCard: "GPay / Card",
  expenseNotePlaceholder: "e.g. repair on machine",
  paidToLabel: "Paid to (optional)",
  paidToPlaceholder: "e.g. Suresh (designer)",
  addExpense: "Add expense",
  expenseSuccessTitle: "Expense added successfully",
  expenseSavedMsg: (category: string, amount: string) => `${category}: ${amount} added.`,
};

type Dict = typeof en;

const ta: Dict = {
  manager: "மேலாளர்",
  wages: "ஊதியம்",
  advances: "முன்பணம்",
  expenses: "செலவுகள்",
  logout: "வெளியேறு",
  language: "மொழி",

  loadingEmployees: "ஊழியர்கள் ஏற்றப்படுகிறார்கள்...",
  noEmployeesTitle: "இன்னும் ஊழியர்கள் இல்லை",
  noEmployeesHint: "ஊழியர்களைச் சேர்க்க உரிமையாளரிடம் கேளுங்கள்.",

  signedOut: "நீங்கள் வெளியேறிவிட்டீர்கள். மீண்டும் உள்நுழையவும்.",
  permissionDenied: "இந்தச் செயலைச் செய்ய உங்களுக்கு அனுமதி இல்லை. உரிமையாளரைத் தொடர்பு கொள்ளவும்.",
  somethingWrong: "ஏதோ தவறு ஏற்பட்டுள்ளது. மீண்டும் முயற்சிக்கவும்.",
  chooseEmployee: "ஊழியரைத் தேர்ந்தெடுக்கவும்.",
  chooseCategory: "வகையைத் தேர்ந்தெடுக்கவும்.",
  badAmount: "0-ஐ விட அதிகமான தொகையை உள்ளிடவும்.",
  overLimit: (limit: string, used: string, left: string) =>
    `முன்பணம் வரம்பு ${limit}. ஏற்கனவே ${used} நிலுவையில் உள்ளது, எனவே இன்னும் அதிகபட்சம் ${left} மட்டுமே வழங்கலாம்.`,

  ok: "சரி",
  errorTitle: "சேமிக்க முடியவில்லை",
  errorBody: "உங்கள் மாற்றங்கள் சேமிக்கப்படவில்லை. மீண்டும் முயற்சிக்கவும்.",

  dailyWages: "தினசரி ஊதியம்",
  weeklyWages: "வாராந்திர ஊதியம்",
  today: "இன்று",
  thisWeek: (label: string) => `வாரம் (திங்கள்–சனி): ${label}`,
  paydaySaturday: (sat: string) => `சனி ஊதிய நாள்: ${sat}`,
  prevWeek: "முந்தைய வாரம்",
  nextWeek: "அடுத்த வாரம்",
  currentWeekBtn: "இந்த வாரம்",
  paid: "வழங்கப்பட்டது",
  pending: "நிலுவை",
  totalPayable: "மொத்த ஊதியம்",
  payable: "வழங்க வேண்டியது",
  absentDeduction: (absent: number, half: number, ded: string) => {
    const parts: string[] = [];
    if (absent > 0) parts.push(`${absent} நாள் விடுப்பு`);
    if (half > 0) parts.push(`${half} அரை நாள்`);
    return `${parts.join(", ")} (-${ded})`;
  },
  workedDaysLabel: (worked: number) => `6-இல் ${worked} நாட்கள் வேலை`,
  unmarkedDaysLabel: (n: number) => `${n} நாள் வருகை குறிக்கப்படவில்லை`,
  dailyPresent: "முழு நாள்",
  dailyHalf: (ded: string) => `அரை நாள் (-${ded})`,
  dailyLeave: "விடுப்பு (வரவில்லை)",
  dailyUnmarked: "வருகை குறிக்கப்படவில்லை",
  pay: "வழங்கு",
  undo: "ரத்து செய்",
  searchPlaceholder: "பெயர் அல்லது பணியின் மூலம் தேடுக",
  perDay: "நாள்",
  perWeek: "வாரம்",
  noAmount: "தொகை அமைக்கப்படவில்லை",
  noWageEmployees: (mode: WageMode) =>
    `${mode === "daily" ? "தினசரி" : "வாராந்திர"} ஊதிய ஊழியர்கள் இல்லை.`,
  noMatch: (q: string) => `"${q}" என்பதற்குப் பொருந்தும் ஊழியர் இல்லை.`,
  paidOf: (paid: number, total: number) => `${total} பேரில் ${paid} பேருக்கு வழங்கப்பட்டது`,
  paidAtLabel: (time: string) => `வழங்கிய நேரம்: ${time}`,
  paidToast: (name: string, amount: string | null) =>
    amount ? `${name} - ${amount} வழங்கப்பட்டது.` : `${name} - வழங்கப்பட்டது.`,
  undoToast: (name: string) => `${name} - வழங்கப்பட்டது என்ற குறிப்பு நீக்கப்பட்டது.`,
  payFailed: "வழங்கிய நிலை சேமிக்கப்படவில்லை. மீண்டும் முயற்சிக்கவும்.",
  saving: "சேமிக்கப்படுகிறது...",

  newAdvance: "புதிய முன்பணம்",
  employee: "ஊழியர்",
  selectEmployee: "ஊழியரைத் தேர்ந்தெடுக்கவும்",
  alreadyOutstanding: "ஏற்கனவே நிலுவையில் உள்ளது:",
  limitLabel: "முன்பணம் வரம்பு:",
  canStillGive: "இன்னும் வழங்கக்கூடியது:",
  amountLabel: "தொகை (₹)",
  dateLabel: "தேதி",
  noteLabel: "குறிப்பு (விருப்பம்)",
  notePlaceholder: "எ.கா. மருத்துவம், பண்டிகை",
  saveAdvance: "முன்பணத்தைச் சேமிக்கவும்",
  outstandingTitle: "நிலுவையில் உள்ள முன்பணங்கள்",
  deductNote: "சம்பளத்தில் கழிக்கப்படும்.",
  loading: "ஏற்றப்படுகிறது...",
  noOutstanding: "நிலுவையில் முன்பணம் இல்லை.",
  recentTitle: "சமீபத்திய முன்பணங்கள்",
  nothingYet: "இதுவரை எதுவும் இல்லை.",
  advanceSavedMsg: (name: string, amount: string) =>
    `${name} அவர்களுக்கான ${amount} முன்பணம் சேமிக்கப்பட்டது.`,
  advanceSuccessTitle: "முன்பணம் வெற்றிகரமாகச் சேமிக்கப்பட்டது",

  newExpense: "புதிய செலவு",
  timeLabel: "நேரம்",
  categoryLabel: "வகை",
  selectCategory: "வகையைத் தேர்ந்தெடுக்கவும்",
  accountLabel: "கணக்கு",
  cash: "ரொக்கம்",
  gpayCard: "GPay / கார்டு",
  expenseNotePlaceholder: "எ.கா. இயந்திர பழுது",
  paidToLabel: "யாருக்கு வழங்கப்பட்டது (விருப்பம்)",
  paidToPlaceholder: "எ.கா. சுரேஷ் (டிசைனர்)",
  addExpense: "செலவைச் சேர்",
  expenseSuccessTitle: "செலவு வெற்றிகரமாகச் சேர்க்கப்பட்டது",
  expenseSavedMsg: (category: string, amount: string) => `${category}: ${amount} சேர்க்கப்பட்டது.`,
};

const TEXT: Record<Lang, Dict> = { ta, en };

/* ------------------------------------------------------------------ */
/* Errors (friendly text only; technical details go to the console)    */
/* ------------------------------------------------------------------ */

type ErrState = {
  kind:
    | "signedOut"
    | "permission"
    | "chooseEmployee"
    | "chooseCategory"
    | "badAmount"
    | "overLimit"
    | "other";
  limit?: number;
  used?: number;
} | null;

function toErr(err: unknown): NonNullable<ErrState> {
  const code =
    typeof err === "object" && err !== null && "code" in err
      ? String((err as { code: unknown }).code)
      : "";
  if (code.includes("permission-denied")) return { kind: "permission" };
  return { kind: "other" };
}

// The shared employee hook gives its error as text. Turn it into a friendly message.
function loadErr(message: string): NonNullable<ErrState> {
  const m = message.toLowerCase();
  if (m.includes("signed out")) return { kind: "signedOut" };
  if (m.includes("blocked") || m.includes("permission")) return { kind: "permission" };
  return { kind: "other" };
}

function errText(e: ErrState, t: Dict) {
  if (!e) return "";
  switch (e.kind) {
    case "signedOut":
      return t.signedOut;
    case "permission":
      return t.permissionDenied;
    case "chooseEmployee":
      return t.chooseEmployee;
    case "chooseCategory":
      return t.chooseCategory;
    case "badAmount":
      return t.badAmount;
    case "overLimit": {
      const limit = e.limit ?? 0;
      const used = e.used ?? 0;
      return t.overLimit(inr(limit), inr(used), inr(Math.max(0, limit - used)));
    }
    default:
      return t.somethingWrong;
  }
}

/* ------------------------------------------------------------------ */
/* Helpers                                                              */
/* ------------------------------------------------------------------ */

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
function formatShortISO(iso: string, lang: Lang) {
  const [y = 2026, m = 1, day = 1] = iso.split("-").map(Number);
  const d = new Date(y, m - 1, day);
  return d.toLocaleDateString(lang === "ta" ? "ta-IN" : "en-IN", {
    day: "numeric",
    month: "short",
  });
}
function weekRangeLabel(mondayIso: string, lang: Lang) {
  const satIso = saturdayOfWeek(mondayIso);
  return `${formatShortISO(mondayIso, lang)} – ${formatShortISO(satIso, lang)}`;
}

const inr = (n: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(n);

function toNum(v: unknown): number | null {
  if (v === null || v === undefined || v === "" || typeof v === "boolean") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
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

// Which wage list an employee belongs in, from the salary type the owner set.
// Monthly-salary employees (and anyone not set up) belong in neither list.
function wageTypeOf(s: SalarySettings | undefined): WageMode | null {
  if (!s) return null;
  const f = fieldsFor(s.salaryType);
  if (f.weekly && !f.daily) return "weekly";
  if (f.daily && !f.weekly) return "daily";
  return null;
}

// The amount comes only from the rate the owner saved, never guessed from other fields.
function wageAmount(e: Employee, mode: WageMode): number | null {
  if (e.wageType !== mode) return null;
  return mode === "daily" ? e.dailyRate : e.weeklyRate;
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
    <div
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
      className="grid gap-1 rounded-xl border border-[#E3D5BE] bg-[#F5EBDA] p-1"
    >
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

/* ------------------------------------------------------------------ */
/* Result modal ("Submitted successfully")                               */
/* ------------------------------------------------------------------ */

function ResultModal({
  open,
  variant,
  title,
  message,
  summary,
  detail,
  okLabel,
  onClose,
}: {
  open: boolean;
  variant: "success" | "error";
  title: string;
  message: string;
  summary?: string;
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
        {summary && (
          <p className="mt-3 rounded-lg bg-[#F5EBDA] px-3 py-2 text-sm font-semibold text-[#510A06]">
            {summary}
          </p>
        )}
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
/* Page                                                                 */
/* ------------------------------------------------------------------ */

function ManagerPage() {
  const navigate = useNavigate();
  const [tab, setTab] = useState<ManagerTab>("wages");

  // One shared, live employee list (current staff only; people who left are not included).
  // The same list feeds the Wages and Advances tabs, so employees are read from the database only once.
  const { items, loading, error: loadError } = useEmployees();

  const employees = useMemo<Employee[]>(
    () =>
      items
        .map(({ employee: e, settings: s, role }) => ({
          id: e.id,
          name: e.name || "Unnamed",
          role,
          joiningDate: e.joiningDate,
          leavingDate: e.leavingDate,
          wageType: wageTypeOf(s),
          dailyRate: toNum(s?.dailyRate),
          weeklyRate: toNum(s?.weeklyRate),
          advanceLimit: Number(s?.advanceLimit ?? 0) || 0,
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [items],
  );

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

  const dateLabel = useMemo(
    () =>
      new Date().toLocaleDateString(isTa ? "ta-IN" : "en-IN", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      }),
    [isTa],
  );

  async function handleLogout() {
    signOut();
    await logoutUser();
    await navigate({ to: "/login" });
  }

  const headingFont = isTa ? "'Arima', 'Noto Serif Tamil', serif" : "'El Messiri', serif";
  const bodyStyle = {
    fontFamily: "'Manrope', 'Noto Serif Tamil', sans-serif",
    lineHeight: isTa ? 1.65 : undefined,
  } as const;

  // The Expenses tab does not need the employee list, so employee loading/errors only matter on the other tabs.
  const needsEmployees = tab !== "expenses";
  const errMsg = needsEmployees && loadError ? errText(loadErr(loadError), t) : "";
  const heading = tab === "wages" ? t.wages : tab === "advances" ? t.advances : t.expenses;

  return (
    <div lang={lang} style={bodyStyle} className="min-h-screen bg-[#FBF3E6] pb-28 text-[#2B1A12]">
      <div className="mx-auto max-w-3xl px-4 pt-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p
              className={`text-xs font-bold text-[#510A06] ${isTa ? "" : "tracking-[0.3em]"}`}
              style={{ fontFamily: headingFont }}
            >
              {isTa ? "மாயோன்" : "MAAYON"} · {t.manager}
            </p>
            <h1
              className="mt-1 text-3xl font-bold text-[#510A06]"
              style={{ fontFamily: headingFont }}
            >
              {heading}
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
            <div
              role="group"
              aria-label={t.language}
              className="inline-flex shrink-0 overflow-hidden rounded-lg border border-[#E3D5BE] bg-white text-xs font-semibold"
            >
              {(["ta", "en"] as Lang[]).map((l) => (
                <button
                  key={l}
                  type="button"
                  aria-pressed={lang === l}
                  onClick={() => changeLang(l)}
                  className={`px-3 py-2 ${
                    lang === l ? "bg-[#510A06] text-white" : "text-[#645B47] hover:bg-[#F5EBDA]"
                  }`}
                >
                  {l === "ta" ? "தமிழ்" : "EN"}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-5">
          <Segmented
            value={tab}
            onChange={setTab}
            options={[
              { value: "wages", label: t.wages },
              { value: "advances", label: t.advances },
              { value: "expenses", label: t.expenses },
            ]}
          />
        </div>

        {errMsg && (
          <div className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-600">{errMsg}</div>
        )}

        {needsEmployees && loading && (
          <div className="mt-4 rounded-xl border border-dashed border-[#E3D5BE] p-8 text-center text-sm text-[#8A7A63]">
            {t.loadingEmployees}
          </div>
        )}

        {needsEmployees && !loading && !loadError && employees.length === 0 && (
          <div className="mt-4 rounded-xl border border-dashed border-[#D9C9AC] bg-[#FFFBF5] p-8 text-center">
            <p className="font-semibold">{t.noEmployeesTitle}</p>
            <p className="mt-1 text-sm text-[#8A7A63]">{t.noEmployeesHint}</p>
          </div>
        )}

        {tab === "wages" && !loading && !loadError && employees.length > 0 && (
          <WagesTab employees={employees} t={t} lang={lang} />
        )}

        {tab === "advances" && !loading && !loadError && employees.length > 0 && (
          <AdvancesTab employees={employees} t={t} />
        )}

        {tab === "expenses" && <ExpensesTab t={t} lang={lang} />}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Tab 1: did they get their daily / weekly wages?                       */
/* ------------------------------------------------------------------ */

function WagesTab({ employees, t, lang }: { employees: Employee[]; t: Dict; lang: Lang }) {
  const [mode, setMode] = useState<WageMode>("daily");
  const today = useMemo(() => todayISO(), []);
  const thisWeekStart = useMemo(() => toISO(mondayOfThisWeek()), []);
  const [weekStart, setWeekStart] = useState(thisWeekStart);
  const satDate = useMemo(() => saturdayOfWeek(weekStart), [weekStart]);
  const period = mode === "daily" ? today : weekStart;

  // Attendance for today (daily) or Mon–Sat (weekly) so absent/half days reduce wages automatically.
  const attStart = mode === "daily" ? today : weekStart;
  const attEnd = mode === "daily" ? today : satDate;
  const att = useAttendance(attStart, attEnd);

  // Who has been paid for this day / week (true = paid)
  const [paid, setPaid] = useState<Record<string, boolean>>({});
  // When each payment was marked (milliseconds), for the "Paid at 6:05 PM" line
  const [paidAt, setPaidAt] = useState<Record<string, number>>({});
  // Employees whose Pay / Undo is being saved right now
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const [search, setSearch] = useState("");
  const [error, setError] = useState<ErrState>(null);
  const [showError, setShowError] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const closeError = useCallback(() => setShowError(false), []);

  // Lets a save that finishes late know the manager has already switched Daily / Weekly
  const viewKey = `${mode}_${period}`;
  const viewKeyRef = useRef(viewKey);
  viewKeyRef.current = viewKey;

  // Daily tab: only daily-wage employees. Weekly tab: only weekly-wage employees.
  // Monthly-salary employees and anyone without a salary type are not listed.
  const list = useMemo(() => employees.filter((e) => e.wageType === mode), [employees, mode]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter((e) => e.name.toLowerCase().includes(q) || e.role.toLowerCase().includes(q));
  }, [list, search]);

  const attByEmp = useMemo(() => {
    const map = new Map<string, typeof att.records>();
    for (const r of att.records) {
      const arr = map.get(r.employeeId) ?? [];
      arr.push(r);
      map.set(r.employeeId, arr);
    }
    return map;
  }, [att.records]);

  const calcByEmp = useMemo(() => {
    const map = new Map<
      string,
      {
        baseRate: number | null;
        payable: number | null;
        deduction: number;
        workedDays: number;
        absentDays: number;
        halfDays: number;
        unmarkedCount: number;
        dailyStatus?: "full" | "half" | "leave";
      }
    >();
    for (const emp of list) {
      const baseRate = wageAmount(emp, mode);
      const recs = attByEmp.get(emp.id) ?? [];
      if (baseRate === null) {
        map.set(emp.id, {
          baseRate: null,
          payable: null,
          deduction: 0,
          workedDays: 0,
          absentDays: 0,
          halfDays: 0,
          unmarkedCount: 0,
        });
        continue;
      }
      if (mode === "weekly") {
        const w = computeWeeklyWage({
          weeklyRate: baseRate,
          joiningDate: emp.joiningDate,
          leavingDate: emp.leavingDate,
          weekStart,
          today,
          records: recs.map((r) => ({ date: r.date, status: r.status })),
        });
        map.set(emp.id, {
          baseRate,
          payable: w.payable,
          deduction: w.deduction,
          workedDays: w.workedDays,
          absentDays: w.absentDays,
          halfDays: w.halfDays,
          unmarkedCount: w.unmarkedDates.length,
        });
      } else {
        const st = recs.find((r) => r.date === today)?.status;
        const d = computeDailyWage(baseRate, st);
        map.set(emp.id, {
          baseRate,
          payable: d.payable,
          deduction: d.deduction,
          workedDays: d.worked,
          absentDays: st === "leave" ? 1 : 0,
          halfDays: st === "half" ? 1 : 0,
          unmarkedCount: d.unmarked ? 1 : 0,
          dailyStatus: st,
        });
      }
    }
    return map;
  }, [list, mode, attByEmp, weekStart, today]);

  // Load what was already saved for this day / week (only this wage type)
  useEffect(() => {
    let cancelled = false;
    setPaid({});
    setPaidAt({});
    setToast(null);
    setError(null);
    (async () => {
      try {
        const snap = await getDocs(
          query(collection(db, "wages"), where("period", "==", period), where("type", "==", mode)),
        );
        const existing: Record<string, boolean> = {};
        const times: Record<string, number> = {};
        snap.docs.forEach((d) => {
          const v = d.data();
          const id = String(v["employeeId"]);
          existing[id] = v["paid"] === true;
          const ms: number = v["updatedAt"]?.toMillis?.() ?? 0;
          if (ms) times[id] = ms;
        });
        if (!cancelled) {
          setPaid(existing);
          setPaidAt(times);
        }
      } catch (err) {
        console.error("wages load error:", err);
        if (!cancelled) setError(toErr(err));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [mode, period]);

  // Hide the small "paid" message after a few seconds
  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(id);
  }, [toast]);

  const paidCount = useMemo(() => list.filter((e) => paid[e.id] === true).length, [list, paid]);
  const pendingCount = list.length - paidCount;
  const totalPayable = useMemo(
    () =>
      round2(
        list.reduce((sum, e) => {
          const c = calcByEmp.get(e.id);
          return sum + (c?.payable ?? 0);
        }, 0),
      ),
    [list, calcByEmp],
  );

  // Pay (value = true) or Undo (value = false). Saves right away, so there is no Submit button.
  // One document per employee per day/week.
  async function setPayment(emp: Employee, value: boolean) {
    if (busy[emp.id]) return;
    const key = `${mode}_${period}`;
    const c = calcByEmp.get(emp.id);
    const amt = c?.payable ?? wageAmount(emp, mode);
    setBusy((b) => ({ ...b, [emp.id]: true }));
    setError(null);
    try {
      const payload =
        mode === "weekly"
          ? {
              employeeId: emp.id,
              employeeName: emp.name,
              type: mode,
              period,
              weekStart,
              weekEnd: satDate,
              paidDate: value ? today : null,
              paid: value,
              status: value ? "paid" : "pending",
              baseRate: c?.baseRate ?? null,
              deduction: c?.deduction ?? 0,
              days: c?.workedDays ?? 0,
              absentDays: c?.absentDays ?? 0,
              halfDays: c?.halfDays ?? 0,
              amount: amt,
              markedBy: auth.currentUser?.uid ?? null,
              updatedAt: serverTimestamp(),
            }
          : {
              employeeId: emp.id,
              employeeName: emp.name,
              type: mode,
              period,
              date: today,
              paidDate: value ? today : null,
              paid: value,
              status: value ? "paid" : "pending",
              baseRate: c?.baseRate ?? null,
              deduction: c?.deduction ?? 0,
              days: c?.workedDays ?? 1,
              absentDays: c?.absentDays ?? 0,
              halfDays: c?.halfDays ?? 0,
              amount: amt,
              markedBy: auth.currentUser?.uid ?? null,
              updatedAt: serverTimestamp(),
            };

      await setDoc(doc(db, "wages", `${mode}_${period}_${emp.id}`), payload);
      // Only reached when the save really succeeded
      if (viewKeyRef.current === key) {
        setPaid((p) => ({ ...p, [emp.id]: value }));
        setPaidAt((p) => ({ ...p, [emp.id]: Date.now() }));
        setToast(
          value ? t.paidToast(emp.name, amt !== null ? inr(amt) : null) : t.undoToast(emp.name),
        );
      }
    } catch (err) {
      console.error("wages save error:", err);
      setError(toErr(err));
      setShowError(true);
    } finally {
      setBusy((b) => {
        const next = { ...b };
        delete next[emp.id];
        return next;
      });
    }
  }

  const timeLabel = (ms: number) =>
    new Date(ms).toLocaleTimeString(lang === "ta" ? "ta-IN" : "en-IN", {
      hour: "numeric",
      minute: "2-digit",
    });

  const errMsg = errText(error, t);

  return (
    <>
      <div className="mt-4">
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { value: "daily", label: t.dailyWages },
            { value: "weekly", label: t.weeklyWages },
          ]}
        />
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-sm text-[#8A7A63]">
              {mode === "daily" ? t.today : t.thisWeek(weekRangeLabel(weekStart, lang))} ·{" "}
              {t.paidOf(paidCount, list.length)}
            </p>
            {mode === "weekly" && (
              <p className="text-xs font-medium text-[#510A06]">
                {t.paydaySaturday(formatShortISO(satDate, lang))}
              </p>
            )}
          </div>
          {mode === "weekly" && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label={t.prevWeek}
                onClick={() => setWeekStart((w) => addDays(w, -7))}
                className="flex size-8 items-center justify-center rounded-lg border border-[#E3D5BE] bg-[#FFFBF5] text-[#645B47] hover:bg-[#F5EBDA]"
              >
                <ChevronLeft className="size-4" />
              </button>
              <button
                type="button"
                onClick={() => setWeekStart(thisWeekStart)}
                className="h-8 rounded-lg border border-[#E3D5BE] bg-[#FFFBF5] px-2.5 text-xs font-medium text-[#645B47] hover:bg-[#F5EBDA]"
              >
                {t.currentWeekBtn}
              </button>
              <button
                type="button"
                aria-label={t.nextWeek}
                disabled={weekStart >= thisWeekStart}
                onClick={() => setWeekStart((w) => addDays(w, 7))}
                className="flex size-8 items-center justify-center rounded-lg border border-[#E3D5BE] bg-[#FFFBF5] text-[#645B47] hover:bg-[#F5EBDA] disabled:opacity-40"
              >
                <ChevronRight className="size-4" />
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2">
        {[
          { key: "paid", label: t.paid, value: paidCount },
          { key: "pending", label: t.pending, value: pendingCount },
          { key: "payable", label: t.totalPayable, value: inr(totalPayable) },
        ].map((s) => (
          <div key={s.key} className="rounded-xl border border-[#E8DCC8] bg-[#FFFBF5] px-3 py-2">
            <p className="text-xs text-[#8A7A63]">{s.label}</p>
            <p className="text-lg font-bold text-[#510A06] sm:text-xl">{s.value}</p>
          </div>
        ))}
      </div>

      <div className="relative mt-4">
        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#8A7A63]" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t.searchPlaceholder}
          className="h-11 w-full rounded-lg border border-[#E3D5BE] bg-[#FFFBF5] pl-10 pr-3 text-sm outline-none focus:border-[#C2A181]"
        />
      </div>

      {errMsg && <div className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-600">{errMsg}</div>}
      {att.error && (
        <div className="mt-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-800">{att.error}</div>
      )}

      <ul className="mt-4 space-y-3">
        {list.length === 0 && (
          <li className="rounded-xl border border-dashed border-[#E3D5BE] bg-[#FFFBF5] p-8 text-center text-sm text-[#8A7A63]">
            {t.noWageEmployees(mode)}
          </li>
        )}

        {list.length > 0 && visible.length === 0 && (
          <li className="rounded-xl border border-dashed border-[#E3D5BE] p-8 text-center text-sm text-[#8A7A63]">
            {t.noMatch(search)}
          </li>
        )}

        {visible.map((emp) => {
          const calc = calcByEmp.get(emp.id);
          const baseRate = calc?.baseRate ?? wageAmount(emp, mode);
          const payable = calc?.payable ?? baseRate;
          const deduction = calc?.deduction ?? 0;
          const isPaid = paid[emp.id] === true;
          const isBusy = busy[emp.id] === true;
          return (
            <li
              key={emp.id}
              className="flex flex-col gap-3 rounded-xl border border-[#E8DCC8] bg-[#FFFBF5] p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#510A06]/10 font-semibold text-[#510A06]">
                  {initialOf(emp.name)}
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate font-semibold">{emp.name}</p>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold ${
                        payable !== null
                          ? "bg-[#510A06]/10 text-[#510A06]"
                          : "bg-[#EADFC9] text-[#8A7A63]"
                      }`}
                    >
                      {payable !== null ? `${t.payable}: ${inr(payable)}` : t.noAmount}
                    </span>
                    {baseRate !== null && deduction > 0 && (
                      <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">
                        {mode === "weekly"
                          ? t.absentDeduction(
                              calc?.absentDays ?? 0,
                              calc?.halfDays ?? 0,
                              inr(deduction),
                            )
                          : calc?.dailyStatus === "leave"
                            ? t.dailyLeave
                            : t.dailyHalf(inr(deduction))}
                      </span>
                    )}
                  </div>
                  <p className="truncate text-xs text-[#8A7A63]">
                    {emp.role || "—"}
                    {baseRate !== null &&
                      ` · ${inr(baseRate)} / ${mode === "daily" ? t.perDay : t.perWeek}`}
                    {mode === "weekly" && calc ? ` · ${t.workedDaysLabel(calc.workedDays)}` : ""}
                    {mode === "daily" && calc?.dailyStatus === "full" ? ` · ${t.dailyPresent}` : ""}
                  </p>
                  {calc && calc.unmarkedCount > 0 && (
                    <p className="mt-0.5 text-xs font-medium text-amber-700">
                      {mode === "weekly"
                        ? t.unmarkedDaysLabel(calc.unmarkedCount)
                        : t.dailyUnmarked}
                    </p>
                  )}
                  {isPaid && paidAt[emp.id] ? (
                    <p className="mt-0.5 flex items-center gap-1 text-xs font-medium text-green-700">
                      <CheckCircle2 className="size-3" />
                      {t.paidAtLabel(timeLabel(paidAt[emp.id]!))}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="flex items-center gap-3 sm:justify-end">
                {isPaid ? (
                  <>
                    <span className="flex h-10 flex-1 items-center justify-center gap-2 rounded-lg border border-green-300 bg-green-50 px-4 text-sm font-semibold text-green-800 sm:w-44 sm:flex-none">
                      <CheckCircle2 className="size-4" />
                      {t.paid}
                    </span>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setPayment(emp, false)}
                      className="shrink-0 px-2 py-2 text-xs font-medium text-[#8A7A63] underline underline-offset-2 hover:text-[#510A06] disabled:opacity-50"
                    >
                      {isBusy ? t.saving : t.undo}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => setPayment(emp, true)}
                    className="h-10 w-full rounded-lg bg-[#510A06] px-6 text-sm font-semibold text-white transition hover:bg-[#6B1109] disabled:opacity-60 sm:w-44"
                  >
                    {isBusy ? t.saving : t.pay}
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {toast && (
        <div className="pointer-events-none fixed inset-x-0 bottom-5 z-40 flex justify-center px-4">
          <div
            role="status"
            aria-live="polite"
            className="flex max-w-sm items-center gap-2 rounded-xl bg-[#510A06] px-4 py-3 text-sm font-medium text-[#FBF4E6] shadow-lg"
          >
            <CheckCircle2 className="size-4 shrink-0" />
            <span>{toast}</span>
          </div>
        </div>
      )}

      <ResultModal
        open={showError}
        variant="error"
        title={t.errorTitle}
        message={t.payFailed}
        detail={errMsg}
        okLabel={t.ok}
        onClose={closeError}
      />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Tab 2: enter an advance (deducted from salary later)                  */
/* ------------------------------------------------------------------ */

function AdvancesTab({ employees, t }: { employees: Employee[]; t: Dict }) {
  const [employeeId, setEmployeeId] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayISO());
  const [note, setNote] = useState("");
  const [advances, setAdvances] = useState<Advance[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<ErrState>(null);
  // Name and amount of the advance that was just saved (kept as data so it follows the language)
  const [savedAdvance, setSavedAdvance] = useState<{ name: string; value: number } | null>(null);
  const [result, setResult] = useState<
    { type: "success"; name: string; value: number } | { type: "error" } | null
  >(null);
  const closeResult = useCallback(() => setResult(null), []);

  // Advance limit comes from the owner's salary settings. 0 / missing = no limit.
  const limitFor = (id: string): number => employees.find((e) => e.id === id)?.advanceLimit ?? 0;

  async function loadAdvances() {
    try {
      // Only advances not yet deducted from a salary
      const snap = await getDocs(query(collection(db, "advances"), where("deducted", "==", false)));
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
      setError(toErr(err));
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
    () => advances.reduce((sum, a) => sum + a.amount, 0),
    [advances],
  );

  const selectedOutstanding = employeeId ? (outstanding.get(employeeId)?.total ?? 0) : 0;
  const selectedLimit = employeeId ? limitFor(employeeId) : 0;
  const overLimitNow =
    selectedLimit > 0 && selectedOutstanding + (Number(amount) || 0) > selectedLimit;

  async function save() {
    setError(null);
    setSavedAdvance(null);
    setResult(null);
    const emp = employees.find((e) => e.id === employeeId);
    const value = Number(amount);
    if (!emp) {
      setError({ kind: "chooseEmployee" });
      return;
    }
    if (!Number.isFinite(value) || value <= 0) {
      setError({ kind: "badAmount" });
      return;
    }
    setSaving(true);
    try {
      // The service re-checks the limit against Firestore before saving
      await addAdvance(
        {
          employeeId: emp.id,
          employeeName: emp.name,
          amount: value,
          date,
          note: note.trim(),
        },
        limitFor(emp.id),
      );
      // Only reached when the save really succeeded
      setSavedAdvance({ name: emp.name, value });
      setResult({ type: "success", name: emp.name, value });
      setAmount("");
      setNote("");
      await loadAdvances();
    } catch (err) {
      console.error("advance save error:", err);
      setError(
        err instanceof AdvanceLimitError
          ? { kind: "overLimit", limit: err.limit, used: err.used }
          : toErr(err),
      );
      setResult({ type: "error" });
    } finally {
      setSaving(false);
    }
  }

  const inputClass =
    "h-11 w-full rounded-lg border border-[#E3D5BE] bg-white px-3 text-sm outline-none focus:border-[#C2A181]";
  const errMsg = errText(error, t);

  return (
    <>
      <section className="mt-4 rounded-xl border border-[#E8DCC8] bg-[#FFFBF5] p-4 shadow-sm">
        <h2 className="font-semibold text-[#510A06]">{t.newAdvance}</h2>

        <div className="mt-3 space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#8A7A63]">{t.employee}</label>
            <select
              value={employeeId}
              onChange={(e) => {
                setEmployeeId(e.target.value);
                setSavedAdvance(null);
              }}
              className={inputClass}
            >
              <option value="">{t.selectEmployee}</option>
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                  {e.role ? ` — ${e.role}` : ""}
                </option>
              ))}
            </select>
            {employeeId && (
              <div className="mt-1 space-y-0.5 text-xs text-[#8A7A63]">
                <p>
                  {t.alreadyOutstanding} <b>{inr(selectedOutstanding)}</b>
                </p>
                {selectedLimit > 0 && (
                  <p className={overLimitNow ? "text-red-600" : ""}>
                    {t.limitLabel} <b>{inr(selectedLimit)}</b> · {t.canStillGive}{" "}
                    <b>{inr(Math.max(0, selectedLimit - selectedOutstanding))}</b>
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#8A7A63]">
                {t.amountLabel}
              </label>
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
              <label className="mb-1 block text-xs font-medium text-[#8A7A63]">{t.dateLabel}</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#8A7A63]">{t.noteLabel}</label>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t.notePlaceholder}
              className={inputClass}
            />
          </div>

          {errMsg && <div className="rounded-lg bg-red-50 p-3 text-sm text-red-600">{errMsg}</div>}
          {savedAdvance && (
            <div className="flex items-center gap-2 rounded-lg bg-green-50 p-3 text-sm font-medium text-green-700">
              <CheckCircle2 className="size-4 shrink-0" />
              {t.advanceSavedMsg(savedAdvance.name, inr(savedAdvance.value))}
            </div>
          )}

          <button
            onClick={save}
            disabled={saving || overLimitNow}
            className="h-11 w-full rounded-lg bg-[#510A06] text-sm font-semibold text-white transition hover:bg-[#6B1109] disabled:opacity-50"
          >
            {saving ? t.saving : t.saveAdvance}
          </button>
        </div>
      </section>

      <section className="mt-4 rounded-xl border border-[#E8DCC8] bg-[#FFFBF5] p-4 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-semibold text-[#510A06]">{t.outstandingTitle}</h2>
          <span className="shrink-0 text-sm font-bold text-[#510A06]">{inr(totalOutstanding)}</span>
        </div>
        <p className="mt-1 text-xs text-[#8A7A63]">{t.deductNote}</p>

        {loading ? (
          <p className="mt-3 text-sm text-[#8A7A63]">{t.loading}</p>
        ) : outstanding.size === 0 ? (
          <p className="mt-3 text-sm text-[#8A7A63]">{t.noOutstanding}</p>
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
        <h2 className="font-semibold text-[#510A06]">{t.recentTitle}</h2>
        {advances.length === 0 ? (
          <p className="mt-3 text-sm text-[#8A7A63]">{t.nothingYet}</p>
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

      <ResultModal
        open={result !== null}
        variant={result?.type === "error" ? "error" : "success"}
        title={result?.type === "error" ? t.errorTitle : t.advanceSuccessTitle}
        message={
          result?.type === "error"
            ? t.errorBody
            : result?.type === "success"
              ? t.advanceSavedMsg(result.name, inr(result.value))
              : ""
        }
        {...(result?.type === "error" ? { detail: errMsg } : {})}
        okLabel={t.ok}
        onClose={closeResult}
      />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Tab 3: expense tracker (manager adds; owner sees all)                 */
/* ------------------------------------------------------------------ */

// The manager can only ADD expenses here. The owner sees them (with charts) on the owner page.
function ExpensesTab({ t, lang }: { t: Dict; lang: Lang }) {
  const [category, setCategory] = useState<ExpenseCategory | "">("");
  const [amount, setAmount] = useState("");
  const [account, setAccount] = useState<ExpenseAccount>("cash");
  const [note, setNote] = useState("");
  const [paidTo, setPaidTo] = useState("");
  const [now, setNow] = useState(() => new Date());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<ErrState>(null);
  const [result, setResult] = useState<
    { type: "success"; category: string; value: number } | { type: "error" } | null
  >(null);
  const closeResult = useCallback(() => setResult(null), []);

  const locale = lang === "ta" ? "ta-IN" : "en-IN";
  const catLabel = (k: string) => {
    const c = CATEGORIES.find((x) => x.key === k);
    return c ? c[lang] : k;
  };

  // Date and time shown on the form are automatic (ticks every 30 seconds)
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(id);
  }, []);

  async function save() {
    setError(null);
    setResult(null);
    const value = Number(amount);
    if (!category) {
      setError({ kind: "chooseCategory" });
      return;
    }
    if (!Number.isFinite(value) || value <= 0) {
      setError({ kind: "badAmount" });
      return;
    }
    setSaving(true);
    try {
      await addExpense({ category, amount: value, account, note, paidTo: paidTo.trim() });
      // Only reached when the save really succeeded
      setResult({ type: "success", category: catLabel(category), value });
      setAmount("");
      setNote("");
      setPaidTo("");
    } catch (err) {
      console.error("expense save error:", err);
      setError(toErr(err));
      setResult({ type: "error" });
    } finally {
      setSaving(false);
    }
  }

  const inputClass =
    "h-11 w-full rounded-lg border border-[#E3D5BE] bg-white px-3 text-sm outline-none focus:border-[#C2A181]";
  const errMsg = errText(error, t);
  const dateText = now.toLocaleDateString(locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const timeText = now.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" });

  return (
    <>
      <section className="mt-4 rounded-xl border border-[#E8DCC8] bg-[#FFFBF5] p-4 shadow-sm">
        <h2 className="font-semibold text-[#510A06]">{t.newExpense}</h2>

        <div className="mt-3 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#8A7A63]">{t.dateLabel}</label>
              <div className="flex h-11 items-center rounded-lg border border-[#E3D5BE] bg-[#F5EBDA] px-3 text-sm text-[#645B47]">
                {dateText}
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#8A7A63]">{t.timeLabel}</label>
              <div className="flex h-11 items-center rounded-lg border border-[#E3D5BE] bg-[#F5EBDA] px-3 text-sm text-[#645B47]">
                {timeText}
              </div>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#8A7A63]">
              {t.categoryLabel}
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as ExpenseCategory | "")}
              className={inputClass}
            >
              <option value="">{t.selectCategory}</option>
              {CATEGORIES.map((c) => (
                <option key={c.key} value={c.key}>
                  {c[lang]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#8A7A63]">{t.amountLabel}</label>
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
            <label className="mb-1 block text-xs font-medium text-[#8A7A63]">
              {t.accountLabel}
            </label>
            <Segmented
              value={account}
              onChange={setAccount}
              options={[
                { value: "cash", label: t.cash },
                { value: "gpay_card", label: t.gpayCard },
              ]}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#8A7A63]">{t.noteLabel}</label>
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={t.expenseNotePlaceholder}
                className={inputClass}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#8A7A63]">
                {t.paidToLabel}
              </label>
              <input
                value={paidTo}
                onChange={(e) => setPaidTo(e.target.value)}
                placeholder={t.paidToPlaceholder}
                className={inputClass}
              />
            </div>
          </div>

          {errMsg && <div className="rounded-lg bg-red-50 p-3 text-sm text-red-600">{errMsg}</div>}

          <button
            onClick={save}
            disabled={saving}
            className="h-11 w-full rounded-lg bg-[#510A06] text-sm font-semibold text-white transition hover:bg-[#6B1109] disabled:opacity-50"
          >
            {saving ? t.saving : t.addExpense}
          </button>
        </div>
      </section>

      <ResultModal
        open={result !== null}
        variant={result?.type === "error" ? "error" : "success"}
        title={result?.type === "error" ? t.errorTitle : t.expenseSuccessTitle}
        message={
          result?.type === "error"
            ? t.errorBody
            : result?.type === "success"
              ? t.expenseSavedMsg(result.category, inr(result.value))
              : ""
        }
        {...(result?.type === "error" ? { detail: errMsg } : {})}
        okLabel={t.ok}
        onClose={closeResult}
      />
    </>
  );
}
