import { createFileRoute, redirect } from "@tanstack/react-router";
import { getSession } from "@/lib/db";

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
    throw redirect({ to: getSession() ? "/dashboard" : "/login", replace: true });
  },
  component: () => null,
});
