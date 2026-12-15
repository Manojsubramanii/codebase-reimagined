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

import { computePayroll, weekStart, wageDays } from "./calc";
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
});
