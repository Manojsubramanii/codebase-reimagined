import { createFileRoute } from "@tanstack/react-router";
import { AttendanceWorkspace } from "@/components/AttendanceWorkspace";
import { pageHead } from "@/components/ui-bits";

export const Route = createFileRoute("/_app/hr-attendance")({
  head: pageHead("HR Staff Attendance", "Daily attendance workspace for Maayon HR staff."),
  component: () => <AttendanceWorkspace staff />,
});