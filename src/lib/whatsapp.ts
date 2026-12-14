import type { WeeklySlipData } from "@/components/Payslip";
import { fmtDate, fmtMonth, inr } from "@/lib/calc";
import type { Lang } from "@/lib/payslipLabels";

const pad2 = (n: number) => String(n).padStart(2, "0");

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

/** Format a complete weekly deduction payslip for WhatsApp sharing. */
export function formatWeeklyDeductionWhatsApp(slip: WeeklySlipData, lang: Lang): string {
  const fromIso = `${slip.month}-${pad2(slip.fromDay)}`;
  const toIso = `${slip.month}-${pad2(slip.toDay)}`;
  const period = `${fmtDate(fromIso)} – ${fmtDate(toIso)}`;

  if (lang === "ta") {
    const lines: string[] = [
      "*மாயோன் குரூப்ஸ் (கிருஷ்ணா டிரேடர்ஸ்)*",
      `வாரப் பிடித்தச் சீட்டு — வாரம் ${slip.week} (${fmtMonth(slip.month)})`,
      `பணியாளர்: *${slip.name}*${slip.role ? ` (${slip.role})` : ""}`,
      `காலம்: ${period}`,
      "",
      `*பிடித்த விவரம்:*`,
      `• PF: − ${inr(slip.pf)}`,
      `• விடுப்பு (${slip.fullLeave} முழு, ${slip.halfLeave} அரை): − ${inr(slip.leaveDeduction)}`,
    ];

    if (slip.leaveLines.length > 0) {
      lines.push(
        `  (${slip.leaveLines
          .map((l) => `${fmtDate(l.date)} ${l.kind === "full" ? "முழு" : "அரை"}`)
          .join(" · ")})`,
      );
    }

    lines.push(`• பெற்ற முன்பணம்: − ${inr(slip.gotTotal)}`);
    for (const l of slip.gotLines) {
      lines.push(`  - ${fmtDate(l.date)}${l.note ? ` (${l.note})` : ""}: ${inr(l.amount)}`);
    }

    lines.push(`• அவசரக் கடன் திருப்பம்: − ${inr(slip.emergencyDeduction)}`);
    for (const l of slip.emergencyLines) {
      lines.push(
        l.paused
          ? `  - நிறுத்தப்பட்டது (${inr(l.total)}, ${fmtDate(l.givenOn)})`
          : `  - ${inr(l.amount)} (மொத்தம் ${inr(l.total)} · மீதம் ${inr(l.balanceAfter)})`,
      );
    }

    lines.push("", `*மொத்தப் பிடித்தம்: − ${inr(slip.total)}*`);
    return lines.join("\n");
  }

  const lines: string[] = [
    "*Maayon Groups (Krishna Traders)*",
    `Weekly Deduction Payslip — Week ${slip.week} (${fmtMonth(slip.month)})`,
    `Employee: *${slip.name}*${slip.role ? ` (${slip.role})` : ""}`,
    `Period: ${period}`,
    "",
    "*Deductions Breakdown:*",
    `• PF: − ${inr(slip.pf)}`,
    `• Leave (${slip.fullLeave} full, ${slip.halfLeave} half): − ${inr(slip.leaveDeduction)}`,
  ];

  if (slip.leaveLines.length > 0) {
    lines.push(
      `  (${slip.leaveLines
        .map((l) => `${fmtDate(l.date)} ${l.kind === "full" ? "Full" : "Half"}`)
        .join(" · ")})`,
    );
  }

  lines.push(`• Amount received: − ${inr(slip.gotTotal)}`);
  for (const l of slip.gotLines) {
    lines.push(`  - ${fmtDate(l.date)}${l.note ? ` (${l.note})` : ""}: ${inr(l.amount)}`);
  }

  lines.push(`• Emergency repayment: − ${inr(slip.emergencyDeduction)}`);
  for (const l of slip.emergencyLines) {
    lines.push(
      l.paused
        ? `  - Paused this month (of ${inr(l.total)} given ${fmtDate(l.givenOn)})`
        : `  - ${inr(l.amount)} (of ${inr(l.total)} given ${fmtDate(l.givenOn)} · balance ${inr(l.balanceAfter)})`,
    );
  }

  lines.push("", `*Total Deductions: − ${inr(slip.total)}*`);
  return lines.join("\n");
}
