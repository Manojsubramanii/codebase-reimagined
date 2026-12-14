export type Role = "owner" | "hr" | "hr_staff" | "manager";
export type SalaryType = "A" | "B" | "C" | "D" | "E";
export type AttendanceType = "full_day" | "half_day" | "leave";
export type PaymentStatus = "pending" | "paid";

export interface User {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  salt: string;
  createdAt: string;
}
export interface UserRole {
  id: string;
  userId: string;
  role: Role;
}
export interface Employee {
  id: string;
  name: string;
  address: string;
  phone: string;
  dob: string;
  joiningDate: string;
  leavingDate: string | null;
  photo: string | null; // compressed data URL
  createdAt: string;
  updatedAt: string;
}
export interface SalarySettings {
  employeeId: string;
  salaryType: SalaryType;
  monthlyBase: number | null;
  pfApplicable: boolean;
  pfAmount: number | null;
  dailyRate: number | null;
  weeklyRate: number | null;
  advanceLimit: number;
  updatedAt: string;
}
export interface EmergencyAdvance {
  id: string;
  employeeId: string;
  amount: number;
  monthlyRepayment: number;
  durationMonths: number;
  startMonth: string; // YYYY-MM
  createdAt: string;
}
export interface EmergencyRepayment {
  id: string;
  advanceId: string;
  employeeId: string;
  month: string; // YYYY-MM, unique per advance
  amount: number;
  createdAt: string;
}
export interface Attendance {
  id: string;
  employeeId: string;
  date: string; // unique per employee
  type: AttendanceType;
  createdAt: string;
}
export interface DailyWagePayment {
  id: string;
  employeeId: string;
  date: string;
  rate: number;
  days: number;
  amount: number;
  status: PaymentStatus;
  confirmed: boolean;
  createdAt: string;
}
export interface WeeklyWagePayment {
  id: string;
  employeeId: string;
  weekStart: string;
  weekEnd: string;
  rate: number;
  amount: number;
  status: PaymentStatus;
  confirmed: boolean;
  createdAt: string;
}
export interface PreviousAmountTransaction {
  id: string;
  employeeId: string;
  date: string;
  amount: number;
  deductedInPayrollId: string | null;
  createdAt: string;
}
export interface MonthlyPayroll {
  id: string;
  employeeId: string;
  month: string; // unique per employee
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
  status: "draft" | "published" | "paid";
  paidOn: string | null;
  createdAt: string;
}
export interface AuditLog {
  id: string;
  userId: string | null;
  action: string;
  detail: string;
  createdAt: string;
}
export interface Business {
  name: string;
  address: string;
  phone: string;
}

export interface DB {
  version: 1;
  users: User[];
  userRoles: UserRole[];
  employees: Employee[];
  salarySettings: SalarySettings[];
  emergencyAdvances: EmergencyAdvance[];
  emergencyRepayments: EmergencyRepayment[];
  attendance: Attendance[];
  dailyWages: DailyWagePayment[];
  weeklyWages: WeeklyWagePayment[];
  previousAmounts: PreviousAmountTransaction[];
  payroll: MonthlyPayroll[];
  auditLogs: AuditLog[];
  business: Business;
}

export const SALARY_TYPES: Record<SalaryType, string> = {
  A: "Type A – Monthly Salary Only",
  B: "Type B – Monthly + Daily Wages",
  C: "Type C – Monthly + Weekly Wages",
  D: "Type D – Daily Wages Only",
  E: "Type E – Weekly Wages Only",
};
export const SALARY_TYPE_SHORT: Record<SalaryType, string> = {
  A: "Monthly",
  B: "Monthly + Daily",
  C: "Monthly + Weekly",
  D: "Daily",
  E: "Weekly",
};

export const fieldsFor = (t: SalaryType) => ({
  monthly: t === "A" || t === "B" || t === "C",
  daily: t === "B" || t === "D",
  weekly: t === "C" || t === "E",
});
