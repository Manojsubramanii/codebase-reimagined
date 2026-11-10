import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { currentUser } from "@/lib/db";

export const Route = createFileRoute("/_app")({
  ssr: false,
  beforeLoad: () => {
    const u = currentUser();
    if (!u) throw redirect({ to: "/login" });
    // Phase 1: only the Owner application exists.
    if (!u.roles.includes("owner")) throw redirect({ to: "/login" });
  },
  component: () => (
    <AppShell>
      <Outlet />
    </AppShell>
  ),
});
