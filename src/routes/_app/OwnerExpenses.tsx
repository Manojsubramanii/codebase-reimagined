// src/routes/_app/OwnerExpenses.tsx

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Download } from "lucide-react";
import {
  EXPENSE_CATEGORIES,
  getExpenses,
  type Expense,
  type ExpenseCategory,
} from "@/services/expenseService";

export const Route = createFileRoute("/_app/OwnerExpenses")({
  component: OwnerExpensesPage,
});

type Lang = "ta" | "en";
type Range = "7d" | "month" | "all";

function OwnerExpensesPage() {
  const [lang, setLang] = useState<Lang>("en");

  useEffect(() => {
    const saved = localStorage.getItem("lang");
    if (saved === "ta" || saved === "en") setLang(saved);
  }, []);

  return (
    <div className="mx-auto w-full max-w-4xl px-3 pb-8 sm:px-5 lg:px-6">
      <OwnerExpenses lang={lang} />
    </div>
  );
}

/* ------------------------------------------------ */
/* TRANSLATIONS                                     */
/* ------------------------------------------------ */

const TXT = {
  en: {
    title: "Expense Dashboard",
    subtitle: "Monitor and analyze your expenses",
    loading: "Loading expenses...",
    failed: "Could not load expenses. Please try again.",
    empty: "No expenses in this period.",
    r7: "7 Days",
    rMonth: "This Month",
    rAll: "All Time",
    total: "Total Spent",
    entries: (n: number) => `${n} entries`,
    records: (n: number) => `${n} expense records`,
    vsWeek: "vs previous 7 days",
    vsMonth: "vs same days last month",
    noPrev: "No earlier data to compare",
    same: "No change",
    newLabel: "New",
    topCat: "Top Category",
    biggest: "Biggest Expense",
    busiest: "Busiest Day",
    avg: "Daily Average",
    projected: "Projected Month-End",
    projectedSub: "at current daily pace",
    topPaid: "Most Paid To",
    byCategory: "Where the money went",
    tapHint: "Select a category to see its notes and amounts.",
    allCats: "All Categories",
    trend: "Spending Trend",
    trendHint: "Tap or hover the chart to see daily spending.",
    average: "Average",
    noSpend: "No spending",
    byAccount: "Payment Breakdown",
    byAccountHint: "Expense distribution by payment method",
    pctOfTotal: (p: number) => `${p}% of total`,
    cash: "Cash",
    gpayCard: "GPay / Card",
    detail: (c: string) => `${c} — Expense Details`,
    clear: "Clear",
    share: (p: number) => `${p}%`,
    spending: "Spending",
    insights: "Expense Insights",

    // new: weekday, paid-to, top expenses
    weekday: "Spending by weekday",
    weekdayHint: "Which days of the week cost the most.",
    weekdays: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
    paidToTitle: "Paid to",
    paidToHint: "Total paid to each person or vendor.",
    topExpenses: "Top 5 expenses",

    // new: compare months
    compareTitle: "Compare Months",
    compareHint: "Pick two or three months to see what changed.",
    month1: "Month 1",
    month2: "Month 2",
    month3: "Month 3 (optional)",
    none: "— None —",
    metric: "Metric",
    change: "Change",
    sameMonth: "Please pick different months.",
    cumulative: "Cumulative spending by day",
    catCompare: "Category comparison",
    dayLabel: "Day",

    // new: PDF
    exportPdf: "Export PDF",
    reportTitle: "Expense Report",
    periodLabel: "Period",
    generatedOn: "Generated on",
    summary: "Summary",
    categoryCol: "Category",
    entriesCol: "Entries",
    amountCol: "Amount",
    shareCol: "Share",
    dateCol: "Date",
    paidToCol: "Paid to",
    noteCol: "Note",
    accountCol: "Account",
    grandTotal: "Total",
    allRecords: "All expense records",
  },
  ta: {
    title: "செலவு டாஷ்போர்டு",
    subtitle: "உங்கள் செலவுகளைக் கண்காணிக்கவும்",
    loading: "செலவுகள் ஏற்றப்படுகின்றன...",
    failed: "செலவுகளை ஏற்ற முடியவில்லை. மீண்டும் முயற்சிக்கவும்.",
    empty: "இந்தக் காலத்தில் செலவுகள் இல்லை.",
    r7: "7 நாட்கள்",
    rMonth: "இந்த மாதம்",
    rAll: "அனைத்தும்",
    total: "மொத்த செலவு",
    entries: (n: number) => `${n} பதிவுகள்`,
    records: (n: number) => `${n} செலவு பதிவுகள்`,
    vsWeek: "முந்தைய 7 நாட்களுடன் ஒப்பிடுகையில்",
    vsMonth: "கடந்த மாத அதே நாட்களுடன் ஒப்பிடுகையில்",
    noPrev: "ஒப்பிட முந்தைய தரவு இல்லை",
    same: "மாற்றம் இல்லை",
    newLabel: "புதிது",
    topCat: "அதிக செலவு வகை",
    biggest: "மிகப்பெரிய செலவு",
    busiest: "அதிக செலவு நாள்",
    avg: "தினசரி சராசரி",
    projected: "மாத இறுதி மதிப்பீடு",
    projectedSub: "தற்போதைய தினசரி வேகத்தில்",
    topPaid: "அதிகம் வழங்கப்பட்டவர்",
    byCategory: "பணம் எங்கே சென்றது",
    tapHint: "குறிப்புகள் மற்றும் தொகைகளைப் பார்க்க ஒரு வகையைத் தேர்ந்தெடுக்கவும்.",
    allCats: "அனைத்து வகைகள்",
    trend: "செலவு போக்கு",
    trendHint: "தினசரி செலவைப் பார்க்க வரைபடத்தைத் தொடவும்.",
    average: "சராசரி",
    noSpend: "செலவு இல்லை",
    byAccount: "கட்டண விவரம்",
    byAccountHint: "கட்டண முறை வாரியான செலவு பகிர்வு",
    pctOfTotal: (p: number) => `மொத்தத்தில் ${p}%`,
    cash: "ரொக்கம்",
    gpayCard: "GPay / கார்டு",
    detail: (c: string) => `${c} — செலவு விவரங்கள்`,
    clear: "நீக்கு",
    share: (p: number) => `${p}%`,
    spending: "செலவு",
    insights: "செலவு விவரங்கள்",

    weekday: "வார நாள் வாரியான செலவு",
    weekdayHint: "வாரத்தின் எந்த நாட்களில் அதிகம் செலவாகிறது.",
    weekdays: ["திங்", "செவ்", "புத", "வியா", "வெள்", "சனி", "ஞாயி"],
    paidToTitle: "யாருக்கு வழங்கப்பட்டது",
    paidToHint: "ஒவ்வொரு நபர் / விற்பனையாளருக்கு வழங்கிய மொத்தம்.",
    topExpenses: "முதல் 5 பெரிய செலவுகள்",

    compareTitle: "மாதங்களை ஒப்பிடுக",
    compareHint: "மாற்றங்களைப் பார்க்க இரண்டு அல்லது மூன்று மாதங்களைத் தேர்ந்தெடுக்கவும்.",
    month1: "மாதம் 1",
    month2: "மாதம் 2",
    month3: "மாதம் 3 (விருப்பம்)",
    none: "— எதுவும் வேண்டாம் —",
    metric: "அளவீடு",
    change: "மாற்றம்",
    sameMonth: "வெவ்வேறு மாதங்களைத் தேர்ந்தெடுக்கவும்.",
    cumulative: "நாள் வாரியான கூட்டு செலவு",
    catCompare: "வகை வாரியான ஒப்பீடு",
    dayLabel: "நாள்",

    exportPdf: "PDF ஏற்றுமதி",
    reportTitle: "செலவு அறிக்கை",
    periodLabel: "காலம்",
    generatedOn: "உருவாக்கிய தேதி",
    summary: "சுருக்கம்",
    categoryCol: "வகை",
    entriesCol: "பதிவுகள்",
    amountCol: "தொகை",
    shareCol: "பங்கு",
    dateCol: "தேதி",
    paidToCol: "யாருக்கு",
    noteCol: "குறிப்பு",
    accountCol: "கணக்கு",
    grandTotal: "மொத்தம்",
    allRecords: "அனைத்து செலவு பதிவுகள்",
  },
} as const;

/* ------------------------------------------------ */
/* HELPERS                                          */
/* ------------------------------------------------ */

const inr = (n: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(n);

function iso(d: Date) {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

function fromISO(s: string) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y!, (m ?? 1) - 1, d ?? 1);
}

// "2026-11" style key for a month
function monthKeyOf(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function daysIn(key: string) {
  const [y, m] = key.split("-").map(Number);
  return new Date(y!, m!, 0).getDate();
}

function prevMonthKey(d: Date) {
  return monthKeyOf(new Date(d.getFullYear(), d.getMonth() - 1, 1));
}

/* Everything we need to know about one month, for the comparison */
function summarize(all: Expense[], key: string) {
  const now = new Date();
  const dim = daysIn(key);
  // For the current month only count days that have happened so far
  const lastDay = key === monthKeyOf(now) ? now.getDate() : dim;

  const rows = all.filter((e) => e.date.startsWith(key));
  const total = rows.reduce((s, e) => s + e.amount, 0);
  const cash = rows.filter((e) => e.account === "cash").reduce((s, e) => s + e.amount, 0);

  const perDay: number[] = new Array(dim).fill(0);
  const cat = new Map<string, number>();
  let biggest = 0;

  rows.forEach((e) => {
    const day = Number(e.date.slice(8, 10));
    if (day >= 1 && day <= dim) perDay[day - 1] = (perDay[day - 1] ?? 0) + e.amount;
    cat.set(e.category, (cat.get(e.category) ?? 0) + e.amount);
    if (e.amount > biggest) biggest = e.amount;
  });

  const cum: number[] = [];
  let run = 0;
  for (let i = 0; i < lastDay; i++) {
    run += perDay[i] ?? 0;
    cum.push(run);
  }

  return {
    key,
    dim,
    count: rows.length,
    total,
    cash,
    gpay: total - cash,
    avg: total / Math.max(1, lastDay),
    biggest,
    cat,
    cum,
  };
}

/* "▲ 12%" / "▼ 8%" — more spending is shown in red, less in green */
function Delta({
  a,
  b,
  t,
}: {
  a: number;
  b: number;
  t: { newLabel: string; same: string };
}) {
  if (a <= 0 && b <= 0) return <span className="text-[#8A7A63]">—</span>;
  if (a <= 0) return <span className="font-semibold text-[#A63D40]">{t.newLabel}</span>;
  const pct = Math.round(((b - a) / a) * 100);
  if (pct === 0) return <span className="text-[#8A7A63]">{t.same}</span>;
  const up = pct > 0;
  return (
    <span className={`font-semibold ${up ? "text-[#A63D40]" : "text-[#2F6F5E]"}`}>
      {up ? "▲" : "▼"} {Math.abs(pct)}%
    </span>
  );
}

/* ------------------------------------------------ */
/* COLORS                                           */
/* ------------------------------------------------ */

const CAT_COLOR: Record<string, string> = {
  raw_material: "#510A06",
  repair: "#C2410C",
  transport: "#2F6F5E",
  fuel: "#B7791F",
  electricity: "#3B6EA5",
  rent: "#8E5572",
  food: "#7C9A3C",
  packing: "#A63D40",
  maintenance: "#5B6B7A",
  computer: "#6B4E9B",
  others: "#C2A181",
};

const colorOf = (k: string) => CAT_COLOR[k] ?? "#C2A181";

const CASH = "#510A06";
const GPAY = "#C2A181";

// Month 1 is the lighter colour, Month 2 the darker one
const M1 = "#C2A181";
const M2 = "#510A06";
const M3 = "#3B6EA5";
const CMP_COLORS = [M1, M2, M3];

const CARD =
  "rounded-xl border border-[#E8DCC8] bg-white p-4 shadow-sm sm:p-5";

/* ------------------------------------------------ */
/* DONUT CHART                                      */
/* ------------------------------------------------ */

function Donut({
  slices,
  total,
  activeKey,
  onPick,
  centerTop,
  centerBottom,
  ready,
  size = 180,
}: {
  slices: { key: string; value: number; color: string }[];
  total: number;
  activeKey: string | null;
  onPick?: (k: string) => void;
  centerTop: string;
  centerBottom: string;
  ready: boolean;
  size?: number;
}) {
  const r = 70;
  const C = 2 * Math.PI * r;
  const gap = slices.length > 1 ? 2.5 : 0;
  let acc = 0;

  return (
    <svg
      viewBox="0 0 200 200"
      width={size}
      height={size}
      className="mx-auto block max-w-full"
      role="img"
    >
      <circle
        cx="100"
        cy="100"
        r={r}
        fill="none"
        stroke="#EDE2CE"
        strokeWidth={22}
      />

      <g transform="rotate(-90 100 100)">
        {slices.map((s) => {
          const frac = total ? s.value / total : 0;
          const len = Math.max(0, frac * C - gap);
          const offset = -acc * C;

          acc += frac;

          const active = activeKey === s.key;
          const dim = activeKey !== null && !active;

          return (
            <circle
              key={s.key}
              cx="100"
              cy="100"
              r={r}
              fill="none"
              stroke={s.color}
              strokeWidth={active ? 28 : 22}
              strokeDasharray={`${ready ? len : 0} ${C}`}
              strokeDashoffset={offset}
              opacity={dim ? 0.35 : 1}
              style={{
                transition:
                  "stroke-dasharray .8s ease, stroke-width .2s, opacity .2s",
                cursor: onPick ? "pointer" : "default",
              }}
              onClick={onPick ? () => onPick(s.key) : undefined}
            />
          );
        })}
      </g>

      <text
        x="100"
        y="96"
        textAnchor="middle"
        fontSize="11"
        fill="#8A7A63"
      >
        {centerTop}
      </text>

      <text
        x="100"
        y="118"
        textAnchor="middle"
        fontSize="18"
        fontWeight="700"
        fill="#510A06"
      >
        {centerBottom}
      </text>
    </svg>
  );
}

/* ------------------------------------------------ */
/* MAIN DASHBOARD                                   */
/* ------------------------------------------------ */

function OwnerExpenses({ lang }: { lang: Lang }) {
  const t = TXT[lang];
  const locale = lang === "ta" ? "ta-IN" : "en-IN";

  const [all, setAll] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const [range, setRange] = useState<Range>("month");
  const [picked, setPicked] = useState<ExpenseCategory | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [ready, setReady] = useState(false);

  // Month comparison: Month 1 = last month, Month 2 = this month by default
  const [m1, setM1] = useState(() => prevMonthKey(new Date()));
  const [m2, setM2] = useState(() => monthKeyOf(new Date()));
  // Month 3 is optional: "" means not used
  const [m3, setM3] = useState("");

  const svgRef = useRef<SVGSVGElement>(null);

  /* FETCH EXPENSES */

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const rows = await getExpenses(2000);
        if (!cancelled) setAll(rows);
      } catch (err) {
        console.error("owner expenses load error:", err);
        if (!cancelled) setFailed(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  /* CHART ANIMATION */

  useEffect(() => {
    if (loading) return;

    const id = window.requestAnimationFrame(() => setReady(true));

    return () => window.cancelAnimationFrame(id);
  }, [loading]);

  const catLabel = (k: string) => {
    const c = EXPENSE_CATEGORIES.find((x) => x.key === k);
    return c ? c[lang] : k;
  };

  const fmtDay = (s: string) =>
    fromISO(s).toLocaleDateString(locale, {
      day: "numeric",
      month: "short",
    });

  const fmtFull = (s: string) =>
    fromISO(s).toLocaleDateString(locale, {
      day: "numeric",
      month: "short",
      year: "numeric",
    });

  const monthLabel = (key: string) => {
    const [y, m] = key.split("-").map(Number);
    return new Date(y!, (m ?? 1) - 1, 1).toLocaleDateString(locale, {
      month: "long",
      year: "numeric",
    });
  };

  /* DATE FILTERING */

  const { rows, prevTotal, hasPrev } = useMemo(() => {
    const now = new Date();
    const today = iso(now);

    if (range === "7d") {
      const a = new Date(now);
      a.setDate(a.getDate() - 6);

      const pb = new Date(now);
      pb.setDate(pb.getDate() - 7);

      const pa = new Date(now);
      pa.setDate(pa.getDate() - 13);

      return {
        rows: all.filter(
          (e) => e.date >= iso(a) && e.date <= today
        ),
        prevTotal: all
          .filter((e) => e.date >= iso(pa) && e.date <= iso(pb))
          .reduce((s, e) => s + e.amount, 0),
        hasPrev: true,
      };
    }

    if (range === "month") {
      const from = iso(
        new Date(now.getFullYear(), now.getMonth(), 1)
      );

      const pFrom = iso(
        new Date(now.getFullYear(), now.getMonth() - 1, 1)
      );

      const lastDayPrev = new Date(
        now.getFullYear(),
        now.getMonth(),
        0
      ).getDate();

      const pTo = iso(
        new Date(
          now.getFullYear(),
          now.getMonth() - 1,
          Math.min(now.getDate(), lastDayPrev)
        )
      );

      return {
        rows: all.filter(
          (e) => e.date >= from && e.date <= today
        ),
        prevTotal: all
          .filter((e) => e.date >= pFrom && e.date <= pTo)
          .reduce((s, e) => s + e.amount, 0),
        hasPrev: true,
      };
    }

    return {
      rows: all,
      prevTotal: 0,
      hasPrev: false,
    };
  }, [all, range]);

  /* TOTALS */

  const total = useMemo(
    () => rows.reduce((s, e) => s + e.amount, 0),
    [rows]
  );

  const cashTotal = useMemo(
    () =>
      rows
        .filter((e) => e.account === "cash")
        .reduce((s, e) => s + e.amount, 0),
    [rows]
  );

  const gpayTotal = total - cashTotal;

  /* CATEGORY TOTALS */

  const byCategory = useMemo(() => {
    const m = new Map<string, number>();

    rows.forEach((e) => {
      m.set(e.category, (m.get(e.category) ?? 0) + e.amount);
    });

    return [...m.entries()]
      .map(([key, value]) => ({
        key,
        value,
        color: colorOf(key),
      }))
      .sort((a, b) => b.value - a.value);
  }, [rows]);

  /* DAILY TREND */

  const perDay = useMemo(() => {
    const m = new Map<string, number>();

    rows.forEach((e) => {
      m.set(e.date, (m.get(e.date) ?? 0) + e.amount);
    });

    const now = new Date();
    const days: { date: string; value: number }[] = [];

    if (range === "7d") {
      for (let i = 6; i >= 0; i--) {
        const d = new Date(now);
        d.setDate(d.getDate() - i);

        days.push({
          date: iso(d),
          value: m.get(iso(d)) ?? 0,
        });
      }
    } else if (range === "month") {
      for (let day = 1; day <= now.getDate(); day++) {
        const d = iso(
          new Date(now.getFullYear(), now.getMonth(), day)
        );

        days.push({
          date: d,
          value: m.get(d) ?? 0,
        });
      }
    } else {
      [...m.entries()]
        .sort((a, b) => a[0].localeCompare(b[0]))
        .slice(-30)
        .forEach(([date, value]) => days.push({ date, value }));
    }

    return days;
  }, [rows, range]);

  const daysCount = Math.max(1, perDay.length);
  const dayAvg = total / daysCount;

  const busiest = perDay.reduce<{
    date: string;
    value: number;
  } | null>(
    (b, d) => (d.value > (b?.value ?? 0) ? d : b),
    null
  );

  const biggest = rows.reduce<Expense | null>(
    (b, e) => (e.amount > (b?.amount ?? 0) ? e : b),
    null
  );

  /* CATEGORY DETAILS */

  const detail = useMemo(
    () => (picked ? rows.filter((e) => e.category === picked) : []),
    [rows, picked]
  );

  const detailTotal = detail.reduce(
    (s, e) => s + e.amount,
    0
  );

  /* WEEKDAY PATTERN (Mon..Sun) */

  const weekdayTotals = useMemo(() => {
    const arr = [0, 0, 0, 0, 0, 0, 0];
    rows.forEach((e) => {
      const g = (fromISO(e.date).getDay() + 6) % 7; // Monday = 0
      arr[g] = (arr[g] ?? 0) + e.amount;
    });
    return arr;
  }, [rows]);

  /* WHO WAS PAID */

  const paidToList = useMemo(() => {
    const m = new Map<string, { name: string; total: number; count: number }>();
    rows.forEach((e) => {
      const name = (e.paidTo ?? "").trim();
      if (!name) return;
      const k = name.toLowerCase();
      const cur = m.get(k) ?? { name, total: 0, count: 0 };
      cur.total += e.amount;
      cur.count += 1;
      m.set(k, cur);
    });
    return [...m.values()].sort((a, b) => b.total - a.total);
  }, [rows]);

  /* TOP 5 EXPENSES */

  const topExpenses = useMemo(
    () => [...rows].sort((a, b) => b.amount - a.amount).slice(0, 5),
    [rows]
  );

  /* MONTH COMPARISON */

  const monthOptions = useMemo(() => {
    const s = new Set<string>();
    all.forEach((e) => {
      const k = e.date.slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(k)) s.add(k);
    });
    s.add(monthKeyOf(new Date()));
    s.add(m1);
    s.add(m2);
    if (m3) s.add(m3);
    return [...s].sort().reverse();
  }, [all, m1, m2, m3]);

  const sA = useMemo(() => summarize(all, m1), [all, m1]);
  const sB = useMemo(() => summarize(all, m2), [all, m2]);
  const sC = useMemo(() => (m3 ? summarize(all, m3) : null), [all, m3]);

  // The months being compared: two, or three when Month 3 is chosen
  const cmpList = sC ? [sA, sB, sC] : [sA, sB];

  const cmpCats = useMemo(() => {
    const list = sC ? [sA, sB, sC] : [sA, sB];
    const keys = new Set<string>();
    list.forEach((x) => x.cat.forEach((_v, k) => keys.add(k)));
    return [...keys]
      .map((key) => ({
        key,
        vals: list.map((x) => x.cat.get(key) ?? 0),
      }))
      .sort((x, y) => Math.max(...y.vals) - Math.max(...x.vals));
  }, [sA, sB, sC]);

  // True when the same month was picked twice
  const sameMonth = m1 === m2 || (m3 !== "" && (m3 === m1 || m3 === m2));

  /* LOADING AND ERROR */

  if (loading) {
    return (
      <div className="mt-5 rounded-xl border border-dashed border-[#E3D5BE] bg-white p-8 text-center text-sm text-[#8A7A63]">
        {t.loading}
      </div>
    );
  }

  if (failed) {
    return (
      <div className="mt-5 rounded-xl border border-red-100 bg-red-50 p-4 text-sm text-red-600">
        {t.failed}
      </div>
    );
  }

  /* COMPARISON (vs previous period) */

  let deltaNode: ReactNode = null;

  if (hasPrev) {
    if (prevTotal <= 0) {
      deltaNode = (
        <span className="text-[11px] text-[#E8DCC8]">
          {t.noPrev}
        </span>
      );
    } else {
      const pct = Math.round(
        ((total - prevTotal) / prevTotal) * 100
      );

      deltaNode =
        pct === 0 ? (
          <span className="text-[11px] text-[#E8DCC8]">
            {t.same}
          </span>
        ) : (
          <span className="inline-flex flex-wrap items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white">
            {pct > 0 ? "▲" : "▼"} {Math.abs(pct)}%
            <span className="font-normal opacity-80">
              {range === "7d" ? t.vsWeek : t.vsMonth}
            </span>
          </span>
        );
    }
  }

  /* CHART GEOMETRY */

  const W = 600;
  const H = 210;

  const pL = 10;
  const pR = 10;
  const pT = 14;
  const pB = 26;

  const n = perDay.length;

  const maxV = Math.max(1, ...perDay.map((d) => d.value));

  const xAt = (i: number) =>
    pL + (n <= 1 ? 0.5 : i / (n - 1)) * (W - pL - pR);

  const yAt = (v: number) =>
    pT + (1 - v / maxV) * (H - pT - pB);

  const linePath = perDay
    .map(
      (d, i) =>
        `${i === 0 ? "M" : "L"}${xAt(i)},${yAt(d.value)}`
    )
    .join(" ");

  const areaPath = n
    ? `${linePath} L${xAt(n - 1)},${H - pB} L${xAt(0)},${H - pB} Z`
    : "";

  const labelEvery = Math.max(1, Math.ceil(n / 7));

  function onMove(clientX: number) {
    const el = svgRef.current;

    if (!el || n === 0) return;

    const rect = el.getBoundingClientRect();

    const x = ((clientX - rect.left) / rect.width) * W;
    const frac = (x - pL) / (W - pL - pR);

    const idx = Math.round(frac * Math.max(0, n - 1));

    setHover(Math.min(n - 1, Math.max(0, idx)));
  }

  const hoverDay = hover !== null ? perDay[hover] : null;
  const activeColor = picked ? colorOf(picked) : "#510A06";

  /* COMPARE-MONTHS CHART GEOMETRY (cumulative lines) */

  const CH = 220;
  const cn = Math.max(...cmpList.map((x) => x.dim));
  const cMax = Math.max(1, ...cmpList.flatMap((x) => x.cum));

  const cx = (i: number) =>
    pL + (cn <= 1 ? 0.5 : i / (cn - 1)) * (W - pL - pR);
  const cy = (v: number) => pT + (1 - v / cMax) * (CH - pT - pB);
  const cumPath = (arr: number[]) =>
    arr.map((v, i) => `${i === 0 ? "M" : "L"}${cx(i)},${cy(v)}`).join(" ");

  const cumLabelEvery = 5;

  /* EXTRA INSIGHT VALUES */

  const todayNow = new Date();
  const projected =
    range === "month"
      ? (total / Math.max(1, todayNow.getDate())) *
        daysIn(monthKeyOf(todayNow))
      : null;

  const weekdayMax = Math.max(1, ...weekdayTotals);

  const rangeLabel =
    range === "7d"
      ? t.r7
      : range === "month"
        ? monthLabel(monthKeyOf(todayNow))
        : t.rAll;

  function exportPdf() {
    // Uses the browser's "Save as PDF". The file name comes from the page title.
    const prev = document.title;
    document.title = `Expense-Report-${iso(new Date())}`;
    window.print();
    window.setTimeout(() => {
      document.title = prev;
    }, 800);
  }

  const insightCards: {
    label: string;
    value: string;
    sub: string;
    color: string | undefined;
  }[] = [
    {
      label: t.topCat,
      value: byCategory[0] ? catLabel(byCategory[0].key) : "—",
      sub: byCategory[0] ? inr(byCategory[0].value) : "",
      color: byCategory[0]?.color,
    },
    {
      label: t.biggest,
      value: biggest ? inr(biggest.amount) : "—",
      sub: biggest
        ? biggest.paidTo || biggest.note || catLabel(biggest.category)
        : "",
      color: biggest ? colorOf(biggest.category) : undefined,
    },
    {
      label: t.busiest,
      value: busiest && busiest.value > 0 ? fmtDay(busiest.date) : "—",
      sub: busiest && busiest.value > 0 ? inr(busiest.value) : "",
      color: "#510A06",
    },
    {
      label: t.avg,
      value: inr(Math.round(dayAvg)),
      sub: "",
      color: "#C2A181",
    },
  ];

  if (projected !== null) {
    insightCards.push({
      label: t.projected,
      value: inr(Math.round(projected)),
      sub: t.projectedSub,
      color: "#B7791F",
    });
  }

  if (paidToList[0]) {
    insightCards.push({
      label: t.topPaid,
      value: paidToList[0].name,
      sub: inr(paidToList[0].total),
      color: "#3B6EA5",
    });
  }

  const th = "border border-[#999] bg-[#eee] px-2 py-1 text-left font-semibold";
  const td = "border border-[#999] px-2 py-1 align-top";
  const tdR = "border border-[#999] px-2 py-1 text-right align-top";

  /* ------------------------------------------------ */
  /* UI                                               */
  /* ------------------------------------------------ */

  return (
    <>
      {/* Print rules: only the report (#oe-print) is shown when printing / saving as PDF */}
      <style>{`
        @media print {
          @page { size: A4; margin: 12mm; }
          body * { visibility: hidden !important; }
          #oe-print, #oe-print * { visibility: visible !important; }
          #oe-print {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          #oe-print tr { page-break-inside: avoid; }
        }
      `}</style>

      {/* ================= SCREEN VIEW ================= */}
      <div className="space-y-4 pb-6 print:hidden">

        {/* HEADER */}

        <header className="flex flex-wrap items-center justify-between gap-2 pt-4">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-[#510A06] sm:text-2xl">
              {t.title}
            </h2>
            <p className="mt-1 text-xs text-[#8A7A63] sm:text-sm">
              {t.subtitle}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <span className="rounded-full border border-[#E8DCC8] bg-white px-3 py-1.5 text-[11px] font-medium text-[#8A7A63] sm:text-xs">
              {t.entries(rows.length)}
            </span>

            <button
              type="button"
              onClick={exportPdf}
              disabled={rows.length === 0}
              className="flex items-center gap-1.5 rounded-lg bg-[#510A06] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[#6B1109] disabled:opacity-50 sm:text-sm"
            >
              <Download className="size-4" />
              {t.exportPdf}
            </button>
          </div>
        </header>

        {/* PERIOD SELECTOR */}

        <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-[#E8DCC8] bg-[#F5EBDA] p-1">
          {(
            [
              ["7d", t.r7],
              ["month", t.rMonth],
              ["all", t.rAll],
            ] as [Range, string][]
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => {
                setRange(k);
                setPicked(null);
                setHover(null);
              }}
              className={`min-h-10 rounded-lg px-1.5 text-xs font-semibold transition sm:text-sm ${
                range === k
                  ? "bg-[#510A06] text-white shadow-sm"
                  : "text-[#645B47] hover:bg-white"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {rows.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#E3D5BE] bg-white p-9 text-center text-sm text-[#8A7A63]">
            {t.empty}
          </div>
        ) : (
          <>
            {/* TOTAL EXPENSE */}

            <section className="relative overflow-hidden rounded-xl bg-[#510A06] p-4 text-[#FBF4E6] shadow-sm sm:p-5">
              <div className="relative z-10">
                <p className="text-xs font-medium text-[#E8DCC8]">
                  {t.total}
                </p>

                <h1 className="mt-2 break-words text-3xl font-bold tracking-tight sm:text-4xl">
                  {inr(total)}
                </h1>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-white/10 px-3 py-1 text-[11px]">
                    {t.entries(rows.length)}
                  </span>
                  {deltaNode}
                </div>
              </div>

              <div className="pointer-events-none absolute -right-12 -top-16 h-48 w-48 rounded-full border-[28px] border-white/[0.06]" />
            </section>

            {/* INSIGHTS */}

            <section>
              <h3 className="mb-2.5 text-sm font-bold text-[#510A06] sm:text-base">
                {t.insights}
              </h3>

              <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-3">
                {insightCards.map((s) => (
                  <div
                    key={s.label}
                    className="min-w-0 rounded-xl border border-[#E8DCC8] bg-white p-3 shadow-sm"
                  >
                    <div
                      className="mb-2 h-1 w-8 rounded-full"
                      style={{
                        backgroundColor: s.color ?? "#E8DCC8",
                      }}
                    />

                    <p className="text-[11px] font-medium text-[#8A7A63] sm:text-xs">
                      {s.label}
                    </p>

                    <p className="mt-1.5 truncate text-sm font-bold text-[#510A06] sm:text-base">
                      {s.value}
                    </p>

                    {s.sub && (
                      <p className="mt-1 truncate text-[11px] text-[#8A7A63] sm:text-xs">
                        {s.sub}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </section>

            {/* ANALYTICS GRID */}

            <div className="grid grid-cols-1 items-start gap-3 md:grid-cols-2">

              {/* CATEGORY BREAKDOWN */}

              <section className={CARD}>
                <div>
                  <h3 className="text-sm font-bold text-[#510A06] sm:text-base">
                    {t.byCategory}
                  </h3>
                  <p className="mt-1 text-[11px] text-[#8A7A63] sm:text-xs">
                    {t.tapHint}
                  </p>
                </div>

                <div className="flex justify-center py-3">
                  <Donut
                    slices={byCategory}
                    total={total}
                    activeKey={picked}
                    onPick={(k) =>
                      setPicked(
                        picked === k ? null : (k as ExpenseCategory)
                      )
                    }
                    centerTop={picked ? catLabel(picked) : t.allCats}
                    centerBottom={inr(picked ? detailTotal : total)}
                    ready={ready}
                    size={180}
                  />
                </div>

                <div className="space-y-1.5">
                  {byCategory.map((c) => {
                    const active = picked === c.key;
                    const pct = total
                      ? Math.round((c.value / total) * 100)
                      : 0;

                    return (
                      <button
                        key={c.key}
                        type="button"
                        onClick={() =>
                          setPicked(
                            active ? null : (c.key as ExpenseCategory)
                          )
                        }
                        className={`w-full rounded-lg p-2 text-left transition ${
                          active
                            ? "bg-[#F5EBDA]"
                            : "hover:bg-[#F5EBDA]/60"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-sm"
                              style={{ background: c.color }}
                            />

                            <span className="truncate text-xs font-medium text-[#645B47]">
                              {catLabel(c.key)}
                            </span>

                            <span className="shrink-0 text-[10px] text-[#8A7A63]">
                              {t.share(pct)}
                            </span>
                          </div>

                          <span className="shrink-0 text-xs font-semibold text-[#510A06]">
                            {inr(c.value)}
                          </span>
                        </div>

                        <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-[#EDE2CE]">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: ready ? `${pct}%` : "0%",
                              background: c.color,
                              transition: "width .8s ease",
                            }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* PAYMENT BREAKDOWN */}

              <section className={CARD}>
                <h3 className="text-sm font-bold text-[#510A06] sm:text-base">
                  {t.byAccount}
                </h3>

                <p className="mt-1 text-[11px] text-[#8A7A63] sm:text-xs">
                  {t.byAccountHint}
                </p>

                <div className="flex flex-col items-center gap-4 py-5 sm:flex-row sm:justify-around">
                  <Donut
                    slices={[
                      { key: "cash", value: cashTotal, color: CASH },
                      { key: "gpay", value: gpayTotal, color: GPAY },
                    ]}
                    total={total}
                    activeKey={null}
                    centerTop={t.total}
                    centerBottom={inr(total)}
                    ready={ready}
                    size={160}
                  />

                  <div className="grid w-full grid-cols-2 gap-3 sm:w-auto sm:grid-cols-1 sm:gap-4">
                    {[
                      {
                        label: t.cash,
                        value: cashTotal,
                        color: CASH,
                      },
                      {
                        label: t.gpayCard,
                        value: gpayTotal,
                        color: GPAY,
                      },
                    ].map((a) => (
                      <div key={a.label} className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-sm"
                            style={{ background: a.color }}
                          />
                          <span className="truncate text-xs font-medium text-[#645B47]">
                            {a.label}
                          </span>
                        </div>

                        <p className="mt-1 text-base font-bold text-[#510A06] sm:text-lg">
                          {inr(a.value)}
                        </p>

                        <p className="text-[10px] text-[#8A7A63] sm:text-xs">
                          {t.pctOfTotal(
                            total ? Math.round((a.value / total) * 100) : 0
                          )}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            </div>

            {/* SELECTED CATEGORY DETAILS */}

            {picked && (
              <section
                className={CARD}
                style={{ borderTop: `3px solid ${activeColor}` }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-[#510A06] sm:text-base">
                      {t.detail(catLabel(picked))}
                    </h3>
                    <p className="mt-1 text-[11px] text-[#8A7A63]">
                      {t.records(detail.length)}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setPicked(null)}
                    className="rounded-lg border border-[#E8DCC8] px-3 py-1.5 text-xs font-medium text-[#8A7A63] hover:bg-[#F5EBDA]"
                  >
                    {t.clear}
                  </button>
                </div>

                <p className="my-3 text-xl font-bold text-[#510A06]">
                  {inr(detailTotal)}
                </p>

                <div className="divide-y divide-[#EDE2CE]">
                  {detail.map((e) => (
                    <div
                      key={e.id}
                      className="flex items-start justify-between gap-3 py-3"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-[#510A06] sm:text-sm">
                          {e.note || catLabel(e.category)}
                        </p>

                        {e.paidTo && (
                          <p className="mt-0.5 truncate text-[11px] text-[#645B47] sm:text-xs">
                            {t.paidToCol}: <b>{e.paidTo}</b>
                          </p>
                        )}

                        <p className="mt-1 text-[10px] text-[#8A7A63] sm:text-xs">
                          {fmtDay(e.date)} · {e.time}
                        </p>

                        <span className="mt-1.5 inline-block rounded-full bg-[#F5EBDA] px-2 py-1 text-[10px] text-[#645B47]">
                          {e.account === "cash" ? t.cash : t.gpayCard}
                        </span>
                      </div>

                      <p className="shrink-0 text-xs font-bold text-[#510A06] sm:text-sm">
                        {inr(e.amount)}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* SPENDING TREND */}

            <section className={CARD}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-[#510A06] sm:text-base">
                    {t.trend}
                  </h3>

                  <p className="mt-1 text-[11px] text-[#8A7A63] sm:text-xs">
                    {t.trendHint}
                  </p>
                </div>

                <div
                  className="min-w-24 rounded-lg bg-[#F5EBDA] px-3 py-1.5 text-right"
                  aria-live="polite"
                >
                  <p className="text-[10px] text-[#8A7A63] sm:text-xs">
                    {hoverDay ? fmtDay(hoverDay.date) : t.average}
                  </p>

                  <p className="mt-0.5 text-xs font-bold text-[#510A06] sm:text-sm">
                    {hoverDay
                      ? hoverDay.value > 0
                        ? inr(hoverDay.value)
                        : t.noSpend
                      : inr(Math.round(dayAvg))}
                  </p>
                </div>
              </div>

              <div className="mt-4 w-full overflow-hidden">
                <svg
                  ref={svgRef}
                  viewBox={`0 0 ${W} ${H}`}
                  className="h-auto w-full touch-pan-y select-none"
                  role="img"
                  aria-label={t.trend}
                  onPointerMove={(e) => onMove(e.clientX)}
                  onPointerDown={(e) => onMove(e.clientX)}
                  onPointerLeave={() => setHover(null)}
                >
                  <defs>
                    <linearGradient
                      id="oe-area"
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                    >
                      <stop
                        offset="0%"
                        stopColor="#510A06"
                        stopOpacity="0.22"
                      />
                      <stop
                        offset="100%"
                        stopColor="#510A06"
                        stopOpacity="0.01"
                      />
                    </linearGradient>
                  </defs>

                  {/* Grid */}

                  {[0, 0.5, 1].map((f) => (
                    <line
                      key={f}
                      x1={pL}
                      x2={W - pR}
                      y1={pT + f * (H - pT - pB)}
                      y2={pT + f * (H - pT - pB)}
                      stroke="#EDE2CE"
                      strokeDasharray="4 5"
                    />
                  ))}

                  {/* Average */}

                  <line
                    x1={pL}
                    x2={W - pR}
                    y1={yAt(dayAvg)}
                    y2={yAt(dayAvg)}
                    stroke="#C2A181"
                    strokeDasharray="5 5"
                  />

                  {/* Area */}

                  {n > 0 && (
                    <path d={areaPath} fill="url(#oe-area)" />
                  )}

                  {/* Trend line */}

                  {n > 0 && (
                    <path
                      d={linePath}
                      fill="none"
                      stroke="#510A06"
                      strokeWidth={2.5}
                      strokeLinejoin="round"
                      strokeLinecap="round"
                      pathLength={1}
                      strokeDasharray={1}
                      strokeDashoffset={ready ? 0 : 1}
                      style={{
                        transition: "stroke-dashoffset 1s ease",
                      }}
                    />
                  )}

                  {/* Dots */}

                  {n <= 14 &&
                    perDay.map((d, i) => (
                      <circle
                        key={d.date}
                        cx={xAt(i)}
                        cy={yAt(d.value)}
                        r={3}
                        fill="#510A06"
                      />
                    ))}

                  {/* Hover marker */}

                  {hover !== null && hoverDay && (
                    <g>
                      <line
                        x1={xAt(hover)}
                        x2={xAt(hover)}
                        y1={pT}
                        y2={H - pB}
                        stroke="#510A06"
                        strokeOpacity={0.3}
                        strokeDasharray="4 4"
                      />

                      <circle
                        cx={xAt(hover)}
                        cy={yAt(hoverDay.value)}
                        r={6}
                        fill="#FFFBF5"
                        stroke="#510A06"
                        strokeWidth={3}
                      />
                    </g>
                  )}

                  {/* Date labels */}

                  {perDay.map((d, i) =>
                    i % labelEvery === 0 ? (
                      <text
                        key={d.date}
                        x={xAt(i)}
                        y={H - 7}
                        textAnchor="middle"
                        fontSize={11}
                        fill="#8A7A63"
                      >
                        {d.date.slice(8)}
                      </text>
                    ) : null
                  )}
                </svg>
              </div>

              {/* LEGEND */}

              <div className="mt-2 flex flex-wrap items-center gap-4 text-[10px] text-[#8A7A63] sm:text-xs">
                <span className="flex items-center gap-1.5">
                  <span className="h-0.5 w-5 rounded bg-[#510A06]" />
                  {t.spending}
                </span>

                <span className="flex items-center gap-1.5">
                  <span className="h-0.5 w-5 border-t border-dashed border-[#C2A181]" />
                  {t.average}
                </span>
              </div>
            </section>

            {/* WEEKDAY PATTERN + PAID TO */}

            <div className="grid grid-cols-1 items-start gap-3 md:grid-cols-2">
              <section className={CARD}>
                <h3 className="text-sm font-bold text-[#510A06] sm:text-base">
                  {t.weekday}
                </h3>
                <p className="mt-1 text-[11px] text-[#8A7A63] sm:text-xs">
                  {t.weekdayHint}
                </p>

                <div className="mt-4 flex h-36 items-end gap-2">
                  {weekdayTotals.map((v, i) => {
                    const top = v === weekdayMax && v > 0;
                    return (
                      <div
                        key={i}
                        className="flex h-full min-w-0 flex-1 flex-col items-center justify-end"
                      >
                        <span className="mb-1 truncate text-[9px] font-semibold text-[#510A06]">
                          {v > 0 ? inr(v) : ""}
                        </span>
                        <div
                          className="w-full rounded-t-md"
                          style={{
                            height: ready ? `${Math.max(2, (v / weekdayMax) * 100)}%` : "0%",
                            background: top ? "#510A06" : "#C2A181",
                            transition: "height .8s ease",
                          }}
                        />
                        <span className="mt-1.5 text-[10px] text-[#8A7A63]">
                          {t.weekdays[i] ?? ""}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </section>

              {paidToList.length > 0 && (
                <section className={CARD}>
                  <h3 className="text-sm font-bold text-[#510A06] sm:text-base">
                    {t.paidToTitle}
                  </h3>
                  <p className="mt-1 text-[11px] text-[#8A7A63] sm:text-xs">
                    {t.paidToHint}
                  </p>

                  <div className="mt-3 space-y-2">
                    {paidToList.slice(0, 6).map((p) => {
                      const pct = total ? Math.round((p.total / total) * 100) : 0;
                      return (
                        <div key={p.name}>
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-xs font-medium text-[#645B47]">
                              {p.name}
                              <span className="ml-1.5 text-[10px] text-[#8A7A63]">
                                ×{p.count}
                              </span>
                            </span>
                            <span className="shrink-0 text-xs font-semibold text-[#510A06]">
                              {inr(p.total)}
                            </span>
                          </div>
                          <div className="mt-1 h-1 overflow-hidden rounded-full bg-[#EDE2CE]">
                            <div
                              className="h-full rounded-full bg-[#3B6EA5]"
                              style={{
                                width: ready ? `${pct}%` : "0%",
                                transition: "width .8s ease",
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}
            </div>

            {/* TOP 5 EXPENSES */}

            <section className={CARD}>
              <h3 className="text-sm font-bold text-[#510A06] sm:text-base">
                {t.topExpenses}
              </h3>

              <div className="mt-2 divide-y divide-[#EDE2CE]">
                {topExpenses.map((e, i) => (
                  <div key={e.id} className="flex items-start justify-between gap-3 py-2.5">
                    <div className="flex min-w-0 items-start gap-2.5">
                      <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-[#F5EBDA] text-[10px] font-bold text-[#510A06]">
                        {i + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-[#510A06] sm:text-sm">
                          {e.note || catLabel(e.category)}
                        </p>
                        <p className="mt-0.5 truncate text-[10px] text-[#8A7A63] sm:text-xs">
                          {catLabel(e.category)}
                          {e.paidTo ? ` · ${e.paidTo}` : ""} · {fmtDay(e.date)}
                        </p>
                      </div>
                    </div>
                    <p className="shrink-0 text-xs font-bold text-[#510A06] sm:text-sm">
                      {inr(e.amount)}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          </>
        )}

        {/* ================= COMPARE MONTHS ================= */}
        {/* Always visible: it uses all your data, not the period selector above. */}

        <section className={CARD}>
          <h3 className="text-sm font-bold text-[#510A06] sm:text-base">
            {t.compareTitle}
          </h3>
          <p className="mt-1 text-[11px] text-[#8A7A63] sm:text-xs">
            {t.compareHint}
          </p>

          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {(
              [
                [t.month1, m1, setM1, M1, false],
                [t.month2, m2, setM2, M2, false],
                [t.month3, m3, setM3, M3, true],
              ] as [string, string, (v: string) => void, string, boolean][]
            ).map(([label, value, setter, color, optional]) => (
              <div key={label}>
                <label className="mb-1 flex items-center gap-1.5 text-xs font-medium text-[#8A7A63]">
                  <span
                    className="h-2.5 w-2.5 rounded-sm"
                    style={{ background: color }}
                  />
                  {label}
                </label>
                <select
                  value={value}
                  onChange={(e) => setter(e.target.value)}
                  className="h-11 w-full rounded-lg border border-[#E3D5BE] bg-white px-3 text-sm outline-none focus:border-[#C2A181]"
                >
                  {optional && <option value="">{t.none}</option>}
                  {monthOptions.map((k) => (
                    <option key={k} value={k}>
                      {monthLabel(k)}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>

          {sameMonth ? (
            <p className="mt-4 rounded-lg bg-[#F5EBDA] p-3 text-sm text-[#645B47]">
              {t.sameMonth}
            </p>
          ) : (
            <>
              {/* Summary table */}

              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[420px] text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-[#E8DCC8] text-left text-[11px] text-[#8A7A63]">
                      <th className="py-2 pr-2 font-medium">{t.metric}</th>
                      {cmpList.map((x, i) => (
                        <th key={x.key} className="px-2 py-2 text-right font-medium">
                          <span className="inline-flex items-center gap-1">
                            <span
                              className="h-2 w-2 rounded-sm"
                              style={{ background: CMP_COLORS[i] }}
                            />
                            {monthLabel(x.key)}
                          </span>
                        </th>
                      ))}
                      {cmpList.slice(1).map((_x, i) => (
                        <th key={i} className="py-2 pl-2 text-right font-medium">
                          {cmpList.length === 2 ? t.change : `${i + 1}→${i + 2}`}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EDE2CE]">
                    {(
                      [
                        [t.total, cmpList.map((x) => x.total), true],
                        [t.avg, cmpList.map((x) => Math.round(x.avg)), true],
                        [t.cash, cmpList.map((x) => x.cash), true],
                        [t.gpayCard, cmpList.map((x) => x.gpay), true],
                        [t.biggest, cmpList.map((x) => x.biggest), true],
                        [t.entriesCol, cmpList.map((x) => x.count), false],
                      ] as [string, number[], boolean][]
                    ).map(([label, vals, money]) => (
                      <tr key={label}>
                        <td className="py-2 pr-2 font-medium text-[#645B47]">{label}</td>
                        {vals.map((v, i) => (
                          <td
                            key={i}
                            className={`px-2 py-2 text-right ${
                              i === vals.length - 1
                                ? "font-semibold text-[#510A06]"
                                : "text-[#645B47]"
                            }`}
                          >
                            {money ? inr(v) : v}
                          </td>
                        ))}
                        {vals.slice(1).map((v, i) => (
                          <td key={i} className="py-2 pl-2 text-right">
                            <Delta a={vals[i] ?? 0} b={v} t={t} />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Cumulative line chart */}

              <h4 className="mt-5 text-xs font-bold text-[#510A06] sm:text-sm">
                {t.cumulative}
              </h4>

              <div className="mt-2 w-full overflow-hidden">
                <svg
                  viewBox={`0 0 ${W} ${CH}`}
                  className="h-auto w-full"
                  role="img"
                  aria-label={t.cumulative}
                >
                  {[0, 0.5, 1].map((f) => (
                    <line
                      key={f}
                      x1={pL}
                      x2={W - pR}
                      y1={pT + f * (CH - pT - pB)}
                      y2={pT + f * (CH - pT - pB)}
                      stroke="#EDE2CE"
                      strokeDasharray="4 5"
                    />
                  ))}

                  <text x={pL + 2} y={pT - 3} fontSize={10} fill="#8A7A63">
                    {inr(cMax)}
                  </text>

                  {cmpList.map((x, i) =>
                    x.cum.length > 0 ? (
                      <g key={x.key}>
                        <path
                          d={cumPath(x.cum)}
                          fill="none"
                          stroke={CMP_COLORS[i]}
                          strokeWidth={2.5}
                          strokeLinejoin="round"
                          strokeLinecap="round"
                        />
                        <circle
                          cx={cx(x.cum.length - 1)}
                          cy={cy(x.cum[x.cum.length - 1] ?? 0)}
                          r={4}
                          fill={CMP_COLORS[i]}
                        />
                      </g>
                    ) : null
                  )}

                  {Array.from({ length: cn }, (_, i) =>
                    (i + 1) % cumLabelEvery === 0 || i === 0 ? (
                      <text
                        key={i}
                        x={cx(i)}
                        y={CH - 7}
                        textAnchor="middle"
                        fontSize={11}
                        fill="#8A7A63"
                      >
                        {i + 1}
                      </text>
                    ) : null
                  )}
                </svg>
              </div>

              <div className="mt-1 flex flex-wrap items-center gap-4 text-[10px] text-[#8A7A63] sm:text-xs">
                {cmpList.map((x, i) => (
                  <span key={x.key} className="flex items-center gap-1.5">
                    <span
                      className="h-0.5 w-5 rounded"
                      style={{ background: CMP_COLORS[i] }}
                    />
                    {monthLabel(x.key)}
                  </span>
                ))}
                <span>{t.dayLabel}</span>
              </div>

              {/* Category comparison */}

              <h4 className="mt-5 text-xs font-bold text-[#510A06] sm:text-sm">
                {t.catCompare}
              </h4>

              <div className="mt-2 space-y-3">
                {cmpCats.map((c) => {
                  const max = Math.max(1, ...cmpCats.flatMap((x) => x.vals));
                  return (
                    <div key={c.key}>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-sm"
                            style={{ background: colorOf(c.key) }}
                          />
                          <span className="truncate text-xs font-medium text-[#645B47]">
                            {catLabel(c.key)}
                          </span>
                        </div>
                        <span className="flex shrink-0 gap-2 text-xs">
                          {c.vals.slice(1).map((v, i) => (
                            <Delta key={i} a={c.vals[i] ?? 0} b={v} t={t} />
                          ))}
                        </span>
                      </div>

                      {c.vals.map((v, idx) => (
                        <div key={idx} className="mt-1 flex items-center gap-2">
                          <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#EDE2CE]">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${(v / max) * 100}%`,
                                background: CMP_COLORS[idx],
                              }}
                            />
                          </div>
                          <span className="w-20 shrink-0 text-right text-[11px] font-semibold text-[#510A06]">
                            {inr(v)}
                          </span>
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </section>
      </div>

      {/* ================= PDF REPORT (only visible when printing) ================= */}

      <div id="oe-print" className="hidden text-[11px] leading-snug text-black print:block">
        {/* Header */}
        <div className="mb-3 border-b-2 border-black pb-2">
          <p className="text-[10px] font-bold tracking-widest">
            {lang === "ta" ? "மாயோன்" : "MAAYON"}
          </p>
          <h1 className="text-xl font-bold">{t.reportTitle}</h1>
          <p className="mt-1">
            {t.periodLabel}: <b>{rangeLabel}</b> · {t.generatedOn}: {fmtFull(iso(new Date()))}
          </p>
        </div>

        {/* 1. Summary */}
        <h2 className="mb-1 mt-3 text-sm font-bold">{t.summary}</h2>
        <table className="w-full border-collapse">
          <tbody>
            {(
              [
                [t.total, inr(total)],
                [t.entriesCol, String(rows.length)],
                [t.avg, inr(Math.round(dayAvg))],
                ...(projected !== null
                  ? ([[t.projected, inr(Math.round(projected))]] as [string, string][])
                  : []),
                ...(hasPrev && prevTotal > 0
                  ? ([
                      [
                        range === "7d" ? t.vsWeek : t.vsMonth,
                        `${total >= prevTotal ? "▲" : "▼"} ${Math.abs(
                          Math.round(((total - prevTotal) / prevTotal) * 100)
                        )}%  (${inr(prevTotal)})`,
                      ],
                    ] as [string, string][])
                  : []),
              ] as [string, string][]
            ).map(([label, value]) => (
              <tr key={label}>
                <td className={td}>{label}</td>
                <td className={tdR}><b>{value}</b></td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* 2. Insights */}
        <h2 className="mb-1 mt-4 text-sm font-bold">{t.insights}</h2>
        <table className="w-full border-collapse">
          <tbody>
            {insightCards.map((c) => (
              <tr key={c.label}>
                <td className={td}>{c.label}</td>
                <td className={tdR}>
                  <b>{c.value}</b>
                  {c.sub ? ` (${c.sub})` : ""}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* 3. Payment breakdown */}
        <h2 className="mb-1 mt-4 text-sm font-bold">{t.byAccount}</h2>
        <div className="mb-1 flex h-3 w-full overflow-hidden rounded border border-[#999]">
          <div style={{ width: `${total ? (cashTotal / total) * 100 : 0}%`, background: CASH }} />
          <div style={{ width: `${total ? (gpayTotal / total) * 100 : 0}%`, background: GPAY }} />
        </div>
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className={th}>{t.accountCol}</th>
              <th className={th + " text-right"}>{t.shareCol}</th>
              <th className={th + " text-right"}>{t.amountCol}</th>
            </tr>
          </thead>
          <tbody>
            {[
              { label: t.cash, v: cashTotal, color: CASH },
              { label: t.gpayCard, v: gpayTotal, color: GPAY },
            ].map((a) => (
              <tr key={a.label}>
                <td className={td}>
                  <span
                    style={{
                      display: "inline-block",
                      width: 8,
                      height: 8,
                      marginRight: 5,
                      background: a.color,
                    }}
                  />
                  {a.label}
                </td>
                <td className={tdR}>{total ? Math.round((a.v / total) * 100) : 0}%</td>
                <td className={tdR}>{inr(a.v)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* 4. Categories (with bars) */}
        <h2 className="mb-1 mt-4 text-sm font-bold">{t.byCategory}</h2>
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className={th}>{t.categoryCol}</th>
              <th className={th} style={{ width: "30%" }}></th>
              <th className={th + " text-right"}>{t.entriesCol}</th>
              <th className={th + " text-right"}>{t.shareCol}</th>
              <th className={th + " text-right"}>{t.amountCol}</th>
            </tr>
          </thead>
          <tbody>
            {byCategory.map((c) => {
              const pct = total ? Math.round((c.value / total) * 100) : 0;
              return (
                <tr key={c.key}>
                  <td className={td}>
                    <span
                      style={{
                        display: "inline-block",
                        width: 8,
                        height: 8,
                        marginRight: 5,
                        background: c.color,
                      }}
                    />
                    {catLabel(c.key)}
                  </td>
                  <td className={td}>
                    <div style={{ height: 6, width: `${pct}%`, background: c.color }} />
                  </td>
                  <td className={tdR}>{rows.filter((e) => e.category === c.key).length}</td>
                  <td className={tdR}>{pct}%</td>
                  <td className={tdR}>{inr(c.value)}</td>
                </tr>
              );
            })}
            <tr>
              <td className={td + " font-bold"} colSpan={2}>{t.grandTotal}</td>
              <td className={tdR + " font-bold"}>{rows.length}</td>
              <td className={tdR + " font-bold"}>100%</td>
              <td className={tdR + " font-bold"}>{inr(total)}</td>
            </tr>
          </tbody>
        </table>

        {/* 5. Spending trend chart */}
        <div className="break-inside-avoid">
          <h2 className="mb-1 mt-4 text-sm font-bold">{t.trend}</h2>
          <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full">
            {[0, 0.5, 1].map((f) => (
              <line
                key={f}
                x1={pL}
                x2={W - pR}
                y1={pT + f * (H - pT - pB)}
                y2={pT + f * (H - pT - pB)}
                stroke="#ccc"
                strokeDasharray="4 5"
              />
            ))}
            <line
              x1={pL}
              x2={W - pR}
              y1={yAt(dayAvg)}
              y2={yAt(dayAvg)}
              stroke="#C2A181"
              strokeDasharray="5 5"
            />
            {n > 0 && <path d={areaPath} fill="#510A06" fillOpacity={0.12} />}
            {n > 0 && (
              <path
                d={linePath}
                fill="none"
                stroke="#510A06"
                strokeWidth={2.5}
                strokeLinejoin="round"
              />
            )}
            {n <= 31 &&
              perDay.map((d, i) => (
                <circle key={d.date} cx={xAt(i)} cy={yAt(d.value)} r={3} fill="#510A06" />
              ))}
            {perDay.map((d, i) =>
              i % labelEvery === 0 ? (
                <text key={d.date} x={xAt(i)} y={H - 7} textAnchor="middle" fontSize={11} fill="#555">
                  {d.date.slice(8)}
                </text>
              ) : null
            )}
          </svg>
          <p className="text-[10px]">
            — {t.spending} &nbsp; - - {t.average}: {inr(Math.round(dayAvg))}
          </p>
        </div>

        {/* 6. Weekday pattern */}
        <div className="break-inside-avoid">
          <h2 className="mb-1 mt-4 text-sm font-bold">{t.weekday}</h2>
          <table className="w-full border-collapse">
            <tbody>
              {weekdayTotals.map((v, i) => (
                <tr key={i}>
                  <td className={td} style={{ width: "15%" }}>{t.weekdays[i]}</td>
                  <td className={td}>
                    <div
                      style={{
                        height: 6,
                        width: `${(v / weekdayMax) * 100}%`,
                        background: v === weekdayMax && v > 0 ? "#510A06" : "#C2A181",
                      }}
                    />
                  </td>
                  <td className={tdR} style={{ width: "22%" }}>{inr(v)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* 7. Paid to */}
        {paidToList.length > 0 && (
          <div className="break-inside-avoid">
            <h2 className="mb-1 mt-4 text-sm font-bold">{t.paidToTitle}</h2>
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <th className={th}>{t.paidToCol}</th>
                  <th className={th + " text-right"}>{t.entriesCol}</th>
                  <th className={th + " text-right"}>{t.shareCol}</th>
                  <th className={th + " text-right"}>{t.amountCol}</th>
                </tr>
              </thead>
              <tbody>
                {paidToList.map((p) => (
                  <tr key={p.name}>
                    <td className={td}>{p.name}</td>
                    <td className={tdR}>{p.count}</td>
                    <td className={tdR}>{total ? Math.round((p.total / total) * 100) : 0}%</td>
                    <td className={tdR}>{inr(p.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* 8. Top 5 expenses */}
        <div className="break-inside-avoid">
          <h2 className="mb-1 mt-4 text-sm font-bold">{t.topExpenses}</h2>
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th className={th}>#</th>
                <th className={th}>{t.dateCol}</th>
                <th className={th}>{t.categoryCol}</th>
                <th className={th}>{t.paidToCol}</th>
                <th className={th}>{t.noteCol}</th>
                <th className={th + " text-right"}>{t.amountCol}</th>
              </tr>
            </thead>
            <tbody>
              {topExpenses.map((e, i) => (
                <tr key={e.id}>
                  <td className={td}>{i + 1}</td>
                  <td className={td}>{fmtFull(e.date)}</td>
                  <td className={td}>{catLabel(e.category)}</td>
                  <td className={td}>{e.paidTo || "—"}</td>
                  <td className={td}>{e.note || "—"}</td>
                  <td className={tdR}>{inr(e.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* 9. Compare months */}
        {!sameMonth && (
          <>
            <div style={{ pageBreakBefore: "always" }} />
            <h2 className="mb-1 mt-2 text-sm font-bold">
              {t.compareTitle}: {cmpList.map((x) => monthLabel(x.key)).join(" vs ")}
            </h2>

            {/* 9a. Metrics */}
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <th className={th}>{t.metric}</th>
                  {cmpList.map((x) => (
                    <th key={x.key} className={th + " text-right"}>{monthLabel(x.key)}</th>
                  ))}
                  {cmpList.slice(1).map((_x, i) => (
                    <th key={i} className={th + " text-right"}>
                      {cmpList.length === 2 ? t.change : `${i + 1}→${i + 2}`}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(
                  [
                    [t.total, cmpList.map((x) => x.total), true],
                    [t.avg, cmpList.map((x) => Math.round(x.avg)), true],
                    [t.cash, cmpList.map((x) => x.cash), true],
                    [t.gpayCard, cmpList.map((x) => x.gpay), true],
                    [t.biggest, cmpList.map((x) => x.biggest), true],
                    [t.entriesCol, cmpList.map((x) => x.count), false],
                  ] as [string, number[], boolean][]
                ).map(([label, vals, money]) => (
                  <tr key={label}>
                    <td className={td}>{label}</td>
                    {vals.map((v, i) => (
                      <td key={i} className={tdR}>{money ? inr(v) : v}</td>
                    ))}
                    {vals.slice(1).map((v, i) => (
                      <td key={i} className={tdR}>
                        <Delta a={vals[i] ?? 0} b={v} t={t} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>

            {/* 9b. Cumulative chart */}
            <div className="break-inside-avoid">
              <h3 className="mb-1 mt-4 text-xs font-bold">{t.cumulative}</h3>
              <svg viewBox={`0 0 ${W} ${CH}`} className="h-auto w-full">
                {[0, 0.5, 1].map((f) => (
                  <line
                    key={f}
                    x1={pL}
                    x2={W - pR}
                    y1={pT + f * (CH - pT - pB)}
                    y2={pT + f * (CH - pT - pB)}
                    stroke="#ccc"
                    strokeDasharray="4 5"
                  />
                ))}
                <text x={pL + 2} y={pT - 3} fontSize={10} fill="#555">{inr(cMax)}</text>
                {cmpList.map((x, i) =>
                  x.cum.length > 0 ? (
                    <g key={x.key}>
                      <path
                        d={cumPath(x.cum)}
                        fill="none"
                        stroke={CMP_COLORS[i]}
                        strokeWidth={2.5}
                        strokeLinejoin="round"
                      />
                      <circle
                        cx={cx(x.cum.length - 1)}
                        cy={cy(x.cum[x.cum.length - 1] ?? 0)}
                        r={4}
                        fill={CMP_COLORS[i]}
                      />
                    </g>
                  ) : null
                )}
                {Array.from({ length: cn }, (_, i) =>
                  (i + 1) % cumLabelEvery === 0 || i === 0 ? (
                    <text key={i} x={cx(i)} y={CH - 7} textAnchor="middle" fontSize={11} fill="#555">
                      {i + 1}
                    </text>
                  ) : null
                )}
              </svg>
              <p className="text-[10px]">
                {cmpList.map((x, i) => (
                  <span key={x.key} style={{ marginRight: 12 }}>
                    <span
                      style={{
                        display: "inline-block",
                        width: 14,
                        height: 3,
                        marginRight: 4,
                        verticalAlign: "middle",
                        background: CMP_COLORS[i],
                      }}
                    />
                    {monthLabel(x.key)}
                  </span>
                ))}
                ({t.dayLabel})
              </p>
            </div>

            {/* 9c. Category comparison */}
            <h3 className="mb-1 mt-4 text-xs font-bold">{t.catCompare}</h3>
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <th className={th}>{t.categoryCol}</th>
                  {cmpList.map((x) => (
                    <th key={x.key} className={th + " text-right"}>{monthLabel(x.key)}</th>
                  ))}
                  {cmpList.slice(1).map((_x, i) => (
                    <th key={i} className={th + " text-right"}>
                      {cmpList.length === 2 ? t.change : `${i + 1}→${i + 2}`}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {cmpCats.map((c) => {
                  const max = Math.max(1, ...cmpCats.flatMap((x) => x.vals));
                  return (
                    <tr key={c.key}>
                      <td className={td}>
                        {catLabel(c.key)}
                        {c.vals.map((v, i) => (
                          <div
                            key={i}
                            style={{
                              height: 4,
                              marginTop: 2,
                              width: `${(v / max) * 100}%`,
                              background: CMP_COLORS[i],
                            }}
                          />
                        ))}
                      </td>
                      {c.vals.map((v, i) => (
                        <td key={i} className={tdR}>{inr(v)}</td>
                      ))}
                      {c.vals.slice(1).map((v, i) => (
                        <td key={i} className={tdR}>
                          <Delta a={c.vals[i] ?? 0} b={v} t={t} />
                        </td>
                      ))}
                    </tr>
                  );
                })}
                <tr>
                  <td className={td + " font-bold"}>{t.grandTotal}</td>
                  {cmpList.map((x) => (
                    <td key={x.key} className={tdR + " font-bold"}>{inr(x.total)}</td>
                  ))}
                  {cmpList.slice(1).map((x, i) => (
                    <td key={i} className={tdR + " font-bold"}>
                      <Delta a={cmpList[i]?.total ?? 0} b={x.total} t={t} />
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </>
        )}

        {/* 10. Category-wise details (every note and amount) */}
        <div style={{ pageBreakBefore: "always" }} />
        {byCategory.map((c) => {
          const list = rows.filter((e) => e.category === c.key);
          return (
            <div key={c.key} className="mb-3">
              <h2
                className="mb-1 mt-3 text-sm font-bold"
                style={{ borderLeft: `4px solid ${c.color}`, paddingLeft: 6 }}
              >
                {t.detail(catLabel(c.key))} — {inr(c.value)}
              </h2>
              <table className="w-full border-collapse">
                <thead>
                  <tr>
                    <th className={th}>{t.dateCol}</th>
                    <th className={th}>{t.paidToCol}</th>
                    <th className={th}>{t.noteCol}</th>
                    <th className={th}>{t.accountCol}</th>
                    <th className={th + " text-right"}>{t.amountCol}</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((e) => (
                    <tr key={e.id}>
                      <td className={td}>
                        {fmtFull(e.date)} <span className="text-[9px]">{e.time}</span>
                      </td>
                      <td className={td}>{e.paidTo || "—"}</td>
                      <td className={td}>{e.note || "—"}</td>
                      <td className={td}>{e.account === "cash" ? t.cash : t.gpayCard}</td>
                      <td className={tdR}>{inr(e.amount)}</td>
                    </tr>
                  ))}
                  <tr>
                    <td className={td + " font-bold"} colSpan={4}>{t.grandTotal}</td>
                    <td className={tdR + " font-bold"}>{inr(c.value)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          );
        })}

        {/* 11. All records, in date order */}
        <h2 className="mb-1 mt-4 text-sm font-bold">{t.allRecords}</h2>
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className={th}>{t.dateCol}</th>
              <th className={th}>{t.categoryCol}</th>
              <th className={th}>{t.paidToCol}</th>
              <th className={th}>{t.noteCol}</th>
              <th className={th}>{t.accountCol}</th>
              <th className={th + " text-right"}>{t.amountCol}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((e) => (
              <tr key={e.id}>
                <td className={td}>
                  {fmtFull(e.date)}
                  <br />
                  <span className="text-[9px]">{e.time}</span>
                </td>
                <td className={td}>{catLabel(e.category)}</td>
                <td className={td}>{e.paidTo || "—"}</td>
                <td className={td}>{e.note || "—"}</td>
                <td className={td}>{e.account === "cash" ? t.cash : t.gpayCard}</td>
                <td className={tdR}>{inr(e.amount)}</td>
              </tr>
            ))}
            <tr>
              <td className={td + " font-bold"} colSpan={5}>{t.grandTotal}</td>
              <td className={tdR + " font-bold"}>{inr(total)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </>
  );
}