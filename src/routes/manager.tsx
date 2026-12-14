import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import {
  collection,
  doc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  where,
} from "firebase/firestore";
import {
  CheckCircle2,
  HandCoins,
  IndianRupee,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Phone,
  Search,
  UserCheck,
  Users,
  Wallet,
  XCircle,
} from "lucide-react";
import logo from "@/assets/Group-3.png";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { computeWeeklyWage, countWeekLeaves, saturdayWeekRange } from "@/lib/calc";
import { currentUser, signOut } from "@/lib/db";
import { matchesName } from "@/lib/tamilSearch";
import { fieldsFor, type SalarySettings } from "@/lib/types";
import { cn } from "@/lib/utils";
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
type ManagerTab = "wages" | "advances" | "expenses" | "staff";

type Employee = {
  id: string;
  name: string;
  role: string;
  phone: string;
  address: string;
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
  staffDetails: "Staff Details",
  staffSearchPlaceholder: "Search by staff name, phone or address",
  staffCount: (n: number) => `${n} staff member${n === 1 ? "" : "s"}`,
  staffNameCol: "Staff Name",
  staffPhoneCol: "Staff Phone Number",
  staffAddressCol: "Address",
  noStaffMatch: (q: string) => `No staff matches "${q}".`,
  ownerPortal: "Owner Portal",
  hrPortal: "HR Portal",
  menu: "Menu",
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
  thisWeek: (label: string, payday: string) => `Week: ${label} · Payday: ${payday}`,
  paid: "Paid",
  pending: "Pending",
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
  noLeavesWeek: "No leaves this week",
  leaveBreakdown: (base: string, ded: string, net: string, full: number, half: number) => {
    const parts: string[] = [];
    if (full > 0) parts.push(`${full} full leave${full === 1 ? "" : "s"}`);
    if (half > 0) parts.push(`${half} half day${half === 1 ? "" : "s"}`);
    return `Weekly ${base} − ${ded} (${parts.join(", ")}) = ${net}`;
  },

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
  staffDetails: "ஊழியர் விவரங்கள்",
  staffSearchPlaceholder: "பெயர், தொலைபேசி அல்லது முகவரி மூலம் தேடுக",
  staffCount: (n: number) => `${n} பணியாளர்கள்`,
  staffNameCol: "பணியாளர் பெயர்",
  staffPhoneCol: "தொலைபேசி எண்",
  staffAddressCol: "முகவரி",
  noStaffMatch: (q: string) => `"${q}" என்பதற்குப் பொருந்தும் பணியாளர் இல்லை.`,
  ownerPortal: "உரிமையாளர் பக்கம்",
  hrPortal: "HR பக்கம்",
  menu: "பட்டியல்",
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
  thisWeek: (label: string, payday: string) => `வாரம்: ${label} · சம்பள நாள்: ${payday}`,
  paid: "வழங்கப்பட்டது",
  pending: "நிலுவை",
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
  noLeavesWeek: "இந்த வாரம் விடுப்பு இல்லை",
  leaveBreakdown: (base: string, ded: string, net: string, full: number, half: number) => {
    const parts: string[] = [];
    if (full > 0) parts.push(`${full} முழு நாள்`);
    if (half > 0) parts.push(`${half} அரை நாள்`);
    return `வார ஊதியம் ${base} − ${ded} (${parts.join(", ")}) = ${net}`;
  },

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

function formatWeekRange(startIso: string, endIso: string, lang: Lang) {
  const locale = lang === "ta" ? "ta-IN" : "en-IN";
  const f = (iso: string) =>
    new Date(`${iso}T00:00:00`).toLocaleDateString(locale, { day: "numeric", month: "short" });
  return `${f(startIso)} – ${f(endIso)}`;
}
function formatPayday(iso: string, lang: Lang) {
  const locale = lang === "ta" ? "ta-IN" : "en-IN";
  return new Date(`${iso}T00:00:00`).toLocaleDateString(locale, {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

const inr = (n: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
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

function ManagerBrand({ small }: { small?: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <img
        src={logo}
        alt=""
        className={cn("w-auto shrink-0 object-contain", small ? "h-8" : "h-10")}
      />
      <div className="min-w-0 leading-tight">
        <div className={cn("truncate font-bold", small ? "text-sm" : "text-base")}>
          Maayon Groups
        </div>
        <div className="truncate text-[11px] opacity-70">Krishna Traders</div>
      </div>
    </div>
  );
}

function ManagerPage() {
  const navigate = useNavigate();
  const [tab, setTab] = useState<ManagerTab>("wages");
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  // One shared, live employee list (current staff only; people who left are not included).
  const { items, loading, error: loadError } = useEmployees();

  const employees = useMemo<Employee[]>(
    () =>
      items
        .map(({ employee: e, settings: s, role }) => ({
          id: e.id,
          name: e.name || "Unnamed",
          role,
          phone: e.phone || "",
          address: e.address || "",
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

  const navItems: { id: ManagerTab; label: string; icon: typeof Wallet }[] = [
    { id: "wages", label: t.wages, icon: Wallet },
    { id: "advances", label: t.advances, icon: HandCoins },
    { id: "expenses", label: t.expenses, icon: IndianRupee },
    { id: "staff", label: t.staffDetails, icon: Users },
  ];

  // The Expenses tab does not need the employee list, so employee loading/errors only matter on the other tabs.
  const needsEmployees = tab !== "expenses";
  const errMsg = needsEmployees && loadError ? errText(loadErr(loadError), t) : "";
  const heading = navItems.find((n) => n.id === tab)?.label ?? t.wages;
  const isOwner = !!currentUser()?.roles.includes("owner");

  const renderNavList = (isCollapsed = false, onSelect?: () => void) => (
    <nav className="flex flex-col gap-1" aria-label={t.manager}>
      {navItems.map((item) => {
        const Icon = item.icon;
        const active = tab === item.id;
        return (
          <button
            key={item.id}
            type="button"
            title={item.label}
            aria-current={active ? "page" : undefined}
            onClick={() => {
              setTab(item.id);
              onSelect?.();
            }}
            className={cn(
              "flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors cursor-pointer",
              active
                ? "bg-sidebar-primary text-sidebar-primary-foreground"
                : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
            )}
          >
            <Icon className="size-5 shrink-0" />
            {!isCollapsed && <span className="truncate">{item.label}</span>}
          </button>
        );
      })}

      {isOwner && (
        <div className="mt-3 border-t border-sidebar-border pt-3 space-y-1">
          <Link
            to="/dashboard"
            title={t.ownerPortal}
            onClick={onSelect}
            className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
          >
            <LayoutDashboard className="size-5 shrink-0" />
            {!isCollapsed && <span className="truncate">{t.ownerPortal}</span>}
          </Link>
          <Link
            to="/hr"
            title={t.hrPortal}
            onClick={onSelect}
            className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
          >
            <UserCheck className="size-5 shrink-0" />
            {!isCollapsed && <span className="truncate">{t.hrPortal}</span>}
          </Link>
        </div>
      )}
    </nav>
  );

  return (
    <div lang={lang} style={bodyStyle} className="min-h-screen bg-[#FBF3E6] text-[#2B1A12] md:flex">
      {/* Desktop collapsible sidebar (matching Owner AppShell) */}
      <aside
        className={cn(
          "hidden md:flex sticky top-0 h-screen flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground p-3 transition-all shrink-0",
          collapsed ? "w-[72px]" : "w-64",
        )}
      >
        <div className="flex items-center justify-between px-2 py-3">
          {collapsed ? (
            <img src={logo} alt="MAAYON" className="h-8 w-8 object-contain object-left" />
          ) : (
            <ManagerBrand />
          )}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label="Toggle sidebar"
            className="rounded-md p-1.5 hover:bg-sidebar-accent cursor-pointer"
          >
            {collapsed ? (
              <PanelLeftOpen className="size-5" />
            ) : (
              <PanelLeftClose className="size-5" />
            )}
          </button>
        </div>

        <div className="mt-2 flex-1 overflow-y-auto">{renderNavList(collapsed)}</div>

        <button
          type="button"
          onClick={handleLogout}
          title={t.logout}
          className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium hover:bg-sidebar-accent cursor-pointer"
        >
          <LogOut className="size-5 shrink-0" />
          {!collapsed && <span>{t.logout}</span>}
        </button>
      </aside>

      {/* Mobile top bar */}
      <header className="md:hidden sticky top-0 z-30 flex h-16 items-center justify-between border-b border-border bg-card px-4 text-primary">
        <ManagerBrand small />
        <div className="flex items-center gap-2">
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
                className={`px-2.5 py-1.5 ${
                  lang === l ? "bg-[#510A06] text-white" : "text-[#645B47] hover:bg-[#F5EBDA]"
                }`}
              >
                {l === "ta" ? "தமிழ்" : "EN"}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label={t.menu}
            className="rounded-md p-2 text-primary hover:bg-muted"
          >
            <Menu className="size-5" />
          </button>
        </div>
      </header>

      {/* Main content area */}
      <main className="flex-1 min-w-0 px-4 pt-5 pb-28 md:p-8 md:pb-12 max-w-5xl md:mx-auto w-full">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3 border-b border-[#E3D5BE] pb-4">
          <div>
            <p
              className={`text-xs font-bold text-[#510A06] ${isTa ? "" : "tracking-[0.25em]"}`}
              style={{ fontFamily: headingFont }}
            >
              {isTa ? "மாயோன்" : "MAAYON"} · {t.manager}
            </p>
            <h1
              className="mt-1 text-2xl md:text-3xl font-bold text-[#510A06]"
              style={{ fontFamily: headingFont }}
            >
              {heading}
            </h1>
            <p className="mt-1 text-sm text-[#8A7A63]">{dateLabel}</p>
          </div>

          <div className="hidden md:flex items-center gap-2">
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
                  className={`px-3 py-2 cursor-pointer ${
                    lang === l ? "bg-[#510A06] text-white" : "text-[#645B47] hover:bg-[#F5EBDA]"
                  }`}
                >
                  {l === "ta" ? "தமிழ்" : "EN"}
                </button>
              ))}
            </div>
          </div>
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

        {tab === "staff" && !loading && !loadError && employees.length > 0 && (
          <StaffDetailsTab employees={employees} t={t} />
        )}
      </main>

      {/* Mobile bottom navigation bar for quick section switching */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 grid grid-cols-4 border-t border-border bg-card pb-[env(safe-area-inset-bottom)]">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={cn(
                "flex flex-col items-center gap-1 py-2.5 text-[11px] font-medium",
                active ? "text-primary" : "text-muted-foreground",
              )}
            >
              <Icon className="size-5" />
              <span className="truncate max-w-full px-1">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Mobile slide-out drawer */}
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent
          side="left"
          className="w-[85%] max-w-xs bg-sidebar text-sidebar-foreground overflow-y-auto"
        >
          <SheetHeader>
            <SheetTitle asChild>
              <div>
                <ManagerBrand />
              </div>
            </SheetTitle>
          </SheetHeader>
          <div className="px-3">{renderNavList(false, () => setMobileOpen(false))}</div>
          <div className="px-3 pb-6 pt-2">
            <button
              type="button"
              onClick={handleLogout}
              className="flex w-full items-center gap-3 rounded-lg px-3 py-3 text-sm font-medium hover:bg-sidebar-accent"
            >
              <LogOut className="size-5" />
              {t.logout}
            </button>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Tab 1: did they get their daily / weekly wages?                       */
/* ------------------------------------------------------------------ */

function WagesTab({ employees, t, lang }: { employees: Employee[]; t: Dict; lang: Lang }) {
  const [mode, setMode] = useState<WageMode>("daily");
  const today = useMemo(() => todayISO(), []);
  // Weekly payouts run Sunday -> Saturday (paid every Saturday).
  const week = useMemo(() => saturdayWeekRange(today), [today]);
  const period = mode === "daily" ? today : week.start;

  const {
    records: weekAttendance,
    loading: attLoading,
    error: attError,
  } = useAttendance(week.start, week.end);

  // Who has been paid for this day / week (true = paid)
  const [paid, setPaid] = useState<Record<string, boolean>>({});
  // Amount actually saved when marked paid
  const [paidAmounts, setPaidAmounts] = useState<Record<string, number | null>>({});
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

  const weeklyCalcMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof computeWeeklyWage>>();
    if (mode !== "weekly") return map;
    for (const emp of list) {
      if (emp.weeklyRate === null) continue;
      const { fullLeave, halfLeave } = countWeekLeaves(
        weekAttendance,
        emp.id,
        week.start,
        week.end,
      );
      map.set(emp.id, computeWeeklyWage(emp.weeklyRate, fullLeave, halfLeave));
    }
    return map;
  }, [list, mode, week.end, week.start, weekAttendance]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter((e) => e.name.toLowerCase().includes(q) || e.role.toLowerCase().includes(q));
  }, [list, search]);

  // Load what was already saved for this day / week (only this wage type)
  useEffect(() => {
    let cancelled = false;
    setPaid({});
    setPaidAmounts({});
    setPaidAt({});
    setToast(null);
    setError(null);
    (async () => {
      try {
        const snap = await getDocs(
          query(collection(db, "wages"), where("period", "==", period), where("type", "==", mode)),
        );
        const existing: Record<string, boolean> = {};
        const amounts: Record<string, number | null> = {};
        const times: Record<string, number> = {};
        snap.docs.forEach((d) => {
          const v = d.data();
          const id = String(v["employeeId"]);
          existing[id] = v["paid"] === true;
          amounts[id] = typeof v["amount"] === "number" ? v["amount"] : null;
          const ms: number = v["updatedAt"]?.toMillis?.() ?? 0;
          if (ms) times[id] = ms;
        });
        if (!cancelled) {
          setPaid(existing);
          setPaidAmounts(amounts);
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
  // One document per employee per day/week.
  async function setPayment(emp: Employee, value: boolean) {
    if (busy[emp.id]) return;
    const key = `${mode}_${period}`;
    const weeklyCalc = mode === "weekly" ? weeklyCalcMap.get(emp.id) : undefined;
    const amt =
      mode === "weekly" ? (weeklyCalc ? weeklyCalc.payable : null) : wageAmount(emp, mode);
    setBusy((b) => ({ ...b, [emp.id]: true }));
    setError(null);
    try {
      await setDoc(doc(db, "wages", `${mode}_${period}_${emp.id}`), {
        employeeId: emp.id,
        employeeName: emp.name,
        type: mode,
        period,
        paid: value,
        amount: amt, // daily rate, or weekly payable after leave deduction
        ...(weeklyCalc
          ? {
              baseAmount: weeklyCalc.weeklyRate,
              leaveDeduction: weeklyCalc.deduction,
              leaveDays: weeklyCalc.leaveDays,
            }
          : {}),
        markedBy: auth.currentUser?.uid ?? null,
        updatedAt: serverTimestamp(),
      });
      // Only reached when the save really succeeded
      if (viewKeyRef.current === key) {
        setPaid((p) => ({ ...p, [emp.id]: value }));
        setPaidAmounts((p) => ({ ...p, [emp.id]: amt }));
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

  const errMsg =
    errText(error, t) || (mode === "weekly" && attError ? errText(loadErr(attError), t) : "");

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
          {mode === "daily"
            ? t.today
            : t.thisWeek(
                formatWeekRange(week.start, week.end, lang),
                formatPayday(week.end, lang),
              )}{" "}
          · {t.paidOf(paidCount, list.length)}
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
          const weeklyCalc = mode === "weekly" ? weeklyCalcMap.get(emp.id) : undefined;
          const computedAmt =
            mode === "weekly" ? (weeklyCalc ? weeklyCalc.payable : null) : wageAmount(emp, mode);
          const isPaid = paid[emp.id] === true;
          const displayAmt =
            isPaid && paidAmounts[emp.id] != null ? paidAmounts[emp.id]! : computedAmt;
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
                        displayAmt !== null
                          ? "bg-[#510A06]/10 text-[#510A06]"
                          : "bg-[#EADFC9] text-[#8A7A63]"
                      }`}
                    >
                      {displayAmt !== null
                        ? `${inr(displayAmt)} / ${mode === "daily" ? t.perDay : t.perWeek}`
                        : t.noAmount}
                    </span>
                  </div>
                  <p className="truncate text-xs text-[#8A7A63]">{emp.role || "—"}</p>
                  {mode === "weekly" && weeklyCalc && !attLoading && (
                    <p
                      className={`mt-0.5 text-xs font-medium ${
                        weeklyCalc.deduction > 0 ? "text-[#9A3412]" : "text-[#8A7A63]"
                      }`}
                    >
                      {weeklyCalc.deduction > 0
                        ? t.leaveBreakdown(
                            inr(weeklyCalc.weeklyRate),
                            inr(weeklyCalc.deduction),
                            inr(weeklyCalc.payable),
                            weeklyCalc.fullLeave,
                            weeklyCalc.halfLeave,
                          )
                        : t.noLeavesWeek}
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
                    disabled={isBusy || (mode === "weekly" && attLoading)}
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

/* ------------------------------------------------------------------ */
/* Tab 4: staff details (name, phone number, and address table)         */
/* ------------------------------------------------------------------ */

function StaffDetailsTab({ employees, t }: { employees: Employee[]; t: Dict }) {
  const [search, setSearch] = useState("");

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return employees;
    return employees.filter(
      (e) =>
        matchesName(e.name, search) ||
        e.phone.toLowerCase().includes(q) ||
        e.address.toLowerCase().includes(q) ||
        e.role.toLowerCase().includes(q),
    );
  }, [employees, search]);

  return (
    <section className="rounded-xl border border-[#E8DCC8] bg-[#FFFBF5] shadow-sm overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E8DCC8] p-4">
        <div className="flex items-center gap-2">
          <Users className="size-5 text-[#510A06]" />
          <h2 className="text-base font-bold text-[#510A06]">{t.staffDetails}</h2>
          <span className="text-xs font-medium text-[#8A7A63]">
            · {t.staffCount(visible.length)}
          </span>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#8A7A63]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.staffSearchPlaceholder}
            aria-label={t.staffSearchPlaceholder}
            className="h-10 w-full rounded-lg border border-[#E3D5BE] bg-white pl-9 pr-3 text-sm outline-none focus:border-[#C2A181]"
          />
        </div>
      </div>

      {visible.length === 0 ? (
        <div className="p-8 text-center text-sm text-[#8A7A63]">{t.noStaffMatch(search)}</div>
      ) : (
        <Table>
          <TableHeader>
            <TableRow className="border-b-0 bg-primary hover:bg-primary">
              <TableHead className="w-12 text-center text-xs font-semibold text-primary-foreground">
                #
              </TableHead>
              <TableHead className="min-w-[180px] text-xs font-semibold text-primary-foreground">
                {t.staffNameCol}
              </TableHead>
              <TableHead className="min-w-[150px] text-xs font-semibold text-primary-foreground">
                {t.staffPhoneCol}
              </TableHead>
              <TableHead className="min-w-[240px] text-xs font-semibold text-primary-foreground">
                {t.staffAddressCol}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.map((emp, idx) => (
              <TableRow key={emp.id}>
                <TableCell className="text-center text-xs font-medium text-[#8A7A63] tabular-nums">
                  {idx + 1}
                </TableCell>
                <TableCell>
                  <div className="font-semibold text-[#2B1A12]">{emp.name}</div>
                  {emp.role && <div className="text-xs text-[#8A7A63]">{emp.role}</div>}
                </TableCell>
                <TableCell className="text-sm tabular-nums whitespace-nowrap">
                  {emp.phone ? (
                    <a
                      href={`tel:${emp.phone}`}
                      className="inline-flex items-center gap-1.5 font-medium text-[#510A06] hover:underline"
                    >
                      <Phone className="size-3.5 text-[#8A7A63]" />
                      {emp.phone}
                    </a>
                  ) : (
                    <span className="text-[#8A7A63]">—</span>
                  )}
                </TableCell>
                <TableCell className="text-sm text-[#2B1A12]">
                  {emp.address || <span className="text-[#8A7A63]">—</span>}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </section>
  );
}
