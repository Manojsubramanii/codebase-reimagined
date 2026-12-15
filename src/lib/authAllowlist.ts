export const allowedUsers = {
  "themaayongroup@gmail.com": { role: "owner", name: "Admin", roles: ["owner"] },
  "adminmaayon@gmail.com": {
    role: "owner",
    name: "Admin",
    roles: ["owner", "hr", "manager"],
  },
  "krishnamillravi@gmail.com": { role: "manager", name: "Manager", roles: ["manager"] },
  "krishnatraderstvk@gmail.com": { role: "hr", name: "HR", roles: ["hr"] },
} as const;

export const roleRoutes = {
  owner: "/dashboard",
  hr: "/hr",
  manager: "/manager",
} as const;

export function getAllowedAccess(email: string | null | undefined) {
  const normalized = (email ?? "").trim().toLowerCase();
  if (!normalized) return null;
  if (!Object.prototype.hasOwnProperty.call(allowedUsers, normalized)) return null;
  return {
    email: normalized,
    ...allowedUsers[normalized as keyof typeof allowedUsers],
  };
}
