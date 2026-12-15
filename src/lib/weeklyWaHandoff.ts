import type { WeeklySlipData } from "@/components/Payslip";

const HANDOFF_KEY = "maayon_weekly_wa_handoff";
const HANDOFF_TTL_MS = 30 * 60 * 1000;

export type WeeklyWaHandoffItem = {
  employeeId: string;
  slip: WeeklySlipData;
};

export type WeeklyWaHandoffPayload = {
  month: string;
  expiresAt: number;
  weeks: Record<number, WeeklyWaHandoffItem[]>;
};

export function saveWeeklyWaHandoff(
  month: string,
  weeks: Record<number, WeeklyWaHandoffItem[]>,
): void {
  if (typeof window === "undefined") return;
  try {
    const payload: WeeklyWaHandoffPayload = {
      month,
      expiresAt: Date.now() + HANDOFF_TTL_MS,
      weeks,
    };
    localStorage.setItem(HANDOFF_KEY, JSON.stringify(payload));
  } catch {
    /* ignore storage quota/privacy errors */
  }
}

export function readWeeklyWaHandoff(month: string): WeeklyWaHandoffPayload | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(HANDOFF_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WeeklyWaHandoffPayload;
    if (
      !parsed ||
      parsed.month !== month ||
      typeof parsed.expiresAt !== "number" ||
      parsed.expiresAt <= Date.now() ||
      !parsed.weeks
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearWeeklyWaHandoff(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(HANDOFF_KEY);
  } catch {
    /* ignore */
  }
}
