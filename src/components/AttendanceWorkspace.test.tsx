import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AttendanceWorkspace } from "./AttendanceWorkspace";
import { getDB, mutate } from "@/lib/db";

vi.mock("@/components/AppShell", () => ({
  PageHeader: () => null,
  EmptyState: () => null,
}));
afterEach(cleanup);

describe("shared attendance records", () => {
  it("HR marking saves one record, changes it, and clears it when tapped again", () => {
    mutate((draft) => {
      draft.employees = [
        {
          id: "attendance-employee",
          name: "Attendance Employee",
          phone: "",
          address: "",
          dob: "",
          joiningDate: "2020-01-01",
          leavingDate: null,
          photo: null,
          createdAt: "",
          updatedAt: "",
        },
      ];
      draft.attendance = [];
    });
    render(<AttendanceWorkspace staff />);
    const group = within(screen.getByRole("group", { name: "Attendance Employee attendance" }));
    fireEvent.click(group.getByRole("button", { name: /^Half$/ }));
    expect(getDB().attendance.map((item) => item.type)).toEqual(["half_day"]);
    fireEvent.click(group.getByRole("button", { name: /^Leave$/ }));
    expect(getDB().attendance.map((item) => item.type)).toEqual(["leave"]);
    fireEvent.click(group.getByRole("button", { name: /^Leave$/ }));
    expect(getDB().attendance).toHaveLength(0);
  });
});
