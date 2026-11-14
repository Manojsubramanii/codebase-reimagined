
// src/routes/_app/OwnerExpenses.tsx

import { useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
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
    vsWeek: "vs previous 7 days",
    vsMonth: "vs same days last month",
    noPrev: "No earlier data to compare",
    same: "No change",
    topCat: "Top Category",
    biggest: "Biggest Expense",
    busiest: "Busiest Day",
    avg: "Daily Average",
    byCategory: "Where the money went",
    tapHint: "Select a category to see its notes and amounts.",
    allCats: "All Categories",
    trend: "Spending Trend",
    trendHint: "Tap or hover the chart to see daily spending.",
    average: "Average",
    noSpend: "No spending",
    byAccount: "Payment Breakdown",
    cash: "Cash",
    gpayCard: "GPay / Card",
    detail: (c: string) => `${c} — Expense Details`,
    clear: "Clear",
    share: (p: number) => `${p}%`,
    spending: "Spending",
    insights: "Expense Insights",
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
    vsWeek: "முந்தைய 7 நாட்களுடன் ஒப்பிடுகையில்",
    vsMonth: "கடந்த மாத அதே நாட்களுடன் ஒப்பிடுகையில்",
    noPrev: "ஒப்பிட முந்தைய தரவு இல்லை",
    same: "மாற்றம் இல்லை",
    topCat: "அதிக செலவு வகை",
    biggest: "மிகப்பெரிய செலவு",
    busiest: "அதிக செலவு நாள்",
    avg: "தினசரி சராசரி",
    byCategory: "பணம் எங்கே சென்றது",
    tapHint: "குறிப்புகள் மற்றும் தொகைகளைப் பார்க்க ஒரு வகையைத் தேர்ந்தெடுக்கவும்.",
    allCats: "அனைத்து வகைகள்",
    trend: "செலவு போக்கு",
    trendHint: "தினசரி செலவைப் பார்க்க வரைபடத்தைத் தொடவும்.",
    average: "சராசரி",
    noSpend: "செலவு இல்லை",
    byAccount: "கட்டண விவரம்",
    cash: "ரொக்கம்",
    gpayCard: "GPay / கார்டு",
    detail: (c: string) => `${c} — செலவு விவரங்கள்`,
    clear: "நீக்கு",
    share: (p: number) => `${p}%`,
    spending: "செலவு",
    insights: "செலவு விவரங்கள்",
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
  others: "#C2A181",
};

const colorOf = (k: string) => CAT_COLOR[k] ?? "#C2A181";

const CASH = "#510A06";
const GPAY = "#C2A181";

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

  /* COMPARISON */

  let deltaNode: React.ReactNode = null;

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

  /* ------------------------------------------------ */
  /* UI                                               */
  /* ------------------------------------------------ */

  return (
    <div className="space-y-4 pb-6">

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

        <span className="rounded-full border border-[#E8DCC8] bg-white px-3 py-1.5 text-[11px] font-medium text-[#8A7A63] sm:text-xs">
          {t.entries(rows.length)}
        </span>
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

            <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
              {[
                {
                  label: t.topCat,
                  value: byCategory[0]
                    ? catLabel(byCategory[0].key)
                    : "—",
                  sub: byCategory[0]
                    ? inr(byCategory[0].value)
                    : "",
                  color: byCategory[0]?.color,
                },
                {
                  label: t.biggest,
                  value: biggest ? inr(biggest.amount) : "—",
                  sub: biggest
                    ? biggest.note || catLabel(biggest.category)
                    : "",
                  color: biggest
                    ? colorOf(biggest.category)
                    : undefined,
                },
                {
                  label: t.busiest,
                  value:
                    busiest && busiest.value > 0
                      ? fmtDay(busiest.date)
                      : "—",
                  sub:
                    busiest && busiest.value > 0
                      ? inr(busiest.value)
                      : "",
                  color: "#510A06",
                },
                {
                  label: t.avg,
                  value: inr(Math.round(dayAvg)),
                  sub: "",
                  color: "#C2A181",
                },
              ].map((s) => (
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
                Expense distribution by payment method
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
                        {total
                          ? Math.round((a.value / total) * 100)
                          : 0}
                        % of total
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
                    {detail.length} expense records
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
        </>
      )}
    </div>
  );
}
