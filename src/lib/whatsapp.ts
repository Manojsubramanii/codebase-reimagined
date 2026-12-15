import type { WeeklySlipData } from "@/components/Payslip";
import { fmtDate, fmtMonth, inr } from "@/lib/calc";
import type { Lang } from "@/lib/payslipLabels";

/** Normalize a saved phone number into digits suitable for wa.me links. */
export function cleanWhatsAppPhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.length < 10 || digits.length > 15) return "";
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith("0")) return `91${digits.slice(1)}`;
  return digits;
}

/** Build a direct https://wa.me URL for a phone number and pre-filled message. */
export function buildWhatsAppUrl(phone: string, text: string): string | undefined {
  const clean = cleanWhatsAppPhone(phone);
  if (!clean) return undefined;
  return `https://wa.me/${clean}?text=${encodeURIComponent(text)}`;
}

/** Build a share-picker https://wa.me/?text=... URL for sending a combined summary manually. */
export function buildWhatsAppShareUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

/** Format a weekly pay ledger message for WhatsApp sharing. */
export function formatWeeklyDeductionWhatsApp(slip: WeeklySlipData, lang: Lang): string {
  const showWeek1 = slip.week === 1;

  if (lang === "ta") {
    const lines: string[] = [
      "*மாயோன் குரூப்ஸ் (கிருஷ்ணா டிரேடர்ஸ்)*",
      `வாரக் கணக்கு — வாரம் ${slip.week} (${fmtMonth(slip.month)})`,
      `பணியாளர்: *${slip.name}*`,
      "",
      `• பெற்ற தொகை: ${inr(slip.gotTotal)}`,
    ];

    for (const l of slip.gotLines) {
      lines.push(`  - ${fmtDate(l.date)}${l.note ? ` (${l.note})` : ""}: ${inr(l.amount)}`);
    }

    if (showWeek1) {
      if (slip.carryIn > 0) lines.push(`• முந்தைய மாத பற்றாக்குறை: ${inr(slip.carryIn)}`);
      if (slip.pf > 0) lines.push(`• PF: ${inr(slip.pf)}`);
      if (slip.leaveDeduction > 0 || slip.leaveLines.length > 0) {
        lines.push(`• விடுப்பு (${slip.fullLeave} முழு, ${slip.halfLeave} அரை): ${inr(slip.leaveDeduction)}`);
      }
      if (slip.emergencyDeduction > 0) {
        lines.push(`• அவசரக் கடன் திருப்பம்: ${inr(slip.emergencyDeduction)}`);
      }
    }

    lines.push("", `*மொத்தம்: ${inr(slip.total)}*`);
    return lines.join("\n");
  }

  const lines: string[] = [
    "*Maayon Groups (Krishna Traders)*",
    `Weekly Pay — Week ${slip.week} (${fmtMonth(slip.month)})`,
    `Employee: *${slip.name}*`,
    "",
    `• Amount got: ${inr(slip.gotTotal)}`,
  ];

  for (const l of slip.gotLines) {
    lines.push(`  - ${fmtDate(l.date)}${l.note ? ` (${l.note})` : ""}: ${inr(l.amount)}`);
  }

  if (showWeek1) {
    if (slip.carryIn > 0) lines.push(`• Previous shortfall: ${inr(slip.carryIn)}`);
    if (slip.pf > 0) lines.push(`• PF: ${inr(slip.pf)}`);
    if (slip.leaveDeduction > 0 || slip.leaveLines.length > 0) {
      lines.push(`• Leave (${slip.fullLeave} full, ${slip.halfLeave} half): ${inr(slip.leaveDeduction)}`);
    }
    if (slip.emergencyDeduction > 0) {
      lines.push(`• Emergency repayment: ${inr(slip.emergencyDeduction)}`);
    }
  }

  lines.push("", `*Total: ${inr(slip.total)}*`);
  return lines.join("\n");
}
