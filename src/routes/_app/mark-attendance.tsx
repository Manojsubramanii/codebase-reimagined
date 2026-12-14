import { createFileRoute, redirect } from "@tanstack/react-router";
import { AttendanceBoard } from "@/components/AttendanceBoard";
import { pageHead } from "@/components/ui-bits";
import { currentUser } from "@/lib/db";

export const Route = createFileRoute("/_app/mark-attendance")({
  ssr: false,
  head: pageHead("Mark Attendance", "Mark attendance for Maayon employees on any date."),
  beforeLoad: () => {
    const u = currentUser();
    const roles = (u?.roles ?? []) as string[];
    // Owner only. Anyone else goes back to the attendance overview.
    if (!u || !roles.includes("owner")) {
      throw redirect({ to: "/owner/attendance" });
    }
  },
  component: () => <AttendanceBoard isOwner embedded />,
});