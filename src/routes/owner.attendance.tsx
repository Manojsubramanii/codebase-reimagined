import { createFileRoute, redirect } from "@tanstack/react-router";
import { currentUser } from "@/lib/db";
import { AttendanceBoard } from "@/components/AttendanceBoard";

export const Route = createFileRoute("/owner/attendance")({
  ssr: false,
  beforeLoad: () => {
    const u = currentUser();
    const roles = (u?.roles ?? []) as string[];
    // Owner only
    if (!u || !roles.includes("owner")) {
      throw redirect({ to: "/login" });
    }
  },
  component: OwnerAttendancePage,
});

// Owner page: choose any date and mark attendance
function OwnerAttendancePage() {
  return <AttendanceBoard isOwner badge="OWNER" />;
}