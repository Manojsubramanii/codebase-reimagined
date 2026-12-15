import { createFileRoute, redirect } from "@tanstack/react-router";
import { roleRoutes } from "@/lib/authAllowlist";
import { currentUser } from "@/lib/db";

export const Route = createFileRoute("/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Maayon HR – Home" },
      { name: "description", content: "Maayon HR management system for owners." },
      { property: "og:title", content: "Maayon HR" },
      { property: "og:description", content: "Manage Maayon employees, attendance and payroll." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  beforeLoad: () => {
    const user = currentUser();
    if (!user) throw redirect({ to: "/login", replace: true });
    const roles = user.roles as string[];
    const target = roles.includes("owner")
      ? roleRoutes.owner
      : roles.includes("hr")
        ? roleRoutes.hr
        : roles.includes("manager")
          ? roleRoutes.manager
          : "/login";
    throw redirect({ to: target, replace: true });
  },
  component: () => null,
});
