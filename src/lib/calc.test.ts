import { describe, expect, it } from "vitest";
import { eligibleBaseSalary, eligibleDays, emergencyStatus, leaveDeduction, scheduledEmergency } from "./calc";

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
  const adv = { id: "a", employeeId: "e", amount: 5000, monthlyRepayment: 1000, durationMonths: 5, startMonth: "2026-01", createdAt: "" };
  const rep = (month: string) => ({ id: month, advanceId: "a", employeeId: "e", month, amount: 1000, createdAt: "" });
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

import { computePayroll, weekStart, wageDays, resolveEmployeeBaseSalary, splitSalaryIntoFour, fourWeekRange } from "./calc";
describe("monthly payroll", () => {
  it("30000 base, June, 1 full + 2 half leave, PF 1800, previous 500, emergency 1000", () => {
    const r = computePayroll({ base: 30000, pf: 1800, joining: "2024-01-01", leaving: null, month: "2026-06", fullLeave: 1, halfLeave: 2, previous: 500, emergency: 1000 });
    expect(r.leaveDeduction).toBe(2000);
    expect(r.netSalary).toBe(24700);
  });
  it("net never goes below zero", () => {
    expect(computePayroll({ base: 3000, pf: 0, joining: "2024-01-01", leaving: null, month: "2026-06", fullLeave: 0, halfLeave: 0, previous: 9000, emergency: 0 }).netSalary).toBe(0);
  });
  it("no PF for a month with no employment", () => {
    expect(computePayroll({ base: 30000, pf: 1800, joining: "2026-07-01", leaving: null, month: "2026-06", fullLeave: 0, halfLeave: 0, previous: 0, emergency: 0 }).pf).toBe(0);
  });
  it("half day counts as half a wage day", () => {
    expect(wageDays("half_day")).toBe(0.5);
    expect(wageDays("leave")).toBe(0);
  });
  it("week starts on Monday", () => {
    expect(weekStart("2026-11-05")).toBe("2026-11-02");
  });
  it("resolves monthly, weekly, and daily employee salary settings", () => {
    expect(resolveEmployeeBaseSalary({ monthlyBase: 9500, weeklyRate: null, dailyRate: null }, 31)).toBe(9500);
    expect(resolveEmployeeBaseSalary({ monthlyBase: null, weeklyRate: 2000, dailyRate: null }, 31)).toBe(8000);
    expect(resolveEmployeeBaseSalary({ monthlyBase: null, weeklyRate: null, dailyRate: 400 }, 30)).toBe(12000);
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
    expect((oddSplit[1] ?? 0) + (oddSplit[2] ?? 0) + (oddSplit[3] ?? 0) + (oddSplit[4] ?? 0)).toBe(10001);
    expect(fourWeekRange(1, 31)).toEqual({ from: 1, to: 7 });
    expect(fourWeekRange(2, 31)).toEqual({ from: 8, to: 14 });
    expect(fourWeekRange(3, 31)).toEqual({ from: 15, to: 21 });
    expect(fourWeekRange(4, 31)).toEqual({ from: 22, to: 31 });
  });
});
