import { createFileRoute, redirect } from "@tanstack/react-router";
import { currentUser } from "@/lib/db";
import { AttendanceBoard } from "../components/AttendanceBoard";

export const Route = createFileRoute("/hr")({
  ssr: false,
  beforeLoad: () => {
    const u = currentUser();
    const roles = (u?.roles ?? []) as string[];
    // HR can open this page; the owner can too, for previewing.
    if (!u || !(roles.includes("hr") || roles.includes("owner"))) {
      throw redirect({ to: "/login" });
    }
  },
  component: HrAttendancePage,
});

// HR page: mark attendance for today or any past day (never a future day)
function HrAttendancePage() {
  return <AttendanceBoard isOwner={false} badge="HR" />;
}
