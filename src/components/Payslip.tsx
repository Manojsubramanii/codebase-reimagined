import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import logo from "@/assets/Group-3.png";
import "@fontsource/manrope/600.css";
import "@fontsource/el-messiri/700.css";
import { Printer, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { fmtDate, fmtMonth, inr, todayISO } from "@/lib/calc";
import type { Lang } from "@/lib/payslipLabels";
import type { AdvanceLine, EmergencyLine, LeaveLine } from "@/services/payrollService";

export type SlipData = {
  month: string;
  monthDays: number;
  name: string;
  role: string;
  phone: string;
  joiningDate: string;
  salaryType: string;
  baseSalary: number;
  eligibleDays: number;
  eligibleBase: number;
  pf: number;
  fullLeave: number;
  halfLeave: number;
  leaveDeduction: number;
  previousDeduction: number;
  emergencyDeduction: number;
  netSalary: number;
  carryIn: number; // shortfall brought from the previous month
  shortfall: number; // shortfall carried to the next month
  advanceLines: AdvanceLine[];
  emergencyLines: EmergencyLine[];
  leaveLines: LeaveLine[];
  status: "draft" | "published" | "paid";
  paidOn: string | null;
  incentive?: number;
};

// Weekly slip: same layout as the monthly slip, but the salary is never printed.
// Cumulative: week 2 = weeks 1+2, week 3 = weeks 1+2+3, week 4 = whole month.
// Total = PF + leave (whole month) + emergency repayment + money received (day 1 to the end of that week).
export type WeeklySlipData = {
  month: string;
  monthDays: number;
  week: number;
  fromDay: number;
  toDay: number;
  name: string;
  role: string;
  phone: string;
  pf: number;
  fullLeave: number;
  halfLeave: number;
  leaveDeduction: number;
  leaveLines: LeaveLine[];
  gotLines: AdvanceLine[]; // money received from day 1 to the end of this week
  gotTotal: number;
  emergencyLines: EmergencyLine[];
  emergencyDeduction: number;
  total: number;
};

export type WeeklyRangeSlipData = {
  startDate: string;
  endDate: string;
  name: string;
  role: string;
  phone: string;
  monSatWorkedUnits: number;
  monSatTotalDays: number;
  regularPay: number;
  sundayWorkedUnits: number;
  sundayPay: number;
  sundayPolicyLabel: string;
  incentive: number;
  pfDeduction: number;
  carryIn: number;
  emergencyLines: EmergencyLine[];
  emergencyDeduction: number;
  advanceLines: AdvanceLine[];
  advancesDeduction: number;
  netPayable: number;
  shortfall: number;
  status: "draft" | "published" | "paid";
  paidOn: string | null;
};

// Explicit text-black so headings never inherit a light colour from dark mode / global styles
const th =
  "border border-neutral-300 bg-neutral-100 px-3 py-1.5 text-left text-[11px] font-semibold uppercase tracking-wide text-black";
const td = "border border-neutral-300 px-3 py-1.5 text-black";
const detail = "border border-neutral-300 px-3 py-1 pl-8 text-xs text-neutral-600";

// Inline styles beat the global `thead th { color: primary-foreground }` rule and html2canvas quirks.
const thStyle = { color: "#000", backgroundColor: "#f5f5f5" } as const;

// The logo is turned into a plain black silhouette (same as the print filter) so it is
// visible on screen, in print and in the Drive PDF. Done with a canvas because
// html2canvas ignores CSS filters.
let blackLogo: string | null = null;
let logoPromise: Promise<string> | null = null;
export function prepareLogo(): Promise<string> {
  if (blackLogo) return Promise.resolve(blackLogo);
  if (!logoPromise) {
    logoPromise = new Promise<string>((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          const c = document.createElement("canvas");
          c.width = img.naturalWidth;
          c.height = img.naturalHeight;
          const ctx = c.getContext("2d")!;
          ctx.drawImage(img, 0, 0);
          ctx.globalCompositeOperation = "source-in";
          ctx.fillStyle = "#000";
          ctx.fillRect(0, 0, c.width, c.height);
          blackLogo = c.toDataURL("image/png");
        } catch {
          blackLogo = logo;
        }
        resolve(blackLogo);
      };
      img.onerror = () => resolve((blackLogo = logo));
      img.src = logo;
    });
  }
  return logoPromise;
}

// Always show an explicit minus sign when an amount is negative.
// Note: the payroll service clamps netSalary at 0 and stores the uncovered
// amount in `shortfall`, so the real net is netSalary - shortfall.
const signed = (n: number) => (n < 0 ? `-${inr(Math.abs(n))}` : inr(n));

const pad2 = (n: number) => String(n).padStart(2, "0");

/* ------------------------------------------------------------------ */
/* Labels (English / Tamil)                                            */
/* ------------------------------------------------------------------ */

type Dict = {
  tagline: string;
  payslip: string;
  weekly: string;
  weekLabel: (n: number) => string;
  generated: string;
  employee: string;
  phone: string;
  payPeriod: string;
  earnings: string;
  deductions: string;
  amount: string;
  baseMonthly: string;
  incentive: string;
  partMonth: (d: number, n: number) => string;
  pf: string;
  leave: (f: number, h: number) => string;
  full: string;
  half: string;
  advances: string;
  noAdvances: string;
  receivedSoFar: string;
  noReceived: string;
  emergency: string;
  noEmergency: string;
  emergencyLine: (total: string, given: string, bal: string) => string;
  paused: string;
  carry: string;
  carryDetail: string;
  shortfallNote: (amt: string) => string;
  net: string;
  weekTotal: string;
  weekNote: (from: string, to: string) => string;
  status: string;
  paidOn: (d: string) => string;
  pending: string;
  preview: string;
  empSign: string;
  authSign: string;
  system: string;
  slipOne: string;
  slipMany: (n: number) => string;
  print: string;
  close: string;
  language: string;
  regularWork: (worked: number, total: number) => string;
  sundayPresent: (days: number, rule: string) => string;
  sundayHoliday: string;
  netWeekly: string;
  advancesRange: string;
  pfWeekly: string;
  shortfallWeeklyNote: (amt: string) => string;
};

const T: Record<Lang, Dict> = {
  en: {
    tagline: "People & Pay Management",
    payslip: "Payslip",
    weekly: "Weekly Payslip",
    weekLabel: (n) => `Week ${n}`,
    generated: "Generated",
    employee: "Employee",
    phone: "Phone",
    payPeriod: "Pay period",
    earnings: "Earnings",
    deductions: "Reduction",
    amount: "Amount",
    baseMonthly: "Base monthly salary",
    incentive: "Incentive",
    partMonth: (d, n) => `Salary for ${d} of ${n} days`,
    pf: "Deduction",
    leave: (f, h) => `Leave (${f} full day, ${h} half day)`,
    full: "Full",
    half: "Half",
    advances: "Advances taken (previous amount)",
    noAdvances: "No advances taken",
    receivedSoFar: "Amount received so far",
    noReceived: "No amount received yet",
    emergency: "Emergency repayment",
    noEmergency: "No emergency repayment this month",
    emergencyLine: (total, given, bal) =>
      `Emergency amount ${total} given on ${given} · balance after this month ${bal}`,
    paused: "Paused (not deducted)",
    carry: "Previous month shortfall",
    carryDetail: "Balance not covered by last month's salary",
    shortfallNote: (amt) => `Shortfall of ${amt} will be deducted from next month's salary`,
    net: "Net salary",
    weekTotal: "Total reduction",
    weekNote: (from, to) => `Includes amounts received from ${from} to ${to}`,
    status: "Status",
    paidOn: (d) => `Paid on ${d}`,
    pending: "Saved · payment pending",
    preview: "Preview · not saved yet",
    empSign: "Employee signature",
    authSign: "Authorised signature",
    system: "This is a system generated payslip.",
    slipOne: "Payslip",
    slipMany: (n) => `${n} payslips`,
    print: "Print",
    close: "Close",
    language: "Language",
    regularWork: (w, tot) => `Working days (${w} of ${tot} Mon–Sat days)`,
    sundayPresent: (d, rule) => `Sunday present (${d} day · ${rule})`,
    sundayHoliday: "Sunday (Default holiday · ₹0)",
    netWeekly: "Net weekly pay",
    advancesRange: "Advances in selected period",
    pfWeekly: "PF (First week)",
    shortfallWeeklyNote: (amt) => `Deductions exceed weekly earnings by ${amt} (shortfall)`,
  },
  ta: {
    tagline: "பணியாளர் & சம்பள மேலாண்மை",
    payslip: "சம்பளச் சீட்டு",
    weekly: "வாரச் சம்பளச் சீட்டு",
    weekLabel: (n) => `வாரம் ${n}`,
    generated: "உருவாக்கிய தேதி",
    employee: "பணியாளர்",
    phone: "தொலைபேசி",
    payPeriod: "சம்பளக் காலம்",
    earnings: "வருமானம்",
    deductions: "குறைப்பு",
    amount: "தொகை",
    baseMonthly: "அடிப்படை மாத சம்பளம்",
    incentive: "ஊக்கத்தொகை",
    partMonth: (d, n) => `${n} நாட்களில் ${d} நாட்களுக்கான சம்பளம்`,
    pf: "பிடித்தம்",
    leave: (f, h) => `விடுப்பு (${f} முழு நாள், ${h} அரை நாள்)`,
    full: "முழு",
    half: "அரை",
    advances: "பெற்ற முன்பணம் (முந்தைய தொகை)",
    noAdvances: "முன்பணம் எதுவும் பெறவில்லை",
    receivedSoFar: "இதுவரை பெற்ற தொகை",
    noReceived: "இதுவரை எந்தத் தொகையும் பெறவில்லை",
    emergency: "அவசரக் கடன் திருப்பம்",
    noEmergency: "இந்த மாதம் அவசரக் கடன் திருப்பம் இல்லை",
    emergencyLine: (total, given, bal) =>
      `அவசரத் தொகை ${total}, வழங்கிய தேதி ${given} · இந்த மாதத்திற்குப் பின் மீதம் ${bal}`,
    paused: "நிறுத்தப்பட்டது (பிடிக்கப்படவில்லை)",
    carry: "முந்தைய மாத பற்றாக்குறை",
    carryDetail: "கடந்த மாத சம்பளத்தில் ஈடுசெய்ய முடியாத தொகை",
    shortfallNote: (amt) => `${amt} பற்றாக்குறை அடுத்த மாத சம்பளத்தில் பிடிக்கப்படும்`,
    net: "நிகர சம்பளம்",
    weekTotal: "மொத்தக் குறைப்பு",
    weekNote: (from, to) => `${from} முதல் ${to} வரை பெற்ற தொகைகள் இதில் அடங்கும்`,
    status: "நிலை",
    paidOn: (d) => `${d} அன்று வழங்கப்பட்டது`,
    pending: "சேமிக்கப்பட்டது · பணம் வழங்க வேண்டும்",
    preview: "முன்னோட்டம் · இன்னும் சேமிக்கப்படவில்லை",
    empSign: "பணியாளர் கையொப்பம்",
    authSign: "அங்கீகரிக்கப்பட்டவர் கையொப்பம்",
    system: "இது கணினி மூலம் உருவாக்கப்பட்ட சம்பளச் சீட்டு.",
    slipOne: "சம்பளச் சீட்டு",
    slipMany: (n) => `${n} சம்பளச் சீட்டுகள்`,
    print: "அச்சிடு",
    close: "மூடு",
    language: "மொழி",
    regularWork: (w, tot) => `வேலை நாட்கள் (${tot} திங்கள்–சனி நாட்களில் ${w})`,
    sundayPresent: (d, rule) => `ஞாயிறு வேலை (${d} நாள் · ${rule})`,
    sundayHoliday: "ஞாயிறு (விடுமுறை · ₹0)",
    netWeekly: "நிகர வார சம்பளம்",
    advancesRange: "இந்தக் காலத்தில் பெற்ற முன்பணம்",
    pfWeekly: "PF (முதல் வாரம்)",
    shortfallWeeklyNote: (amt) => `வருமானத்தை விட பிடித்தம் ${amt} அதிகம் (பற்றாக்குறை)`,
  },
};

/* ------------------------------------------------------------------ */
/* Date and month formatting in the chosen language                    */
/* ------------------------------------------------------------------ */

function formatters(lang: Lang) {
  const toDate = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00`);

  const date = (iso: string | null | undefined) => {
    if (!iso) return "—";
    if (lang === "en") return fmtDate(iso);
    const d = toDate(iso);
    return Number.isNaN(d.getTime())
      ? fmtDate(iso)
      : d.toLocaleDateString("ta-IN", { day: "2-digit", month: "short", year: "numeric" });
  };

  const month = (ym: string) => {
    if (lang === "en") return fmtMonth(ym);
    const d = new Date(`${ym}-01T00:00:00`);
    return Number.isNaN(d.getTime())
      ? fmtMonth(ym)
      : d.toLocaleDateString("ta-IN", { month: "long", year: "numeric" });
  };

  return { date, month };
}

type Fmt = ReturnType<typeof formatters>;

/* ------------------------------------------------------------------ */
/* Shared building blocks: both slips are made from these, so the      */
/* monthly and weekly payslips always look exactly the same.           */
/* ------------------------------------------------------------------ */

function SheetFrame({ lang, children }: { lang: Lang; children: ReactNode }) {
  return (
    <article
      lang={lang === "ta" ? "ta" : "en"}
      className="payslip-sheet mx-auto mb-4 max-w-[800px] bg-white p-8 text-[13px] text-black shadow-lg"
    >
      {children}
    </article>
  );
}

function SheetHeader({
  t,
  title,
  subtitle,
  generated,
}: {
  t: Dict;
  title: string;
  subtitle: string;
  generated: string;
}) {
  return (
    <div className="flex items-start justify-between border-b-2 border-black pb-3">
      <div className="brand-print">
        <div className="flex items-center gap-3">
          <img
            src={blackLogo ?? logo}
            alt="Maayon Groups"
            className="h-12 w-auto shrink-0 object-contain"
          />
          <div className="leading-tight">
            <div
              className="text-xl font-bold text-black"
              style={{ fontFamily: "'El Messiri', serif" }}
            >
              Maayon Groups
            </div>
            <div
              className="text-xs font-semibold text-black"
              style={{ fontFamily: "'Manrope', sans-serif" }}
            >
              Krishna Traders
            </div>
          </div>
        </div>
        <div className="mt-1 text-xs text-neutral-600">{t.tagline}</div>
      </div>
      <div className="text-right text-black">
        <div className="text-lg font-bold uppercase tracking-wide">{title}</div>
        <div className="font-medium">{subtitle}</div>
        <div className="text-xs text-neutral-600">
          {t.generated} {generated}
        </div>
      </div>
    </div>
  );
}

// Name, phone and pay period stacked on the left
function EmployeeInfo({
  t,
  name,
  phone,
  period,
}: {
  t: Dict;
  name: string;
  phone: string;
  period: string;
}) {
  return (
    <div className="mt-4 flex flex-col items-start gap-1 text-black">
      <div>
        <span className="text-neutral-600">{t.employee}: </span>
        <b>{name}</b>
      </div>
      <div>
        <span className="text-neutral-600">{t.phone}: </span>
        {phone || "—"}
      </div>
      <div>
        <span className="text-neutral-600">{t.payPeriod}: </span>
        {period}
      </div>
    </div>
  );
}

function AmountTable({
  heading,
  amountLabel,
  className = "mt-4",
  children,
}: {
  heading: string;
  amountLabel: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <table className={`${className} w-full border-collapse`}>
      <thead style={{ backgroundColor: "#f5f5f5", color: "#000" }}>
        <tr>
          <th className={th} style={thStyle}>
            {heading}
          </th>
          <th className={`${th} text-right`} style={thStyle}>
            {amountLabel}
          </th>
        </tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  );
}

// A main line in a table, e.g. "Leave ... − ₹500"
function MainRow({
  label,
  amount,
  minus = false,
  bold = false,
}: {
  label: string;
  amount: string;
  minus?: boolean;
  bold?: boolean;
}) {
  return (
    <tr>
      <td className={td}>{label}</td>
      <td className={`${td} text-right${bold ? " font-semibold" : ""}`}>
        {minus ? `− ${amount}` : amount}
      </td>
    </tr>
  );
}

// A small grey line under a main line, spanning the full width
function NoteRow({ children }: { children: ReactNode }) {
  return (
    <tr>
      <td colSpan={2} className={detail}>
        {children}
      </td>
    </tr>
  );
}

// A small grey line under a main line, with its own amount on the right
function DetailRow({ label, amount }: { label: string; amount: string }) {
  return (
    <tr>
      <td className={detail}>{label}</td>
      <td className={`${detail} text-right`}>{amount}</td>
    </tr>
  );
}

function LeaveRows({
  t,
  f,
  full,
  half,
  amount,
  lines,
}: {
  t: Dict;
  f: Fmt;
  full: number;
  half: number;
  amount: number;
  lines: LeaveLine[];
}) {
  return (
    <>
      <MainRow label={t.leave(full, half)} amount={inr(amount)} minus />
      {lines.length > 0 && (
        <NoteRow>
          {lines
            .map((l) => `${f.date(l.date)} (${l.kind === "full" ? t.full : t.half})`)
            .join(" · ")}
        </NoteRow>
      )}
    </>
  );
}

// Money given to the employee: advances (monthly) or amount received (weekly)
function MoneyRows({
  f,
  label,
  empty,
  total,
  lines,
}: {
  f: Fmt;
  label: string;
  empty: string;
  total: number;
  lines: AdvanceLine[];
}) {
  return (
    <>
      <MainRow label={label} amount={inr(total)} minus />
      {lines.length === 0 ? (
        <NoteRow>{empty}</NoteRow>
      ) : (
        lines.map((l) => (
          <DetailRow
            key={l.id}
            label={`${f.date(l.date)}${l.note ? ` · ${l.note}` : ""}`}
            amount={inr(l.amount)}
          />
        ))
      )}
    </>
  );
}

function EmergencyRows({
  t,
  f,
  total,
  lines,
}: {
  t: Dict;
  f: Fmt;
  total: number;
  lines: EmergencyLine[];
}) {
  return (
    <>
      <MainRow label={t.emergency} amount={inr(total)} minus />
      {lines.length === 0 ? (
        <NoteRow>{t.noEmergency}</NoteRow>
      ) : (
        lines.map((l) => (
          <DetailRow
            key={l.advanceId}
            label={t.emergencyLine(inr(l.total), f.date(l.givenOn), inr(l.balanceAfter))}
            amount={l.paused ? t.paused : inr(l.amount)}
          />
        ))
      )}
    </>
  );
}

// The big boxed line at the bottom (net salary / total reduction)
function TotalBox({ label, value }: { label: string; value: string }) {
  return (
    <div className="mt-4 flex items-center justify-between border-2 border-black px-4 py-3 text-black">
      <span className="text-base font-bold uppercase tracking-wide">{label}</span>
      <span className="text-xl font-bold">{value}</span>
    </div>
  );
}

function SheetFooter({ t }: { t: Dict }) {
  return (
    <>
      <div className="mt-14 grid grid-cols-2 gap-16 text-center text-xs text-black">
        <div className="border-t border-black pt-1">{t.empSign}</div>
        <div className="border-t border-black pt-1">{t.authSign}</div>
      </div>
      <div className="mt-6 text-center text-[10px] text-neutral-500">{t.system}</div>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Monthly payslip                                                     */
/* ------------------------------------------------------------------ */

export function Sheet({ s, lang }: { s: SlipData; lang: Lang }) {
  const t = T[lang];
  const f = formatters(lang);
  const first = `${s.month}-01`;
  const last = `${s.month}-${pad2(s.monthDays)}`;

  const statusText =
    s.status === "paid"
      ? t.paidOn(f.date(s.paidOn))
      : s.status === "published"
        ? t.pending
        : t.preview;

  return (
    <SheetFrame lang={lang}>
      <SheetHeader
        t={t}
        title={t.payslip}
        subtitle={f.month(s.month)}
        generated={f.date(todayISO())}
      />
      <EmployeeInfo
        t={t}
        name={s.name}
        phone={s.phone}
        period={`${f.date(first)} – ${f.date(last)}`}
      />

      {/* Earnings */}
      <AmountTable heading={t.earnings} amountLabel={t.amount} className="mt-5">
        <MainRow label={t.baseMonthly} amount={inr(s.baseSalary)} bold />
        {/* Only for a part month, where the payable amount differs from the base salary */}
        {s.eligibleDays !== s.monthDays && (
          <MainRow
            label={t.partMonth(s.eligibleDays, s.monthDays)}
            amount={inr(s.eligibleBase)}
            bold
          />
        )}
        {(s.incentive ?? 0) > 0 && <MainRow label={t.incentive} amount={inr(s.incentive ?? 0)} />}
      </AmountTable>

      {/* Reduction */}
      <AmountTable heading={t.deductions} amountLabel={t.amount}>
        <MainRow label={t.pf} amount={inr(s.pf)} minus />
        <LeaveRows
          t={t}
          f={f}
          full={s.fullLeave}
          half={s.halfLeave}
          amount={s.leaveDeduction}
          lines={s.leaveLines}
        />
        <MoneyRows
          f={f}
          label={t.advances}
          empty={t.noAdvances}
          total={s.previousDeduction}
          lines={s.advanceLines}
        />
        <EmergencyRows t={t} f={f} total={s.emergencyDeduction} lines={s.emergencyLines} />
        {s.carryIn > 0 && (
          <>
            <MainRow label={t.carry} amount={inr(s.carryIn)} minus />
            <NoteRow>{t.carryDetail}</NoteRow>
          </>
        )}
      </AmountTable>

      <TotalBox label={t.net} value={signed(s.netSalary - s.shortfall)} />

      {s.shortfall > 0 && (
        <div className="mt-2 text-xs font-medium text-black">
          {t.shortfallNote(inr(s.shortfall))}
        </div>
      )}
      <div className="mt-2 text-xs text-neutral-600">
        {t.status}: {statusText}
      </div>

      <SheetFooter t={t} />
    </SheetFrame>
  );
}

/* ------------------------------------------------------------------ */
/* Weekly payslip: same layout as the monthly one, salary never shown  */
/* ------------------------------------------------------------------ */

export function WeeklySheet({ s, lang }: { s: WeeklySlipData; lang: Lang }) {
  const t = T[lang];
  const f = formatters(lang);
  const day = (n: number) => f.date(`${s.month}-${pad2(n)}`);

  return (
    <SheetFrame lang={lang}>
      <SheetHeader
        t={t}
        title={t.weekly}
        subtitle={`${t.weekLabel(s.week)} · ${f.month(s.month)}`}
        generated={f.date(todayISO())}
      />
      <EmployeeInfo
        t={t}
        name={s.name}
        phone={s.phone}
        period={`${day(s.fromDay)} – ${day(s.toDay)}`}
      />

      {/* Reduction */}
      <AmountTable heading={t.deductions} amountLabel={t.amount} className="mt-5">
        <MainRow label={t.pf} amount={inr(s.pf)} minus />
        <LeaveRows
          t={t}
          f={f}
          full={s.fullLeave}
          half={s.halfLeave}
          amount={s.leaveDeduction}
          lines={s.leaveLines}
        />
        <MoneyRows
          f={f}
          label={t.receivedSoFar}
          empty={t.noReceived}
          total={s.gotTotal}
          lines={s.gotLines}
        />
        <EmergencyRows t={t} f={f} total={s.emergencyDeduction} lines={s.emergencyLines} />
      </AmountTable>

      <TotalBox label={t.weekTotal} value={`− ${inr(s.total)}`} />

      <div className="mt-2 text-xs text-neutral-600">{t.weekNote(day(1), day(s.toDay))}</div>

      <SheetFooter t={t} />
    </SheetFrame>
  );
}

export function WeeklyRangeSheet({ s, lang }: { s: WeeklyRangeSlipData; lang: Lang }) {
  const t = T[lang];
  const f = formatters(lang);
  const statusText =
    s.status === "paid"
      ? t.paidOn(f.date(s.paidOn))
      : s.status === "published"
        ? t.pending
        : t.preview;

  return (
    <SheetFrame lang={lang}>
      <SheetHeader
        t={t}
        title={t.weekly}
        subtitle={`${f.date(s.startDate)} – ${f.date(s.endDate)}`}
        generated={f.date(todayISO())}
      />
      <EmployeeInfo
        t={t}
        name={s.name}
        phone={s.phone}
        period={`${f.date(s.startDate)} – ${f.date(s.endDate)}`}
      />

      <AmountTable heading={t.earnings} amountLabel={t.amount} className="mt-5">
        <MainRow
          label={t.regularWork(s.monSatWorkedUnits, s.monSatTotalDays)}
          amount={inr(s.regularPay)}
          bold
        />
        {s.sundayWorkedUnits > 0 ? (
          <MainRow
            label={t.sundayPresent(s.sundayWorkedUnits, s.sundayPolicyLabel)}
            amount={inr(s.sundayPay)}
          />
        ) : (
          <NoteRow>{t.sundayHoliday}</NoteRow>
        )}
        {s.incentive > 0 && <MainRow label={t.incentive} amount={inr(s.incentive)} />}
      </AmountTable>

      {(s.pfDeduction > 0 ||
        s.carryIn > 0 ||
        s.emergencyDeduction > 0 ||
        s.emergencyLines.length > 0 ||
        s.advancesDeduction > 0) && (
        <AmountTable heading={t.deductions} amountLabel={t.amount}>
          {s.pfDeduction > 0 && <MainRow label={t.pfWeekly} amount={inr(s.pfDeduction)} minus />}
          {s.carryIn > 0 && (
            <>
              <MainRow label={t.carry} amount={inr(s.carryIn)} minus />
              <NoteRow>{t.carryDetail}</NoteRow>
            </>
          )}
          {(s.emergencyDeduction > 0 || s.emergencyLines.length > 0) && (
            <EmergencyRows t={t} f={f} total={s.emergencyDeduction} lines={s.emergencyLines} />
          )}
          {s.advancesDeduction > 0 && (
            <MoneyRows
              f={f}
              label={t.advancesRange}
              empty={t.noAdvances}
              total={s.advancesDeduction}
              lines={s.advanceLines}
            />
          )}
        </AmountTable>
      )}

      <TotalBox label={t.netWeekly} value={inr(s.netPayable)} />

      {s.shortfall > 0 && (
        <div className="mt-2 text-xs font-medium text-black">
          {t.shortfallWeeklyNote(inr(s.shortfall))}
        </div>
      )}

      <div className="mt-2 text-xs text-neutral-600">
        {t.status}: {statusText}
      </div>

      <SheetFooter t={t} />
    </SheetFrame>
  );
}

/* ------------------------------------------------------------------ */
/* Payslip window with its own English / Tamil switch                  */
/* ------------------------------------------------------------------ */

const LANG_KEY = "payslip-lang";

function savedLang(): Lang | null {
  try {
    const v = localStorage.getItem(LANG_KEY);
    return v === "en" || v === "ta" ? v : null;
  } catch {
    return null;
  }
}

export function Payslip({
  slips = [],
  weekly = [],
  weeklyRanges = [],
  onClose,
  lang,
}: {
  slips?: SlipData[];
  weekly?: WeeklySlipData[];
  weeklyRanges?: WeeklyRangeSlipData[];
  onClose: () => void;
  lang?: Lang;
}) {
  // Start with the language the page asked for, else the last one chosen here, else English
  const [current, setCurrent] = useState<Lang>(() => lang ?? savedLang() ?? "en");
  useEffect(() => {
    if (lang) setCurrent(lang);
  }, [lang]);

  const choose = (l: Lang) => {
    setCurrent(l);
    try {
      localStorage.setItem(LANG_KEY, l);
    } catch {
      /* storage not available: the choice still applies until the window closes */
    }
  };

  const t = T[current];
  const count = slips.length + weekly.length + weeklyRanges.length;
  const [, setReady] = useState(false);
  useEffect(() => {
    void prepareLogo().then(() => setReady(true));
  }, []);

  return createPortal(
    <div className="payslip-portal fixed inset-0 z-50 overflow-y-auto bg-black/60 p-4">
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Noto+Sans+Tamil:wght@400;500;600;700&display=swap');

        /* Force readable colours on the sheet, on screen and in print */
        .payslip-sheet { color: #000; background: #fff; }
        .payslip-sheet .brand-print,
        .payslip-sheet .brand-print * { color: #000; }
        .payslip-sheet .brand-print .text-neutral-600 { color: #525252; }
        .payslip-sheet * {
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }

        .payslip-sheet[lang="ta"] { font-family: 'Noto Sans Tamil', 'Latha', 'Nirmala UI', sans-serif; }
        .payslip-sheet[lang="ta"] * { letter-spacing: normal !important; text-transform: none !important; }

        @media print {
          body > *:not(.payslip-portal) { display: none !important; }
          .payslip-portal { position: static !important; background: none !important; padding: 0 !important; overflow: visible !important; display: block !important; }
          .no-print { display: none !important; }
          .payslip-sheet { box-shadow: none !important; margin: 0 !important; max-width: none !important; padding: 0 !important; break-after: page; page-break-after: always; break-inside: avoid; }
          .payslip-sheet:last-of-type { break-after: auto; page-break-after: auto; }
          @page { size: A4; margin: 14mm; }
        }
      `}</style>

      <div className="no-print mx-auto mb-3 flex max-w-[800px] flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium text-white">
          {count === 1 ? t.slipOne : t.slipMany(count)}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          {/* English / Tamil switch */}
          <div
            role="group"
            aria-label={t.language}
            className="flex overflow-hidden rounded-md border border-white/40 bg-white/10"
          >
            {(["en", "ta"] as const).map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => choose(l)}
                aria-pressed={current === l}
                className={`px-3 py-1.5 text-sm font-medium transition-colors ${
                  current === l ? "bg-white text-black" : "text-white hover:bg-white/20"
                }`}
              >
                {l === "en" ? "English" : "தமிழ்"}
              </button>
            ))}
          </div>
          <Button onClick={() => window.print()}>
            <Printer />
            {t.print}
          </Button>
          <Button variant="outline" onClick={onClose}>
            <X />
            {t.close}
          </Button>
        </div>
      </div>

      {slips.map((s, i) => (
        <Sheet key={`${s.name}-${i}`} s={s} lang={current} />
      ))}
      {weekly.map((s, i) => (
        <WeeklySheet key={`w-${s.name}-${s.week}-${i}`} s={s} lang={current} />
      ))}
      {weeklyRanges.map((s, i) => (
        <WeeklyRangeSheet
          key={`wr-${s.name}-${s.startDate}-${s.endDate}-${i}`}
          s={s}
          lang={current}
        />
      ))}
    </div>,
    document.body,
  );
}
