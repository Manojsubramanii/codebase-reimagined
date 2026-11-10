import { useEffect, useState } from "react";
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
// @ts-ignore -- the JavaScript Firebase module has no declaration file.
import { auth, db } from "../lib/firebase";
import { getDB } from "@/lib/db";
import { fieldsFor, type Employee, type SalarySettings } from "@/lib/types";

export type EmployeeRecord = {
  employee: Employee;
  settings: SalarySettings | undefined;
  role: string; // job title, e.g. "Cashier"
};

const digits = (s: string) => s.replace(/\D/g, "");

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
    joiningDate: String(d["joiningDate"] ?? ""),
    leavingDate: d["leavingDate"] ? String(d["leavingDate"]) : null,
    photo: d["photo"] ? String(d["photo"]) : null,
    createdAt: String(d["createdAt"] ?? ""),
    updatedAt: String(d["updatedAt"] ?? ""),
  };
  const s = d["salary"];
  const settings: SalarySettings | undefined = s
    ? {
        employeeId: id,
        salaryType: s.salaryType,
        monthlyBase: s.monthlyBase ?? null,
        pfApplicable: s.pfApplicable === true,
        pfAmount: s.pfAmount ?? null,
        dailyRate: s.dailyRate ?? null,
        weeklyRate: s.weeklyRate ?? null,
        advanceLimit: Number(s.advanceLimit ?? 0),
        updatedAt: String(s.updatedAt ?? ""),
      }
    : undefined;
  return { employee, settings, role: String(d["role"] ?? "") };
}

export function errorMessage(err: unknown) {
  const code =
    typeof err === "object" && err !== null && "code" in err ? String(err.code) : "";
  if (code.includes("permission-denied")) {
    return "Firestore blocked this. Only the owner can add or edit employees. Check your Firestore rules.";
  }
  return err instanceof Error ? err.message : "Something went wrong.";
}

/** Live list of employees. Updates by itself when anything changes. */
export function useEmployees() {
  const [items, setItems] = useState<EmployeeRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let unsubSnap: (() => void) | undefined;

    // Wait for Firebase to restore the signed-in user before reading
    const unsubAuth = onAuthStateChanged(auth, (user: unknown) => {
      unsubSnap?.();
      unsubSnap = undefined;

      if (!user) {
        setItems([]);
        setError("You are signed out. Please log in again.");
        setLoading(false);
        return;
      }

      unsubSnap = onSnapshot(
        collection(db, "employees"),
        (snap) => {
          setItems(snap.docs.map((d) => fromDoc(d.id, d.data())));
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

  return { items, loading, error };
}

/** Add a new employee or update an existing one (same id). */
export async function saveEmployee(
  employee: Employee,
  settings: SalarySettings,
  role: string,
) {
  const dup = await getDocs(
    query(collection(db, "employees"), where("phoneDigits", "==", digits(employee.phone))),
  );
  if (dup.docs.some((d) => d.id !== employee.id)) {
    throw new Error("Another employee already uses this phone number.");
  }
  await setDoc(doc(db, "employees", employee.id), toDoc(employee, settings, role));
}

/** One-time copy of employees from this device's local storage to Firebase. */
export async function importLocalEmployees(list: Employee[]) {
  const local = getDB();
  const batch = writeBatch(db);
  list.forEach((e) => {
    const s = local.salarySettings.find((x) => x.employeeId === e.id);
    batch.set(doc(db, "employees", e.id), toDoc(e, s, ""));
  });
  await batch.commit();
  return list.length;
}