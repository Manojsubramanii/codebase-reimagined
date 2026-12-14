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

import {
  computePayroll,
  computeWeeklyWage,
  countWeekLeaves,
  weekStart,
  wageDays,
  resolveEmployeeBaseSalary,
  saturdayWeekRange,
  splitSalaryIntoFour,
  fourWeekRange,
} from "./calc";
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
    expect(r.incentive).toBe(0);

    const withIncentive = computePayroll({
      base: 30000,
      pf: 1800,
      joining: "2024-01-01",
      leaving: null,
      month: "2026-06",
      fullLeave: 1,
      halfLeave: 2,
      previous: 500,
      emergency: 1000,
      incentive: 1500,
    });
    expect(withIncentive.incentive).toBe(1500);
    expect(withIncentive.netSalary).toBe(26200);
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
  it("resolves monthly, weekly, and daily employee salary settings", () => {
    expect(
      resolveEmployeeBaseSalary({ monthlyBase: 9500, weeklyRate: null, dailyRate: null }, 31),
    ).toBe(9500);
    expect(
      resolveEmployeeBaseSalary({ monthlyBase: null, weeklyRate: 2000, dailyRate: null }, 31),
    ).toBe(8000);
    expect(
      resolveEmployeeBaseSalary({ monthlyBase: null, weeklyRate: null, dailyRate: 400 }, 30),
    ).toBe(12000);
    expect(resolveEmployeeBaseSalary(undefined, 31)).toBe(0);
  });
  it("splits salary into four weeks summing exactly to total", () => {
    const split = splitSalaryIntoFour(9500, [1, 2, 3, 4]);
    expect(split[1]).toBe(2375);
    expect(split[2]).toBe(2375);
    expect(split[3]).toBe(2375);
    expect(split[4]).toBe(2375);
    expect((split[1] ?? 0) + (split[2] ?? 0) + (split[3] ?? 0) + (split[4] ?? 0)).toBe(9500);
    const oddSplit = splitSalaryIntoFour(10001, [1, 2, 3, 4]);
    expect((oddSplit[1] ?? 0) + (oddSplit[2] ?? 0) + (oddSplit[3] ?? 0) + (oddSplit[4] ?? 0)).toBe(
      10001,
    );
    expect(fourWeekRange(1, 31)).toEqual({ from: 1, to: 7 });
    expect(fourWeekRange(2, 31)).toEqual({ from: 8, to: 14 });
    expect(fourWeekRange(3, 31)).toEqual({ from: 15, to: 21 });
    expect(fourWeekRange(4, 31)).toEqual({ from: 22, to: 31 });

    // December 2026 starts on Tuesday -> 1st Saturday is Dec 5
    expect(fourWeekRange(1, 31, "2026-12")).toEqual({ from: 1, to: 5 });
    expect(fourWeekRange(2, 31, "2026-12")).toEqual({ from: 6, to: 12 });
    expect(fourWeekRange(3, 31, "2026-12")).toEqual({ from: 13, to: 19 });
    expect(fourWeekRange(4, 31, "2026-12")).toEqual({ from: 20, to: 31 });

    // August 2026 starts on Saturday -> 1st Saturday is Aug 1
    expect(fourWeekRange(1, 31, "2026-08")).toEqual({ from: 1, to: 1 });
    expect(fourWeekRange(2, 31, "2026-08")).toEqual({ from: 2, to: 8 });
    expect(fourWeekRange(3, 31, "2026-08")).toEqual({ from: 9, to: 15 });
    expect(fourWeekRange(4, 31, "2026-08")).toEqual({ from: 16, to: 31 });

    // November 2026 starts on Sunday -> 1st Saturday is Nov 7
    expect(fourWeekRange(1, 30, "2026-11")).toEqual({ from: 1, to: 7 });
    expect(fourWeekRange(2, 30, "2026-11")).toEqual({ from: 8, to: 14 });
    expect(fourWeekRange(3, 30, "2026-11")).toEqual({ from: 15, to: 21 });
    expect(fourWeekRange(4, 30, "2026-11")).toEqual({ from: 22, to: 30 });
  });
});

describe("weekly Saturday payout & leave deduction", () => {
  it("computes Sunday-to-Saturday range for any day in the week", () => {
    expect(saturdayWeekRange("2026-12-13")).toEqual({ start: "2026-12-13", end: "2026-12-19" });
    expect(saturdayWeekRange("2026-12-14")).toEqual({ start: "2026-12-13", end: "2026-12-19" });
    expect(saturdayWeekRange("2026-12-19")).toEqual({ start: "2026-12-13", end: "2026-12-19" });
    expect(saturdayWeekRange("2026-12-20")).toEqual({ start: "2026-12-20", end: "2026-12-26" });
  });

  it("counts full and half leaves within the week only", () => {
    const records = [
      { employeeId: "e1", date: "2026-12-12", status: "leave" }, // prior Saturday (excluded)
      { employeeId: "e1", date: "2026-12-14", status: "leave" },
      { employeeId: "e1", date: "2026-12-15", status: "half" },
      { employeeId: "e1", date: "2026-12-16", status: "full" },
      { employeeId: "e1", date: "2026-12-20", status: "leave" }, // next Sunday (excluded)
      { employeeId: "e2", date: "2026-12-15", status: "leave" },
    ];
    expect(countWeekLeaves(records, "e1", "2026-12-13", "2026-12-19")).toEqual({
      fullLeave: 1,
      halfLeave: 1,
    });
  });

  it("deducts full and half leaves from weekly rate and never drops below 0", () => {
    expect(computeWeeklyWage(2100, 0, 0)).toEqual({
      weeklyRate: 2100,
      fullLeave: 0,
      halfLeave: 0,
      leaveDays: 0,
      deduction: 0,
      payable: 2100,
    });
    expect(computeWeeklyWage(2100, 1, 1)).toEqual({
      weeklyRate: 2100,
      fullLeave: 1,
      halfLeave: 1,
      leaveDays: 1.5,
      deduction: 450,
      payable: 1650,
    });
    expect(computeWeeklyWage(2100, 8, 0)).toEqual({
      weeklyRate: 2100,
      fullLeave: 8,
      halfLeave: 0,
      leaveDays: 8,
      deduction: 2100,
      payable: 0,
    });
  });
});

import { buildWhatsAppUrl, cleanWhatsAppPhone, formatWeeklyDeductionWhatsApp } from "./whatsapp";

describe("weekly deduction WhatsApp formatting", () => {
  it("normalizes Indian and international phone numbers for wa.me", () => {
    expect(cleanWhatsAppPhone("98765 43210")).toBe("919876543210");
    expect(cleanWhatsAppPhone("09876543210")).toBe("919876543210");
    expect(cleanWhatsAppPhone("+91 98765-43210")).toBe("919876543210");
    expect(cleanWhatsAppPhone("123")).toBe("");
    expect(buildWhatsAppUrl("9876543210", "Hello")).toBe("https://wa.me/919876543210?text=Hello");
    expect(buildWhatsAppUrl("123", "Hello")).toBeUndefined();
  });

  it("formats full English and Tamil weekly deduction payslips for WhatsApp", () => {
    const slip = {
      month: "2026-12",
      monthDays: 31,
      week: 2,
      fromDay: 1,
      toDay: 14,
      name: "Ravi",
      role: "Operator",
      phone: "9876543210",
      pf: 600,
      fullLeave: 1,
      halfLeave: 1,
      leaveDeduction: 1500,
      leaveLines: [{ date: "2026-12-03", kind: "full" as const }],
      gotLines: [{ id: "a1", date: "2026-12-05", amount: 500, note: "Tea" }],
      gotTotal: 500,
      emergencyLines: [
        {
          advanceId: "e1",
          amount: 1000,
          total: 5000,
          givenOn: "2026-11-01",
          balanceAfter: 3000,
          paused: false,
        },
      ],
      emergencyDeduction: 1000,
      total: 3600,
    };
    const enMsg = formatWeeklyDeductionWhatsApp(slip, "en");
    expect(enMsg).toContain("Weekly Deduction Payslip — Week 2");
    expect(enMsg).toContain("Employee: *Ravi* (Operator)");
    expect(enMsg).toContain("Leave (1 full, 1 half)");
    expect(enMsg).toContain("Tea");
    expect(enMsg).toContain("*Total Deductions: − ₹3,600.00*");

    const taMsg = formatWeeklyDeductionWhatsApp(slip, "ta");
    expect(taMsg).toContain("வாரப் பிடித்தச் சீட்டு — வாரம் 2");
    expect(taMsg).toContain("*மொத்தப் பிடித்தம்: − ₹3,600.00*");
  });
});
