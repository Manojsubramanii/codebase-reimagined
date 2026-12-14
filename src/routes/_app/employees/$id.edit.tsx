import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { PageHeader, EmptyState } from "@/components/AppShell";
import { EmployeeForm } from "@/components/EmployeeForm";
import { useEmployees } from "@/services/employeeService";
import { Users } from "lucide-react";

export const Route = createFileRoute("/_app/employees/$id/edit")({
  head: () => ({
    meta: [
      { title: "Edit Employee – Maayon HR" },
      { name: "description", content: "Edit Maayon employee details." },
      { property: "og:title", content: "Edit Employee – Maayon HR" },
      { property: "og:description", content: "Edit Maayon employee details." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Edit,
});

function Edit() {
  const { id } = Route.useParams();
  const navigate = useNavigate();
  const { items, loading } = useEmployees();

  if (loading) return <p className="text-muted-foreground">Loading...</p>;

  const rec = items.find((r) => r.employee.id === id);
  if (!rec)
    return (
      <EmptyState
        icon={Users}
        title="Employee not found"
        action={
          <Link className="text-primary underline" to="/employees">
            Back to employees
          </Link>
        }
      />
    );

  return (
    <>
      <PageHeader title={`Edit ${rec.employee.name}`} />
      <EmployeeForm
        key={rec.employee.updatedAt}
        employee={rec.employee}
        settings={rec.settings}
        role={rec.role}
        onSaved={() => navigate({ to: "/employees/$id", params: { id } })}
      />
    </>
  );
}
