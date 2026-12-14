
export type UserRole = "owner" | "hr" | "manager";

export interface AppUser {
  uid: string;
  name: string;
  email: string;
  role: UserRole;
  active: boolean;
}
