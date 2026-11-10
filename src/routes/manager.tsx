import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { onAuthStateChanged } from "firebase/auth";
import {
  collection,
  doc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  where,
} from "firebase/firestore";
import { CheckCircle2, LogOut, Search, XCircle } from "lucide-react";
import { currentUser, signOut } from "@/lib/db";
import { logoutUser } from "@/services/authService";
import { hasLeft, useEmployees } from "@/services/employeeService";
import { addAdvance, AdvanceLimitError } from "@/services/advanceService";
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
  logout: "Logout",
  language: "Language",

  loadingEmployees: "Loading employees...",
  noEmployeesTitle: "No employees yet",
  noEmployeesHint: 'Add employees to the "employees" collection in Firebase.',

  signedOut: "You are signed out. Please log in again.",
  permissionDenied: "Firestore blocked this request. Check your Firestore rules.",
  somethingWrong: "Something went wrong.",
  chooseEmployee: "Choose an employee.",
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
  thisWeek: (label: string) => `This week: ${label}`,
  paid: "Paid",
  pending: "Pending",
  pay: "Pay",
  undo: "Undo",
  searchPlaceholder: "Search by name or role",
  perDay: "day",
  perWeek: "week",
  setSalaryType: "Set salaryType",
  noAmount: "No amount set",
  fieldsFound: "Fields found:",
  noWageEmployees: (mode: WageMode) =>
    `No ${mode}-wage employees. Set salaryType to "${mode}" on an employee in Firebase.`,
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
};

type Dict = typeof en;

const ta: Dict = {
  manager: "மேலாளர்",
  wages: "ஊதியம்",
  advances: "முன்பணம்",
  logout: "வெளியேறு",
  language: "மொழி",

  loadingEmployees: "ஊழியர்கள் ஏற்றப்படுகிறார்கள்...",
  noEmployeesTitle: "இன்னும் ஊழியர்கள் இல்லை",
  noEmployeesHint: 'Firebase-இல் உள்ள "employees" தொகுப்பில் ஊழியர்களைச் சேர்க்கவும்.',

  signedOut: "நீங்கள் வெளியேறிவிட்டீர்கள். மீண்டும் உள்நுழையவும்.",
  permissionDenied:
    "Firestore இந்தக் கோரிக்கையைத் தடுத்துள்ளது. உங்கள் Firestore விதிகளைச் சரிபார்க்கவும்.",
  somethingWrong: "ஏதோ தவறு ஏற்பட்டுள்ளது.",
  chooseEmployee: "ஊழியரைத் தேர்ந்தெடுக்கவும்.",
  badAmount: "0-ஐ விட அதிகமான தொகையை உள்ளிடவும்.",
  overLimit: (limit: string, used: string, left: string) =>
    `முன்பணம் வரம்பு ${limit}. ஏற்கனவே ${used} நிலுவையில் உள்ளது, எனவே இன்னும் அதிகபட்சம் ${left} மட்டுமே வழங்கலாம்.`,

  ok: "சரி",
  errorTitle: "சேமிக்க முடியவில்லை",
  errorBody: "உங்கள் மாற்றங்கள் சேமிக்கப்படவில்லை. மீண்டும் முயற்சிக்கவும்.",

  dailyWages: "தினசரி ஊதியம்",
  weeklyWages: "வாராந்திர ஊதியம்",
  today: "இன்று",
  thisWeek: (label: string) => `இந்த வாரம்: ${label}`,
  paid: "வழங்கப்பட்டது",
  pending: "நிலுவை",
  pay: "வழங்கு",
  undo: "ரத்து செய்",
  searchPlaceholder: "பெயர் அல்லது பணியின் மூலம் தேடுக",
  perDay: "நாள்",
  perWeek: "வாரம்",
  setSalaryType: "salaryType அமைக்கவும்",
  noAmount: "தொகை அமைக்கப்படவில்லை",
  fieldsFound: "கண்டறியப்பட்ட புலங்கள்:",
  noWageEmployees: (mode: WageMode) =>
    `${mode === "daily" ? "தினசரி" : "வாராந்திர"} ஊதிய ஊழியர்கள் இல்லை. Firebase-இல் ஒரு ஊழியருக்கு salaryType-ஐ "${mode}" என அமைக்கவும்.`,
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
};

const TEXT: Record<Lang, Dict> = { ta, en };

/* ------------------------------------------------------------------ */
/* Errors                                                               */
/* ------------------------------------------------------------------ */

type ErrState = {
  kind: "signedOut" | "permission" | "chooseEmployee" | "badAmount" | "overLimit" | "other";
  text?: string;
  limit?: number;
  used?: number;
} | null;

function toErr(err: unknown): NonNullable<ErrState> {
  const code =
    typeof err === "object" && err !== null && "code" in err
      ? String((err as { code: unknown }).code)
      : "";
  if (code.includes("permission-denied")) return { kind: "permission" };
  return {
    kind: "other",
    ...(err instanceof Error ? { text: err.message } : {}),
  };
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
    case "badAmount":
      return t.badAmount;
    case "overLimit": {
      const limit = e.limit ?? 0;
      const used = e.used ?? 0;
      return t.overLimit(inr(limit), inr(used), inr(Math.max(0, limit - used)));
    }
    default:
      return e.text || t.somethingWrong;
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
function weekLabel(lang: Lang) {
  const start = mondayOfThisWeek();
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  const locale = lang === "ta" ? "ta-IN" : "en-IN";
  const f = (d: Date) => d.toLocaleDateString(locale, { day: "numeric", month: "short" });
  return `${f(start)} – ${f(end)}`;
}

const inr = (n: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(n);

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
  const [tab, setTab] = useState<"wages" | "advances">("wages");
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ErrState>(null);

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

  // Wait for Firebase to restore the signed-in user before reading Firestore
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user: unknown) => {
      if (!user) {
        setLoading(false);
        setError({ kind: "signedOut" });
        return;
      }
      try {
        const snap = await getDocs(collection(db, "employees"));
        const list: Employee[] = snap.docs
          .map((d) => ({ id: d.id, data: d.data() as Record<string, unknown> }))
          .filter((e) => e.data["active"] !== false)
          // Hide employees who have already left (their data stays in Firebase)
          .filter((e) => !hasLeft({ leavingDate: (e.data["leavingDate"] as string | null) ?? null }))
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
        setError(toErr(err));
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

  const headingFont = isTa ? "'Arima', 'Noto Serif Tamil', serif" : "'El Messiri', serif";
  const bodyStyle = {
    fontFamily: "'Manrope', 'Noto Serif Tamil', sans-serif",
    lineHeight: isTa ? 1.65 : undefined,
  } as const;
  const errMsg = errText(error, t);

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
              {tab === "wages" ? t.wages : t.advances}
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
            ]}
          />
        </div>

        {errMsg && (
          <div className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-600">{errMsg}</div>
        )}

        {loading && (
          <div className="mt-4 rounded-xl border border-dashed border-[#E3D5BE] p-8 text-center text-sm text-[#8A7A63]">
            {t.loadingEmployees}
          </div>
        )}

        {!loading && !error && employees.length === 0 && (
          <div className="mt-4 rounded-xl border border-dashed border-[#D9C9AC] bg-[#FFFBF5] p-8 text-center">
            <p className="font-semibold">{t.noEmployeesTitle}</p>
            <p className="mt-1 text-sm text-[#8A7A63]">{t.noEmployeesHint}</p>
          </div>
        )}

        {!loading && !error && employees.length > 0 &&
          (tab === "wages" ? (
            <WagesTab employees={employees} t={t} lang={lang} />
          ) : (
            <AdvancesTab employees={employees} t={t} />
          ))}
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
  const weekStart = useMemo(() => toISO(mondayOfThisWeek()), []);
  const period = mode === "daily" ? today : weekStart;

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
    setPaidAt({});
    setToast(null);
    setError(null);
    (async () => {
      try {
        const snap = await getDocs(
          query(collection(db, "wages"), where("period", "==", period)),
        );
        const existing: Record<string, boolean> = {};
        const times: Record<string, number> = {};
        snap.docs.forEach((d) => {
          const v = d.data();
          if (v["type"] !== mode) return;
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

  // Pay (value = true) or Undo (value = false). Saves right away, so there is no Submit button.
  // Same document and fields as before: one document per employee per day/week.
  async function setPayment(emp: Employee, value: boolean) {
    if (busy[emp.id]) return;
    const key = `${mode}_${period}`;
    const amt = wageAmount(emp, mode);
    setBusy((b) => ({ ...b, [emp.id]: true }));
    setError(null);
    try {
      await setDoc(doc(db, "wages", `${mode}_${period}_${emp.id}`), {
        employeeId: emp.id,
        employeeName: emp.name,
        type: mode,
        period,
        paid: value,
        amount: amt, // amount at the time it was marked
        markedBy: auth.currentUser?.uid ?? null,
        updatedAt: serverTimestamp(),
      });
      // Only reached when the save really succeeded
      if (viewKeyRef.current === key) {
        setPaid((p) => ({ ...p, [emp.id]: value }));
        setPaidAt((p) => ({ ...p, [emp.id]: Date.now() }));
        setToast(value ? t.paidToast(emp.name, amt !== null ? inr(amt) : null) : t.undoToast(emp.name));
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
        <p className="mt-2 text-sm text-[#8A7A63]">
          {mode === "daily" ? t.today : t.thisWeek(weekLabel(lang))} · {t.paidOf(paidCount, list.length)}
        </p>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2">
        {[
          { key: "paid", label: t.paid, value: paidCount },
          { key: "pending", label: t.pending, value: pendingCount },
        ].map((s) => (
          <div key={s.key} className="rounded-xl border border-[#E8DCC8] bg-[#FFFBF5] px-3 py-2">
            <p className="text-xs text-[#8A7A63]">{s.label}</p>
            <p className="text-xl font-bold text-[#510A06]">{s.value}</p>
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
          const amt = wageAmount(emp, mode);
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
                        amt !== null
                          ? "bg-[#510A06]/10 text-[#510A06]"
                          : "bg-[#EADFC9] text-[#8A7A63]"
                      }`}
                    >
                      {amt !== null
                        ? `${inr(amt)} / ${mode === "daily" ? t.perDay : t.perWeek}`
                        : wageTypeOf(emp) === null
                          ? t.setSalaryType
                          : t.noAmount}
                    </span>
                  </div>
                  <p className="truncate text-xs text-[#8A7A63]">{emp.role || "—"}</p>
                  {isPaid && paidAt[emp.id] ? (
                    <p className="mt-0.5 flex items-center gap-1 text-xs font-medium text-green-700">
                      <CheckCircle2 className="size-3" />
                      {t.paidAtLabel(timeLabel(paidAt[emp.id]!))}
                    </p>
                  ) : null}
                  {amt === null && (
                    <p className="mt-1 break-words text-[10px] text-[#B0A18A]">
                      {t.fieldsFound} {flatten(emp.raw).map(([k]) => k).join(", ")}
                    </p>
                  )}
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

  // Advance limit comes from the same place as the owner page: settings.advanceLimit.
  // 0 / missing = no limit.
  const { items: empItems, loading: limitsLoading, error: limitsError } = useEmployees();
  const limitFor = (id: string): number =>
    empItems.find((r) => r.employee.id === id)?.settings?.advanceLimit ?? 0;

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

  const selectedOutstanding = employeeId ? outstanding.get(employeeId)?.total ?? 0 : 0;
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
              <label className="mb-1 block text-xs font-medium text-[#8A7A63]">
                {t.dateLabel}
              </label>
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
          {limitsError && (
            <div className="rounded-lg bg-red-50 p-3 text-sm text-red-600">{String(limitsError)}</div>
          )}
          {savedAdvance && (
            <div className="flex items-center gap-2 rounded-lg bg-green-50 p-3 text-sm font-medium text-green-700">
              <CheckCircle2 className="size-4 shrink-0" />
              {t.advanceSavedMsg(savedAdvance.name, inr(savedAdvance.value))}
            </div>
          )}

          <button
            onClick={save}
            disabled={saving || limitsLoading || !!limitsError || overLimitNow}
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