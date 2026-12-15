import { useEffect, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { collection, onSnapshot, query, where, type DocumentData } from "firebase/firestore";
import { auth, db } from "../lib/firebase";
import type { AttStatus } from "@/services/attendanceService";
import type { WageType } from "@/services/wageService";

// ---------------------------------------------------------------------------
// Per-employee history hooks, used by the employee Profile page.
// Each one reads only this employee's documents (a single `where` on employeeId,
// so no composite index is needed). Sorting is done by the caller in JS.
// ---------------------------------------------------------------------------

function useEmployeeDocs<T>(
  collectionName: string,
  employeeId: string,
  mapDoc: (id: string, v: DocumentData) => T | null,
) {
  const [records, setRecords] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    setLoading(true);
    let unsubSnap: (() => void) | undefined;

    // Wait for Firebase to restore the signed-in user before reading
    const unsubAuth = onAuthStateChanged(auth, (user: unknown) => {
      unsubSnap?.();
      unsubSnap = undefined;

      if (!user) {
        setRecords([]);
        setError("You are signed out. Please log in again.");
        setLoading(false);
        return;
      }

      unsubSnap = onSnapshot(
        query(collection(db, collectionName), where("employeeId", "==", employeeId)),
        (snap) => {
          const list: T[] = [];
          snap.docs.forEach((d) => {
            const item = mapDoc(d.id, d.data());
            if (item) list.push(item);
          });
          setRecords(list);
          setError("");
          setLoading(false);
        },
        (err) => {
          console.error(`${collectionName} listener error:`, err);
          setError(
            String(err.code).includes("permission-denied")
              ? "Firestore blocked this. Check your Firestore rules."
              : err.message,
          );
          setLoading(false);
        },
      );
    });

    return () => {
      unsubAuth();
      unsubSnap?.();
    };
    // mapDoc is a stable module-level function, so it is not a dependency
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [collectionName, employeeId]);

  return { records, loading, error };
}

// --- Attendance -------------------------------------------------------------

export type EmployeeAttendance = { id: string; date: string; status: AttStatus };

// Accepts the current "full" / "half" / "leave" and the older "full_day" / "half_day"
function normalizeStatus(s: unknown): AttStatus | null {
  if (s === "full" || s === "full_day") return "full";
  if (s === "half" || s === "half_day") return "half";
  if (s === "leave") return "leave";
  return null;
}

const mapAttendance = (id: string, v: DocumentData): EmployeeAttendance | null => {
  const status = normalizeStatus(v["status"]);
  if (!status) return null;
  return { id, date: String(v["date"] ?? ""), status };
};

export function useEmployeeAttendance(employeeId: string) {
  return useEmployeeDocs("attendance", employeeId, mapAttendance);
}

// --- Wages ------------------------------------------------------------------

export type EmployeeWage = {
  id: string;
  type: WageType;
  period: string; // daily: the date, weekly: the Monday of that week (YYYY-MM-DD)
  paid: boolean;
};

const mapWage = (id: string, v: DocumentData): EmployeeWage | null => {
  const type = v["type"];
  if (type !== "daily" && type !== "weekly") return null;
  return { id, type, period: String(v["period"] ?? ""), paid: v["paid"] === true };
};

export function useEmployeeWages(employeeId: string) {
  return useEmployeeDocs("wages", employeeId, mapWage);
}

// --- Monthly payroll --------------------------------------------------------

export type EmployeePayroll = {
  id: string;
  month: string; // YYYY-MM
  netSalary: number;
  status: "published" | "paid";
};

const mapPayroll = (id: string, v: DocumentData): EmployeePayroll | null => {
  if (v["recordKind"] === "weekly_range") return null;
  return {
    id,
    month: String(v["month"] ?? ""),
    netSalary: Number(v["netSalary"] ?? 0),
    status: v["status"] === "paid" ? "paid" : "published",
  };
};

export function useEmployeePayroll(employeeId: string) {
  return useEmployeeDocs("payroll", employeeId, mapPayroll);
}
