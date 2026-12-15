import { describe, expect, it } from "vitest";
import {
  eligibleBaseSalary,
  eligibleDays,
  emergencyStatus,
  leaveDeduction,
  scheduledEmergency,
} from "./calc";

describe("salary eligibility", () => {
  it("leaving on 15th of a 30-day month gives 15000 of 30000", () => {
    expect(eligibleDays("2024-01-01", "2026-06-15", 2026, 6)).toBe(15);
    expect(eligibleBaseSalary(30000, "2024-01-01", "2026-06-15", 2026, 6)).toBe(15000);
  });
  it("joining on 10th of a 30-day month gives 21 days = 21000", () => {
    expect(eligibleDays("2026-06-10", null, 2026, 6)).toBe(21);
    expect(eligibleBaseSalary(30000, "2026-06-10", null, 2026, 6)).toBe(21000);
  });
  it("join and leave in same month counts inclusive", () => {
    expect(eligibleDays("2026-06-10", "2026-06-20", 2026, 6)).toBe(11);
  });
  it("no salary outside employment period", () => {
    expect(eligibleDays("2026-07-01", null, 2026, 6)).toBe(0);
    expect(eligibleDays("2024-01-01", "2026-05-31", 2026, 6)).toBe(0);
  });
  it("leave deduction uses half days as 0.5", () => {
    expect(leaveDeduction(30000, 2026, 6, 2, 1)).toBe(2500);
  });
});

describe("emergency repayment", () => {
  const adv = {
    id: "a",
    employeeId: "e",
    amount: 5000,
    monthlyRepayment: 1000,
    durationMonths: 5,
    startMonth: "2026-01",
    createdAt: "",
  };
  const rep = (month: string) => ({
    id: month,
    advanceId: "a",
    employeeId: "e",
    month,
    amount: 1000,
    createdAt: "",
  });
  it("after two repayments outstanding is 3000", () => {
    expect(emergencyStatus(adv, [rep("2026-01"), rep("2026-02")]).outstanding).toBe(3000);
  });
  it("no deduction before start month or twice in a month", () => {
    expect(scheduledEmergency(adv, [], "2025-12")).toBe(0);
    expect(scheduledEmergency(adv, [rep("2026-01")], "2026-01")).toBe(0);
  });
  it("never deducts more than outstanding", () => {
    const a = { ...adv, amount: 1500 };
    expect(scheduledEmergency(a, [rep("2026-01")], "2026-02")).toBe(500);
  });
});

import { computePayroll, fourWeekRange, weekStart, wageDays } from "./calc";
describe("monthly payroll", () => {
  it("30000 base, June, 1 full + 2 half leave, PF 1800, previous 500, emergency 1000", () => {
    const r = computePayroll({
      base: 30000,
      pf: 1800,
      joining: "2024-01-01",
      leaving: null,
      month: "2026-06",
      fullLeave: 1,
      halfLeave: 2,
      previous: 500,
      emergency: 1000,
    });
    expect(r.leaveDeduction).toBe(2000);
    expect(r.netSalary).toBe(24700);
  });
  it("adds incentive to net salary", () => {
    const r = computePayroll({
      base: 30000,
      pf: 1800,
      joining: "2024-01-01",
      leaving: null,
      month: "2026-06",
      fullLeave: 0,
      halfLeave: 0,
      previous: 0,
      emergency: 0,
      incentive: 1500,
    });
    expect(r.netSalary).toBe(29700);
  });
  it("net never goes below zero", () => {
    expect(
      computePayroll({
        base: 3000,
        pf: 0,
        joining: "2024-01-01",
        leaving: null,
        month: "2026-06",
        fullLeave: 0,
        halfLeave: 0,
        previous: 9000,
        emergency: 0,
      }).netSalary,
    ).toBe(0);
  });
  it("no PF for a month with no employment", () => {
    expect(
      computePayroll({
        base: 30000,
        pf: 1800,
        joining: "2026-07-01",
        leaving: null,
        month: "2026-06",
        fullLeave: 0,
        halfLeave: 0,
        previous: 0,
        emergency: 0,
      }).pf,
    ).toBe(0);
  });
  it("half day counts as half a wage day", () => {
    expect(wageDays("half_day")).toBe(0.5);
    expect(wageDays("leave")).toBe(0);
  });
  it("week starts on Monday", () => {
    expect(weekStart("2026-11-05")).toBe("2026-11-02");
  });
  it("fourWeekRange ends each week on Saturday and skips Sunday holiday", () => {
    // Dec 2026 starts on Tuesday (1st Sat = Dec 5)
    expect(fourWeekRange(1, 31, "2026-12")).toEqual({ from: 1, to: 5 });
    expect(fourWeekRange(2, 31, "2026-12")).toEqual({ from: 7, to: 12 });
    expect(fourWeekRange(3, 31, "2026-12")).toEqual({ from: 14, to: 19 });
    expect(fourWeekRange(4, 31, "2026-12")).toEqual({ from: 21, to: 31 });
  });
});

import {
  computeDailyWage,
  computeWeeklyWage,
  findUnmarkedAttendance,
  saturdayOfWeek,
  workingDatesInWeek,
} from "./calc";

describe("manager weekly & daily wages + unmarked attendance", () => {
  it("working week runs Monday to Saturday (6 days, Sunday excluded)", () => {
    expect(workingDatesInWeek("2026-12-14")).toEqual([
      "2026-12-14",
      "2026-12-15",
      "2026-12-16",
      "2026-12-17",
      "2026-12-18",
      "2026-12-19",
    ]);
    expect(saturdayOfWeek("2026-12-14")).toBe("2026-12-19");
  });

  it("reduces weekly wage for absent and half days across 6 working days", () => {
    const res = computeWeeklyWage({
      weeklyRate: 3000,
      joiningDate: "2025-01-01",
      leavingDate: null,
      weekStart: "2026-12-14",
      today: "2026-12-19",
      records: [
        { date: "2026-12-14", status: "full" },
        { date: "2026-12-15", status: "leave" }, // -500
        { date: "2026-12-16", status: "half" }, // -250
        { date: "2026-12-17", status: "full" },
        { date: "2026-12-18", status: "full" },
      ],
    });
    expect(res.absentDays).toBe(1);
    expect(res.halfDays).toBe(1);
    expect(res.deduction).toBe(750);
    expect(res.payable).toBe(2250);
    expect(res.unmarkedDates).toEqual(["2026-12-19"]);
  });

  it("computes daily wage with half-day and absent deduction", () => {
    expect(computeDailyWage(600, "full").payable).toBe(600);
    expect(computeDailyWage(600, "half").payable).toBe(300);
    expect(computeDailyWage(600, "leave").payable).toBe(0);
    expect(computeDailyWage(600, undefined).unmarked).toBe(true);
  });

  it("flags unmarked working days and skips Sundays", () => {
    const summary = findUnmarkedAttendance({
      employees: [
        { id: "e1", name: "Ravi", joiningDate: "2025-01-01", leavingDate: null },
        { id: "e2", name: "Meena", joiningDate: "2026-12-15", leavingDate: null },
      ],
      records: [{ employeeId: "e1", date: "2026-12-14" }],
      dates: ["2026-12-13", "2026-12-14", "2026-12-15"], // Dec 13 is Sunday
    });
    // Dec 13 (Sun) skipped, Dec 14 e1 marked & e2 not yet joined -> 0 unmarked; Dec 15 both unmarked
    expect(summary).toEqual([
      {
        date: "2026-12-15",
        unmarked: [
          { id: "e1", name: "Ravi" },
          { id: "e2", name: "Meena" },
        ],
      },
    ]);
  });
});

import {
  computeWeeklyRangePayroll,
  datesInRange,
  isDateInWeeklySchedule,
  isFirstWeekRange,
  monToSunWeek,
  monthsInRange,
} from "./calc";

describe("calendar weekly pay with Sunday holiday / special rate", () => {
  it("computes Mon–Sun date range and treats Sunday as holiday by default", () => {
    expect(monToSunWeek("2026-06-10")).toEqual({ start: "2026-06-08", end: "2026-06-14" });
    expect(datesInRange("2026-06-08", "2026-06-14")).toHaveLength(7);

    const res = computeWeeklyRangePayroll({
      monthlyBase: 30000, // June = 30 days => ₹1000/day
      joiningDate: "2024-01-01",
      leavingDate: null,
      startDate: "2026-06-08",
      endDate: "2026-06-14",
      records: [
        { date: "2026-06-08", status: "full" },
        { date: "2026-06-09", status: "full" },
        { date: "2026-06-10", status: "half" }, // ₹500
        { date: "2026-06-11", status: "leave" }, // ₹0
        { date: "2026-06-12", status: "full" },
        { date: "2026-06-13", status: "full" },
        // 2026-06-14 (Sunday) unmarked => holiday ₹0
      ],
    });

    expect(res.monSatTotalDays).toBe(6);
    expect(res.monSatWorkedUnits).toBe(4.5);
    expect(res.regularPay).toBe(4500);
    expect(res.sundaysInRange).toBe(1);
    expect(res.sundayWorkedUnits).toBe(0);
    expect(res.sundayPay).toBe(0);
    expect(res.netPayable).toBe(4500);
  });

  it("pays Sunday at 2x double daily rate when marked present, or custom fixed rate", () => {
    const doubleRes = computeWeeklyRangePayroll({
      monthlyBase: 30000,
      joiningDate: "2024-01-01",
      leavingDate: null,
      startDate: "2026-06-08",
      endDate: "2026-06-14",
      sundayPolicy: { mode: "multiplier", multiplier: 2, fixedAmount: 0 },
      incentive: 500,
      advancesDeduction: 1000,
      records: [
        { date: "2026-06-08", status: "full" },
        { date: "2026-06-09", status: "full" },
        { date: "2026-06-10", status: "full" },
        { date: "2026-06-11", status: "full" },
        { date: "2026-06-12", status: "full" },
        { date: "2026-06-13", status: "full" },
        { date: "2026-06-14", status: "full" }, // Sunday present => 2 * 1000 = 2000
      ],
    });
    expect(doubleRes.regularPay).toBe(6000);
    expect(doubleRes.sundayPay).toBe(2000);
    expect(doubleRes.grossPay).toBe(8500);
    expect(doubleRes.netPayable).toBe(7500);

    const halfSunFixed = computeWeeklyRangePayroll({
      monthlyBase: 30000,
      joiningDate: "2024-01-01",
      leavingDate: null,
      startDate: "2026-06-08",
      endDate: "2026-06-14",
      sundayPolicy: { mode: "fixed", multiplier: 2, fixedAmount: 1500 },
      records: [{ date: "2026-06-14", status: "half" }], // 6 unmarked Mon-Sat = 6000 + half Sunday fixed (750)
    });
    expect(halfSunFixed.monSatUnmarkedDays).toBe(6);
    expect(halfSunFixed.sundayHalfDays).toBe(1);
    expect(halfSunFixed.sundayPay).toBe(750);
    expect(halfSunFixed.netPayable).toBe(6750);
  });

  it("handles month-boundary custom ranges accurately", () => {
    // 2026-06-29 Mon (June=30d, ₹1000/d) .. 2026-07-05 Sun (July=31d, ₹967.74/d)
    const cross = computeWeeklyRangePayroll({
      monthlyBase: 30000,
      joiningDate: "2024-01-01",
      leavingDate: null,
      startDate: "2026-06-29",
      endDate: "2026-07-05",
      records: [{ date: "2026-07-05", status: "full" }],
    });
    expect(cross.regularPay).toBe(5870.97); // 2*1000 + 4*(30000/31)
    expect(cross.sundayPay).toBe(1935.48); // 2*(30000/31)
    expect(monthsInRange("2026-06-29", "2026-07-05")).toEqual(["2026-06", "2026-07"]);
  });

  it("detects first-week ranges including Sunday 1st grace and reduces PF, emergency, C/F, advances", () => {
    expect(isFirstWeekRange("2026-12-01", "2026-12-12")).toBe(true);
    expect(isFirstWeekRange("2026-11-02", "2026-11-08")).toBe(true); // Nov 1 2026 is Sunday
    expect(isFirstWeekRange("2026-12-14", "2026-12-20")).toBe(false);
    expect(isDateInWeeklySchedule("2026-11-01", "2026-11-02", "2026-11-08")).toBe(true);
    expect(isDateInWeeklySchedule("2026-12-01", "2026-12-14", "2026-12-20")).toBe(false);

    // 1 to 12 Dec (11 Mon-Sat days @ 31000/31 = 1000/d => 11000 regularPay)
    const res = computeWeeklyRangePayroll({
      monthlyBase: 31000,
      joiningDate: "2024-01-01",
      leavingDate: null,
      startDate: "2026-12-01",
      endDate: "2026-12-12",
      pfDeduction: 1800,
      carryForward: 1200,
      emergencyDeduction: 1000,
      incentive: 500,
      advancesDeduction: 1500,
      records: [],
    });
    expect(res.regularPay).toBe(11000);
    expect(res.pfDeduction).toBe(1800);
    expect(res.carryForward).toBe(1200);
    expect(res.basePayAfterCarry).toBe(9800);
    expect(res.emergencyDeduction).toBe(1000);
    expect(res.advancesDeduction).toBe(1500);
    expect(res.netPayable).toBe(6000); // 11000 + 500 - 1800 - 1200 - 1000 - 1500
    expect(res.shortfall).toBe(0);

    // Clamps at 0 and reports shortfall when deductions exceed earnings
    const over = computeWeeklyRangePayroll({
      monthlyBase: 3100,
      joiningDate: "2024-01-01",
      leavingDate: null,
      startDate: "2026-12-01",
      endDate: "2026-12-05", // 5 Mon-Sat days => ₹500
      pfDeduction: 600,
      emergencyDeduction: 400,
      records: [],
    });
    expect(over.netPayable).toBe(0);
    expect(over.shortfall).toBe(500);
  });
});
