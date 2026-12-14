import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { PageHeader } from "@/components/AppShell";
import { EmployeeForm } from "@/components/EmployeeForm";

export const Route = createFileRoute("/_app/employees/new")({
  head: () => ({
    meta: [
      { title: "Add Employee – Maayon HR" },
      { name: "description", content: "Register a new Maayon employee." },
      { property: "og:title", content: "Add Employee – Maayon HR" },
      { property: "og:description", content: "Register a new Maayon employee." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: NewEmployeePage,
});

function NewEmployeePage() {
  const navigate = useNavigate();
  return (
    <>
      <PageHeader title="Add Employee" subtitle="Fields marked * are required" />
      <EmployeeForm onSaved={(id) => navigate({ to: "/employees/$id", params: { id } })} />
    </>
  );
}
