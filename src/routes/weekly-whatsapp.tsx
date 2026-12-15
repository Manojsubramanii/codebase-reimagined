import { Link, createFileRoute } from "@tanstack/react-router";
import { Check, CheckCircle2, ExternalLink, MessageCircle, RotateCcw, Send } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { WeeklyRangeSlipData } from "@/components/Payslip";
import { pageHead } from "@/components/ui-bits";
import { Button } from "@/components/ui/button";
import { getAllowedAccess } from "@/lib/authAllowlist";
import {
  DEFAULT_SUNDAY_POLICY,
  computeWeeklyRangePayroll,
  daysInMonth,
  fmtDate,
  fmtMonth,
  fourWeekRange,
  inr,
  isFirstWeekRange,
  monToSunWeek,
  prevMonth,
  resolveEmployeeBaseSalary,
  round2,
  thisMonth,
  todayISO,
} from "@/lib/calc";
import { currentUser } from "@/lib/db";
import type { Lang } from "@/lib/payslipLabels";
import { useAuth } from "@/lib/useAuth";
import { computeWeeklyDeductionCalc } from "@/lib/weeklySlips";
import { readWeeklyRangeWaHandoff, readWeeklyWaHandoff } from "@/lib/weeklyWaHandoff";
import {
  buildWhatsAppUrl,
  formatWeeklyDeductionWhatsApp,
  formatWeeklyRangeWhatsApp,
} from "@/lib/whatsapp";
import { useAdvances } from "@/services/advanceService";
import { useAttendance } from "@/services/attendanceService";
import { useEmergencies } from "@/services/emergencyService";
import { useEmployees } from "@/services/employeeService";
import {
  emergencyLinesForRange,
  usePayroll,
  useWeeklyRangePayroll,
  weeklyRangeKey,
  type PayrollRecord,
  type WeeklyRangePayrollRecord,
} from "@/services/payrollService";

type SearchParams = {
  start?: string;
  end?: string;
  month?: string;
  week?: number;
  lang?: Lang;
  emp?: string;
};

const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;

export const Route = createFileRoute("/weekly-whatsapp")({
  ssr: false,
  validateSearch: (search: Record<string, unknown>): SearchParams => {
    const rawStart = typeof search["start"] === "string" ? search["start"] : undefined;
    const rawEnd = typeof search["end"] === "string" ? search["end"] : undefined;
    const rawMonth = typeof search["month"] === "string" ? search["month"] : undefined;
    const rawWeek = Number(search["week"]);
    const rawLang = search["lang"] === "ta" ? "ta" : "en";
    const rawEmp = typeof search["emp"] === "string" ? search["emp"] : undefined;
    return {
      ...(rawStart && ISO_RE.test(rawStart) ? { start: rawStart } : {}),
      ...(rawEnd && ISO_RE.test(rawEnd) ? { end: rawEnd } : {}),
      month: rawMonth && /^\d{4}-\d{2}$/.test(rawMonth) ? rawMonth : thisMonth(),
      week: rawWeek >= 1 && rawWeek <= 4 ? rawWeek : 1,
      lang: rawLang,
      ...(rawEmp ? { emp: rawEmp } : {}),
    };
  },
  head: pageHead("Weekly WhatsApp Sender", "Send weekly payslips on WhatsApp."),
  component: WeeklyWhatsAppPopoutPage,
});

const pad2 = (n: number) => String(n).padStart(2, "0");

function WeeklyWhatsAppPopoutPage() {
  const search = Route.useSearch();
  const isRangeMode = Boolean(search.start && search.end);
  const fallbackWeek = monToSunWeek(todayISO());
  const startDate = search.start ?? fallbackWeek.start;
  const endDate = search.end ?? fallbackWeek.end;
  const rangeKey = weeklyRangeKey(startDate, endDate);

  const month = search.month || thisMonth();
  const [week, setWeek] = useState<number>(search.week ?? 1);
  const [msgLang, setMsgLang] = useState<Lang>(search.lang ?? "en");
  const [sentIds, setSentIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setWeek(search.week ?? 1);
    setSentIds({});
  }, [search.week, month, rangeKey]);

  useEffect(() => {
    if (search.lang) setMsgLang(search.lang);
  }, [search.lang]);

  const localUser = currentUser();
  const { user: fbUser, role: fbRole, ready: authReady } = useAuth();
  const handoff = useMemo(() => readWeeklyWaHandoff(month), [month]);
  const rangeHandoff = useMemo(() => readWeeklyRangeWaHandoff(rangeKey), [rangeKey]);
  const allowedOwner =
    Boolean(localUser?.roles.includes("owner")) ||
    fbRole === "owner" ||
    getAllowedAccess(fbUser?.email)?.role === "owner";

  const canUseHandoff =
    !allowedOwner && authReady && (isRangeMode ? Boolean(rangeHandoff) : Boolean(handoff));
  const authorized = allowedOwner || canUseHandoff;

  const [y, m] = month.split("-").map(Number) as [number, number];
  const dim = daysInMonth(y, m);
  const monthStart = `${month}-01`;
  const monthEnd = `${month}-${pad2(dim)}`;

  const attStart = isRangeMode ? startDate : monthStart;
  const attEnd = isRangeMode ? endDate : monthEnd;

  const { all: empItems, loading: empLoading } = useEmployees();
  const adv = useAdvances();
  const emg = useEmergencies();
  const att = useAttendance(attStart, attEnd);
  const pay = usePayroll(month);
  const prevWeeklyPay = usePayroll(prevMonth(startDate.slice(0, 7)));
  const weeklyRangePay = useWeeklyRangePayroll(isRangeMode ? rangeKey : "");

  const liveReady =
    !empLoading &&
    !adv.loading &&
    !emg.loading &&
    !att.loading &&
    (isRangeMode ? !prevWeeklyPay.loading && !weeklyRangePay.loading : !pay.loading);
  const ready = allowedOwner ? liveReady : canUseHandoff;

  const savedMap = useMemo(
    () =>
      new Map<string, PayrollRecord>(
        pay.records.map((r) => [r.employeeId, r] as [string, PayrollRecord]),
      ),
    [pay.records],
  );

  const rangeCarryMap = useMemo(
    () =>
      new Map<string, number>(
        prevWeeklyPay.records.map((r) => [r.employeeId, r.shortfall] as [string, number]),
      ),
    [prevWeeklyPay.records],
  );

  const savedRangeMap = useMemo(
    () =>
      new Map<string, WeeklyRangePayrollRecord>(
        weeklyRangePay.records.map((r) => [r.employeeId, r] as [string, WeeklyRangePayrollRecord]),
      ),
    [weeklyRangePay.records],
  );

  const rangeEmps = useMemo(
    () =>
      empItems
        .filter(({ employee: e, settings: s }) => {
          if (!s?.monthlyBase) return false;
          if (search.emp && e.id !== search.emp) return false;
          const activeFrom = !e.joiningDate || e.joiningDate <= endDate;
          const activeTo = !e.leavingDate || e.leavingDate >= startDate;
          return activeFrom && activeTo;
        })
        .sort((a, b) => a.employee.name.localeCompare(b.employee.name)),
    [empItems, search.emp, startDate, endDate],
  );

  const emps = useMemo(
    () =>
      empItems
        .filter(({ employee: e, settings: s }) => {
          if (!s) return false;
          const hasSalary = s.monthlyBase != null || resolveEmployeeBaseSalary(s, dim) > 0;
          if (!hasSalary) return false;
          if (search.emp && e.id !== search.emp) return false;
          const activeFrom = !e.joiningDate || e.joiningDate <= monthEnd;
          const activeTo = !e.leavingDate || e.leavingDate >= monthStart;
          return activeFrom && activeTo;
        })
        .sort((a, b) => a.employee.name.localeCompare(b.employee.name)),
    [empItems, search.emp, monthStart, monthEnd, dim],
  );

  const items = useMemo(() => {
    if (isRangeMode) {
      if (rangeHandoff) {
        return rangeHandoff.items
          .filter((entry) => !search.emp || entry.employeeId === search.emp)
          .map((entry) => {
            const msg = formatWeeklyRangeWhatsApp(entry.slip, msgLang);
            const href = buildWhatsAppUrl(entry.slip.phone, msg);
            return {
              employeeId: entry.employeeId,
              name: entry.slip.name,
              phone: entry.slip.phone,
              amountLabel: `Net ${inr(entry.slip.netPayable)}`,
              msg,
              href,
            };
          });
      }

      if (allowedOwner && empItems.length > 0) {
        const isFirstWeek = isFirstWeekRange(startDate, endDate);
        return rangeEmps.map((rec) => {
          const saved = savedRangeMap.get(rec.employee.id);
          const policy = saved
            ? {
                mode: saved.sundayPolicyMode,
                multiplier: saved.sundayMultiplier,
                fixedAmount: saved.sundayFixedAmount,
              }
            : DEFAULT_SUNDAY_POLICY;
          const advInRange = adv.records
            .filter(
              (a) => a.employeeId === rec.employee.id && a.date >= startDate && a.date <= endDate,
            )
            .sort((a, b) => a.date.localeCompare(b.date))
            .map((a) => ({ id: a.id, date: a.date, amount: a.amount, note: a.note }));
          const advDed =
            saved?.status === "paid"
              ? saved.advancesDeduction
              : round2(advInRange.reduce((s, a) => s + a.amount, 0));
          const emergencyLines = emergencyLinesForRange(
            emg.advances,
            emg.repayments,
            rec.employee.id,
            startDate,
            endDate,
          );
          const emergencyDeduction =
            saved?.status === "paid"
              ? saved.emergencyDeduction
              : round2(emergencyLines.reduce((s, l) => s + l.amount, 0));
          const pfDeduction =
            saved?.status === "paid"
              ? saved.pfDeduction
              : isFirstWeek && rec.settings?.pfApplicable
                ? (rec.settings.pfAmount ?? 0)
                : 0;
          const empAtt = att.records
            .filter((r) => r.employeeId === rec.employee.id)
            .map((r) => ({ date: r.date, status: r.status }));
          const carryForward =
            saved?.status === "paid"
              ? saved.carryIn
              : isFirstWeek
                ? (rangeCarryMap.get(rec.employee.id) ?? 0)
                : 0;
          const calc = computeWeeklyRangePayroll({
            monthlyBase: rec.settings?.monthlyBase ?? 0,
            joiningDate: rec.employee.joiningDate,
            leavingDate: rec.employee.leavingDate,
            startDate,
            endDate,
            records: empAtt,
            sundayPolicy: policy,
            incentive: saved?.incentive ?? 0,
            pfDeduction,
            carryForward,
            emergencyDeduction,
            advancesDeduction: advDed,
          });
          const slip: WeeklyRangeSlipData = {
            startDate: calc.startDate,
            endDate: calc.endDate,
            name: rec.employee.name,
            role: rec.role,
            phone: rec.employee.phone,
            monSatWorkedUnits: calc.monSatWorkedUnits,
            monSatTotalDays: calc.monSatTotalDays,
            regularPay: calc.regularPay,
            sundayWorkedUnits: calc.sundayWorkedUnits,
            sundayPay: calc.sundayPay,
            sundayPolicyLabel:
              policy.mode === "fixed" ? `${inr(policy.fixedAmount)}/day` : `${policy.multiplier}×`,
            incentive: calc.incentive,
            pfDeduction: calc.pfDeduction,
            carryIn: calc.carryForward,
            emergencyLines,
            emergencyDeduction: calc.emergencyDeduction,
            advanceLines: advInRange,
            advancesDeduction: calc.advancesDeduction,
            netPayable: calc.netPayable,
            shortfall: calc.shortfall,
            status: saved ? saved.status : "draft",
            paidOn: saved?.paidOn ?? null,
          };
          const msg = formatWeeklyRangeWhatsApp(slip, msgLang);
          const href = buildWhatsAppUrl(slip.phone, msg);
          return {
            employeeId: rec.employee.id,
            name: slip.name,
            phone: slip.phone,
            amountLabel: `Net ${inr(slip.netPayable)}`,
            msg,
            href,
          };
        });
      }
      return [];
    }

    if (allowedOwner && empItems.length > 0) {
      return emps
        .map((rec) => ({
          employeeId: rec.employee.id,
          calc: computeWeeklyDeductionCalc({
            rec,
            month,
            dim,
            week,
            attRecords: att.records,
            advRecords: adv.records,
            emgAdvances: emg.advances,
            emgRepayments: emg.repayments,
            saved: savedMap.get(rec.employee.id),
          }),
        }))
        .filter(({ calc }) => calc.days > 0)
        .map(({ employeeId, calc }) => {
          const msg = formatWeeklyDeductionWhatsApp(calc.slip, msgLang);
          const href = buildWhatsAppUrl(calc.slip.phone, msg);
          return {
            employeeId,
            name: calc.slip.name,
            phone: calc.slip.phone,
            amountLabel: `Total deductions ${inr(calc.slip.total)}`,
            msg,
            href,
          };
        });
    }

    const cached = handoff?.weeks[week] ?? [];
    return cached
      .filter((entry) => !search.emp || entry.employeeId === search.emp)
      .map((entry) => {
        const msg = formatWeeklyDeductionWhatsApp(entry.slip, msgLang);
        const href = buildWhatsAppUrl(entry.slip.phone, msg);
        return {
          employeeId: entry.employeeId,
          name: entry.slip.name,
          phone: entry.slip.phone,
          amountLabel: `Total deductions ${inr(entry.slip.total)}`,
          msg,
          href,
        };
      });
  }, [
    isRangeMode,
    rangeHandoff,
    allowedOwner,
    empItems.length,
    rangeEmps,
    rangeCarryMap,
    savedRangeMap,
    adv.records,
    att.records,
    startDate,
    endDate,
    emps,
    month,
    dim,
    week,
    emg.advances,
    emg.repayments,
    savedMap,
    msgLang,
    handoff,
    search.emp,
  ]);

  const wr = fourWeekRange(week, dim, month);
  const wrDays = Math.max(1, wr.to - wr.from + 1);
  const wrFromStr = fmtDate(`${month}-${pad2(wr.from)}`).replace(/\s+\d{4}$/, "");
  const wrToStr = fmtDate(`${month}-${pad2(wr.to)}`).replace(/\s+\d{4}$/, "");

  const sendableItems = items.filter((item) => Boolean(item.href));
  const pendingItems = sendableItems.filter((item) => !sentIds[item.employeeId]);
  const nextItem = pendingItems[0];
  const openedCount = sendableItems.length - pendingItems.length;

  const markOpened = (id: string) => {
    setTimeout(() => {
      setSentIds((prev) => ({
        ...prev,
        [id]: true,
      }));
    }, 0);
  };

  if (!allowedOwner && !authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6 text-sm text-muted-foreground">
        Loading WhatsApp sender…
      </div>
    );
  }

  if (!authorized) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6">
        <div className="max-w-sm rounded-xl border border-border bg-card p-6 text-center shadow-card">
          <p className="text-sm font-semibold text-foreground">Owner sign-in required</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Please sign in to send weekly WhatsApp payslips.
          </p>
          <Button asChild size="sm" className="mt-4">
            <Link to="/login">Go to Login</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background p-4 sm:p-5">
      <div className="mx-auto max-w-2xl space-y-4">
        <header className="rounded-xl border border-border bg-card p-4 shadow-card">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="flex items-center gap-2 text-lg font-bold text-primary">
                  <MessageCircle className="size-5 text-emerald-600" />
                  {isRangeMode
                    ? `WhatsApp · ${fmtDate(startDate)} – ${fmtDate(endDate)}`
                    : `WhatsApp · Week ${week} (${fmtMonth(month)})`}
                </h1>
                {!isRangeMode && (
                  <span className="text-xs font-medium text-muted-foreground tabular-nums">
                    {wrFromStr} – {wrToStr} ({wrDays} {wrDays === 1 ? "day" : "days"})
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Move this separate window beside WhatsApp and send each employee individually.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!isRangeMode && !search.emp && (
                <select
                  value={week}
                  onChange={(e) => {
                    setWeek(Number(e.target.value));
                    setSentIds({});
                  }}
                  aria-label="Select week"
                  className="h-8 rounded-md border border-input bg-background px-2.5 text-xs font-semibold text-foreground"
                >
                  {([1, 2, 3, 4] as const).map((w) => {
                    const r = fourWeekRange(w, dim, month);
                    const d = Math.max(1, r.to - r.from + 1);
                    const fStr = fmtDate(`${month}-${pad2(r.from)}`).replace(/\s+\d{4}$/, "");
                    const tStr = fmtDate(`${month}-${pad2(r.to)}`).replace(/\s+\d{4}$/, "");
                    return (
                      <option key={w} value={w}>
                        Week {w} · {fStr} – {tStr} ({d} {d === 1 ? "day" : "days"})
                      </option>
                    );
                  })}
                </select>
              )}

              <div className="flex overflow-hidden rounded-md border border-border bg-background">
                {(["en", "ta"] as const).map((l) => (
                  <button
                    key={l}
                    type="button"
                    onClick={() => setMsgLang(l)}
                    className={`px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                      msgLang === l
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:bg-muted/60"
                    }`}
                  >
                    {l === "en" ? "English" : "தமிழ்"}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
            <span className="text-xs text-muted-foreground">
              {items.length} employee{items.length === 1 ? "" : "s"} · {openedCount} of{" "}
              {sendableItems.length} sent
            </span>
            {openedCount > 0 && (
              <Button type="button" size="sm" variant="ghost" onClick={() => setSentIds({})}>
                <RotateCcw className="size-3.5" />
                Reset
              </Button>
            )}
          </div>

          {ready && sendableItems.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2.5">
              {nextItem && nextItem.href ? (
                <>
                  <div className="text-xs">
                    <span className="font-semibold text-emerald-950">
                      Next ({openedCount + 1} of {sendableItems.length}): {nextItem.name}
                    </span>
                    <span className="ml-2 text-emerald-800">{nextItem.phone}</span>
                  </div>
                  <Button
                    asChild
                    size="sm"
                    className="h-8 bg-emerald-700 text-xs font-semibold text-white hover:bg-emerald-800"
                  >
                    <a
                      href={nextItem.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => markOpened(nextItem.employeeId)}
                    >
                      <Send className="size-3.5" />
                      Send on WhatsApp ({openedCount + 1}/{sendableItems.length})
                    </a>
                  </Button>
                </>
              ) : (
                <div className="flex w-full items-center justify-between gap-2 text-xs font-semibold text-emerald-800">
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="size-4" />
                    All {sendableItems.length} employee WhatsApp messages sent!
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 bg-white text-xs"
                    onClick={() => setSentIds({})}
                  >
                    Send Again
                  </Button>
                </div>
              )}
            </div>
          )}
        </header>

        {!ready ? (
          <div className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
            Loading weekly payslips…
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
            No active employees found for this period.
          </div>
        ) : (
          <div className="space-y-3">
            {items.map(({ employeeId, name, phone, amountLabel, msg, href }) => {
              const sent = sentIds[employeeId];
              return (
                <div
                  key={employeeId}
                  className="rounded-xl border border-border bg-card p-4 shadow-card"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-semibold text-foreground">{name}</div>
                      <div className="text-xs text-muted-foreground">
                        {phone || "No phone number saved"} ·{" "}
                        <span className="font-medium tabular-nums">{amountLabel}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {href ? (
                        <Button
                          asChild
                          size="sm"
                          className={`h-8 text-xs text-white ${
                            sent
                              ? "bg-emerald-800 hover:bg-emerald-900"
                              : "bg-emerald-600 hover:bg-emerald-700"
                          }`}
                        >
                          <a
                            href={href}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => markOpened(employeeId)}
                          >
                            {sent ? (
                              <Check className="size-3.5" />
                            ) : (
                              <ExternalLink className="size-3.5" />
                            )}
                            {sent ? "Sent" : "Send on WhatsApp"}
                          </a>
                        </Button>
                      ) : (
                        <span className="rounded-md bg-muted px-2.5 py-1 text-xs text-muted-foreground">
                          Add phone to send
                        </span>
                      )}
                    </div>
                  </div>

                  <pre className="mt-2 whitespace-pre-wrap rounded-md bg-muted/50 px-2.5 py-2 font-sans text-xs text-muted-foreground">
                    {msg}
                  </pre>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
