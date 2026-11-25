import { useEffect, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import {
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from "firebase/firestore";
// @ts-ignore -- the JavaScript Firebase module has no declaration file.
import { auth, db } from "../lib/firebase";

export type AttStatus = "full" | "half" | "leave";

export type AttendanceRecord = {
  id: string;
  employeeId: string;
  employeeName: string;
  date: string; // YYYY-MM-DD
  status: AttStatus;
};

// HR saves "full" / "half" / "leave". Also accepts your older "full_day" / "half_day".
function normalize(s: unknown): AttStatus | null {
  if (s === "full" || s === "full_day") return "full";
  if (s === "half" || s === "half_day") return "half";
  if (s === "leave") return "leave";
  return null;
}

/** Live attendance records between two dates (inclusive, YYYY-MM-DD). */
export function useAttendance(start: string, end: string) {
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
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
        query(collection(db, "attendance"), where("date", ">=", start), where("date", "<=", end)),
        (snap) => {
          const list: AttendanceRecord[] = [];
          snap.docs.forEach((d) => {
            const v = d.data();
            const status = normalize(v["status"]);
            if (!status) return;
            list.push({
              id: d.id,
              employeeId: String(v["employeeId"] ?? ""),
              employeeName: String(v["employeeName"] ?? ""),
              date: String(v["date"] ?? ""),
              status,
            });
          });
          setRecords(list);
          setError("");
          setLoading(false);
        },
        (err) => {
          console.error("attendance listener error:", err);
          const code = "code" in err ? String(err.code) : "";
          setError(
            code.includes("permission-denied")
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
  }, [start, end]);

  return { records, loading, error };
}

// ---------------------------------------------------------------------------
// Dates: local time as YYYY-MM-DD (not UTC, so the day is right in India)
// ---------------------------------------------------------------------------
export const parseISO = (iso: string) => new Date(`${iso}T00:00:00`);

const toISO = (d: Date) => {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
};

export const todayISO = () => toISO(new Date());

export const addDays = (iso: string, n: number) => {
  const d = parseISO(iso);
  d.setDate(d.getDate() + n);
  return toISO(d);
};

// ---------------------------------------------------------------------------
// Marking attendance (shared by HR and the owner)
// ---------------------------------------------------------------------------

/**
 * HR and the owner can both mark today or any earlier date, never a future date.
 * isOwner is kept so existing calls keep working; it no longer changes the result.
 */
export function canMarkDate(date: string, _isOwner: boolean) {
  return date <= todayISO();
}

/** One document per employee per day, so saving the same day again just updates it. */
export const attendanceDocId = (date: string, employeeId: string) => `${date}_${employeeId}`;

export type AttendanceEntry = {
  docId: string; // use the existing record's id when there is one, otherwise attendanceDocId()
  employeeId: string;
  employeeName: string;
  date: string; // YYYY-MM-DD
  status: AttStatus;
};

export async function saveAttendance(
  entries: AttendanceEntry[],
  opts: { isOwner: boolean },
): Promise<void> {
  if (entries.some((e) => !canMarkDate(e.date, opts.isOwner))) {
    throw new Error("Attendance cannot be marked for a future date.");
  }
  // Firestore allows 500 writes per batch
  for (let i = 0; i < entries.length; i += 400) {
    const batch = writeBatch(db);
    for (const e of entries.slice(i, i + 400)) {
      batch.set(
        doc(db, "attendance", e.docId),
        {
          employeeId: e.employeeId,
          employeeName: e.employeeName,
          date: e.date,
          status: e.status,
          markedBy: auth.currentUser?.uid ?? null,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
    }
    await batch.commit();
  }
}