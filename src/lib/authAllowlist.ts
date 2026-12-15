export type AppRole = "owner" | "hr" | "manager";

export const allowedUsers = {
  "themaayongroup@gmail.com": {
    role: "owner" as const,
    name: "Admin",
    roles: ["owner", "hr", "manager"] as const,
  },
  "adminmaayon@gmail.com": {
    role: "owner" as const,
    name: "Admin",
    roles: ["owner", "hr", "manager"] as const,
  },
  "krishnamillravi@gmail.com": {
    role: "manager" as const,
    name: "Manager",
    roles: ["manager"] as const,
  },
  "krishnatraderstvk@gmail.com": {
    role: "hr" as const,
    name: "HR",
    roles: ["hr"] as const,
  },
} as const;

export const roleRoutes: Record<AppRole, "/dashboard" | "/hr" | "/manager"> = {
  owner: "/dashboard",
  hr: "/hr",
  manager: "/manager",
};

export function normalizeAppRole(raw: unknown): AppRole | null {
  const value = String(raw ?? "")
    .trim()
    .toLowerCase();
  if (value === "owner" || value === "admin" || value === "superadmin" || value === "super_admin") {
    return "owner";
  }
  if (value === "hr" || value === "hr_staff") return "hr";
  if (value === "manager") return "manager";
  return null;
}

export function rolesForPrimaryRole(role: AppRole): readonly AppRole[] {
  if (role === "owner") return ["owner", "hr", "manager"];
  return [role];
}

export function getAllowedAccess(email: string | null | undefined) {
  const normalized = (email ?? "").trim().toLowerCase();
  if (!normalized) return null;
  if (!Object.prototype.hasOwnProperty.call(allowedUsers, normalized)) return null;
  return {
    email: normalized,
    ...allowedUsers[normalized as keyof typeof allowedUsers],
  };
}
