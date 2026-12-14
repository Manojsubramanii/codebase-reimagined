import { cn } from "@/lib/utils";
import { inr } from "@/lib/calc";
import type { SalarySettings } from "@/lib/types";

export function StatusBadge({ left }: { left: boolean }) {
  return (
    <span
      className={cn(
        "shrink-0 rounded-full px-2 py-0.5 text-xs font-medium",
        left ? "bg-danger-soft text-destructive" : "bg-success-soft text-success",
      )}
    >
      {left ? "Left" : "Working"}
    </span>
  );
}

export function salarySummary(s: SalarySettings) {
  const parts: string[] = [];
  if (s.monthlyBase != null) parts.push(`${inr(s.monthlyBase)}/month`);
  if (s.pfAmount != null) parts.push(`PF ${inr(s.pfAmount)}`);
  if (s.dailyRate != null) parts.push(`${inr(s.dailyRate)}/day`);
  if (s.weeklyRate != null) parts.push(`${inr(s.weeklyRate)}/week`);
  return parts.join(" · ");
}
