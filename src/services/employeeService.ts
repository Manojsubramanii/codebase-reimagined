import { useEffect, useMemo, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import {
  collection,
  doc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { auth, db } from "../lib/firebase";
import { getDB } from "@/lib/db";
import { fieldsFor, type Employee, type SalarySettings } from "@/lib/types";

export type EmployeeRecord = {
  employee: Employee;
  settings: SalarySettings | undefined;
  role: string; // job title, e.g. "Cashier"
};

const digits = (s: string) => s.replace(/\D/g, "");

// Today as YYYY-MM-DD in the device's local time
function localToday() {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

// Dates may be saved as "YYYY-MM-DD" text, "DD-MM-YYYY" text, or as a Firestore Timestamp / Date.
// Always turn them into "YYYY-MM-DD" ("" when missing or not a valid date).
function toISODate(v: unknown): string {
  if (!v) return "";
  if (typeof v === "string") {
    const trimmed = v.trim();
    const iso = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(trimmed);
    if (iso) {
      return `${iso[1]}-${iso[2]!.padStart(2, "0")}-${iso[3]!.padStart(2, "0")}`;
    }
    const dmy = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(trimmed);
    if (dmy) {
      return `${dmy[3]}-${dmy[2]!.padStart(2, "0")}-${dmy[1]!.padStart(2, "0")}`;
    }
    return trimmed.slice(0, 10);
  }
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

function toOptNum(v: unknown): number | null {
  if (v === null || v === undefined || v === "" || typeof v === "boolean") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * True when the employee has already left: the leaving date is before `on` (default today).
 * On the leaving date itself they still count as working.
 */
export function hasLeft(e: { leavingDate?: string | null | undefined }, on = localToday()) {
  return !!e.leavingDate && e.leavingDate < on;
}

/**
 * For payroll: true when the employee was still employed at any point in this month (YYYY-MM).
 * Someone who left on the 12th is still paid for that month.
 */
export function workedInMonth(
  e: { joiningDate?: string | undefined; leavingDate?: string | null | undefined },
  month: string,
) {
  const firstDay = `${month}-01`;
  const lastDay = `${month}-31`; // string compare, so 31 works for every month
  if (e.joiningDate && e.joiningDate > lastDay) return false;
  if (e.leavingDate && e.leavingDate < firstDay) return false;
  return true;
}

// Used by the manager's Wages tab: which list the employee belongs in
function wageTypeOf(s: SalarySettings | undefined): string {
  if (!s) return "";
  const f = fieldsFor(s.salaryType);
  if (f.weekly && !f.daily) return "weekly";
  if (f.daily && !f.weekly) return "daily";
  if (f.monthly && !f.daily && !f.weekly) return "monthly";
  return "";
}

function toDoc(e: Employee, s: SalarySettings | undefined, role: string) {
  return {
    name: e.name,
    role,
    address: e.address,
    phone: e.phone,
    phoneDigits: digits(e.phone),
    dob: e.dob,
    joiningDate: e.joiningDate,
    leavingDate: e.leavingDate,
    photo: e.photo,
    wageType: wageTypeOf(s),
    salary: s
      ? {
          salaryType: s.salaryType,
          monthlyBase: s.monthlyBase,
          pfApplicable: s.pfApplicable,
          pfAmount: s.pfAmount,
          dailyRate: s.dailyRate,
          weeklyRate: s.weeklyRate,
          advanceLimit: s.advanceLimit,
          updatedAt: s.updatedAt,
        }
      : null,
    createdAt: e.createdAt,
    updatedAt: e.updatedAt,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function fromDoc(id: string, d: Record<string, any>): EmployeeRecord {
  const employee: Employee = {
    id,
    name: String(d["name"] ?? ""),
    address: String(d["address"] ?? ""),
    phone: String(d["phone"] ?? ""),
    dob: String(d["dob"] ?? ""),
    joiningDate: toISODate(d["joiningDate"]),
    leavingDate: toISODate(d["leavingDate"]) || null,
    photo: d["photo"] ? String(d["photo"]) : null,
    createdAt: String(d["createdAt"] ?? ""),
    updatedAt: String(d["updatedAt"] ?? ""),
  };
  const s = d["salary"];
  const rawMonthly = s ? (toOptNum(s.monthlyBase) ?? toOptNum(s.monthlySalary)) : toOptNum(d["monthlyBase"]);
  const rawWeekly = s ? toOptNum(s.weeklyRate) : toOptNum(d["weeklyRate"]);
  const rawDaily = s ? toOptNum(s.dailyRate) : toOptNum(d["dailyRate"]);
  const settings: SalarySettings | undefined =
    s || rawMonthly !== null || rawWeekly !== null || rawDaily !== null
      ? {
          employeeId: id,
          salaryType: s?.salaryType ?? (rawMonthly !== null ? "A" : rawWeekly !== null ? "E" : "D"),
          monthlyBase: rawMonthly,
          pfApplicable: s?.pfApplicable === true,
          pfAmount: s ? toOptNum(s.pfAmount) : null,
          dailyRate: rawDaily,
          weeklyRate: rawWeekly,
          advanceLimit: Number(s?.advanceLimit ?? 0) || 0,
          updatedAt: String(s?.updatedAt ?? ""),
        }
      : undefined;
  return { employee, settings, role: String(d["role"] ?? "") };
}

export function errorMessage(err: unknown) {
  const code =
    typeof err === "object" && err !== null && "code" in err ? String(err.code) : "";
  if (code.includes("permission-denied")) {
    return "You do not have permission to do this. Please contact the owner.";
  }
  // Show our own messages (like the duplicate phone one); keep technical errors out of the screen.
  if (err instanceof Error && !code) return err.message;
  return "Something went wrong. Please try again.";
}

/**
 * Live list of employees. Updates by itself when anything changes.
 *
 * By default employees who have already left are NOT included in `items`, so every page
 * that lists people shows only current staff. Use `all` (everyone, including former
 * employees) for payroll, payslips and history, or pass { includeLeft: true }.
 */
export function useEmployees(options: { includeLeft?: boolean } = {}) {
  const includeLeft = options.includeLeft === true;
  const [all, setAll] = useState<EmployeeRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let unsubSnap: (() => void) | undefined;

    // Wait for Firebase to restore the signed-in user before reading
    const unsubAuth = onAuthStateChanged(auth, (user: unknown) => {
      unsubSnap?.();
      unsubSnap = undefined;

      if (!user) {
        setAll([]);
        setError("You are signed out. Please log in again.");
        setLoading(false);
        return;
      }

      unsubSnap = onSnapshot(
        collection(db, "employees"),
        (snap) => {
          setAll(snap.docs.map((d) => fromDoc(d.id, d.data())));
          setError("");
          setLoading(false);
        },
        (err) => {
          console.error("employees listener error:", err);
          setError(errorMessage(err));
          setLoading(false);
        },
      );
    });

    return () => {
      unsubAuth();
      unsubSnap?.();
    };
  }, []);

  const items = useMemo(
    () => (includeLeft ? all : all.filter((r) => !hasLeft(r.employee))),
    [all, includeLeft],
  );

  return { items, all, loading, error };
}

/** Add a new employee or update an existing one (same id). */
export async function saveEmployee(
  employee: Employee,
  settings: SalarySettings,
  role: string,
) {
  // Only check for a duplicate when a phone number was entered
  const phone = digits(employee.phone);
  if (phone) {
    const dup = await getDocs(
      query(collection(db, "employees"), where("phoneDigits", "==", phone)),
    );
    if (dup.docs.some((d) => d.id !== employee.id)) {
      throw new Error("Another employee already uses this phone number.");
    }
  }
  await setDoc(doc(db, "employees", employee.id), toDoc(employee, settings, role));
}

/** One-time copy of employees from this device's local storage to Firebase. */
export async function importLocalEmployees(list: Employee[]) {
  const local = getDB();
  // Firestore allows at most 500 writes per batch, so copy in smaller groups
  const SIZE = 400;
  for (let i = 0; i < list.length; i += SIZE) {
    const batch = writeBatch(db);
    list.slice(i, i + SIZE).forEach((e) => {
      const s = local.salarySettings.find((x) => x.employeeId === e.id);
      batch.set(doc(db, "employees", e.id), toDoc(e, s, ""));
    });
    await batch.commit();
  }
  return list.length;
}