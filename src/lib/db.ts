import { useSyncExternalStore } from "react";
import type { DB, Role } from "./types";
import { clearWeeklyWaHandoff } from "./weeklyWaHandoff";

/**
 * Local data layer (no cloud). All reads/writes go through this module so it
 * can later be swapped for a server database without touching screens.
 */
const KEY = "maayon_hr_db_v1";
const SESSION_KEY = "maayon_hr_session";
const SESSION_EXPIRES_KEY = "maayon_hr_session_expires_at";
export const SESSION_TIMEOUT_MS = 30 * 60 * 1000; // 30 minutes

const empty = (): DB => ({
  version: 1,
  users: [],
  userRoles: [],
  employees: [],
  salarySettings: [],
  emergencyAdvances: [],
  emergencyRepayments: [],
  attendance: [],
  dailyWages: [],
  weeklyWages: [],
  previousAmounts: [],
  payroll: [],
  auditLogs: [],
  business: { name: "MAAYON", address: "", phone: "" },
});

const SERVER = empty();
let cache: DB | null = null;
const listeners = new Set<() => void>();

function load(): DB {
  if (typeof window === "undefined") return SERVER;
  if (cache) return cache;
  try {
    const raw = localStorage.getItem(KEY);
    cache = raw ? { ...empty(), ...JSON.parse(raw) } : empty();
  } catch {
    cache = empty();
  }
  return cache!;
}

export const getDB = load;

export function mutate(fn: (draft: DB) => void, audit?: { action: string; detail: string }) {
  const next: DB = structuredClone(load());
  fn(next);
  if (audit) {
    next.auditLogs.unshift({
      id: uid(),
      userId: getSession(),
      createdAt: new Date().toISOString(),
      ...audit,
    });
    next.auditLogs = next.auditLogs.slice(0, 500);
  }
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    throw new Error("Device storage is full. Try a smaller photo.");
  }
  cache = next;
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useDB(): DB {
  return useSyncExternalStore(subscribe, load, () => SERVER);
}

export const uid = (): string => {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  // Fallback for non-secure pages (e.g. http://192.168.x.x)
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
};

// ---------- Auth ----------
async function hash(password: string, salt: string) {
  const buf = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(salt + ":" + password),
  );
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function readRawSession(): { id: string | null; storage: Storage | null } {
  if (typeof window === "undefined") return { id: null, storage: null };
  const ss = sessionStorage.getItem(SESSION_KEY);
  if (ss) return { id: ss, storage: sessionStorage };
  const ls = localStorage.getItem(SESSION_KEY);
  if (ls) return { id: ls, storage: localStorage };
  return { id: null, storage: null };
}

export function isSessionExpired(now = Date.now()): boolean {
  if (typeof window === "undefined") return false;
  const { id, storage } = readRawSession();
  if (!id || !storage) return false;
  const rawExp = storage.getItem(SESSION_EXPIRES_KEY);
  if (!rawExp) return false;
  const exp = Number(rawExp);
  return Number.isFinite(exp) && now > exp;
}

export function touchSession(now = Date.now()): void {
  if (typeof window === "undefined") return;
  const { id, storage } = readRawSession();
  if (!id || !storage) return;
  storage.setItem(SESSION_EXPIRES_KEY, String(now + SESSION_TIMEOUT_MS));
}

// The session lives in localStorage when "Remember me" is ticked (survives closing
// the browser) and in sessionStorage when it is not (gone when the tab closes).
// Either way, the session expires automatically after 30 minutes of inactivity.
export function getSession(): string | null {
  if (typeof window === "undefined") return null;
  const { id, storage } = readRawSession();
  if (!id || !storage) return null;
  if (isSessionExpired()) {
    signOut();
    return null;
  }
  if (!storage.getItem(SESSION_EXPIRES_KEY)) {
    storage.setItem(SESSION_EXPIRES_KEY, String(Date.now() + SESSION_TIMEOUT_MS));
  }
  return id;
}
export function currentUser() {
  const id = getSession();
  const db = load();
  const user = db.users.find((u) => u.id === id);
  if (!user) return null;
  const roles = db.userRoles.filter((r) => r.userId === id).map((r) => r.role);
  return { ...user, roles };
}
export const hasRole = (role: Role) => !!currentUser()?.roles.includes(role);

export async function createOwner(name: string, email: string, password: string) {
  if (load().users.length) throw new Error("An owner account already exists.");
  const salt = uid();
  const id = uid();
  const passwordHash = await hash(password, salt);
  mutate(
    (d) => {
      d.users.push({
        id,
        name,
        email: email.toLowerCase(),
        passwordHash,
        salt,
        createdAt: new Date().toISOString(),
      });
      d.userRoles.push({ id: uid(), userId: id, role: "owner" });
    },
    { action: "Owner account created", detail: name },
  );
  localStorage.setItem(SESSION_KEY, id);
  localStorage.setItem(SESSION_EXPIRES_KEY, String(Date.now() + SESSION_TIMEOUT_MS));
}

export async function signIn(email: string, password: string) {
  const u = load().users.find((x) => x.email === email.toLowerCase());
  if (!u || (await hash(password, u.salt)) !== u.passwordHash)
    throw new Error("Wrong email or password.");
  localStorage.setItem(SESSION_KEY, u.id);
  localStorage.setItem(SESSION_EXPIRES_KEY, String(Date.now() + SESSION_TIMEOUT_MS));
  listeners.forEach((l) => l());
}

export function signOut() {
  localStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(SESSION_EXPIRES_KEY);
  sessionStorage.removeItem(SESSION_KEY);
  sessionStorage.removeItem(SESSION_EXPIRES_KEY);
  clearWeeklyWaHandoff();
  listeners.forEach((l) => l());
}

// Called after a successful Firebase login so the app's route guard
// (currentUser) recognises the user.
// remember = true  -> stay signed in after the browser is closed
// remember = false -> signed out when the tab/window is closed
export function startSession(
  profile: {
    uid: string;
    name: string;
    email: string | null;
    role: string;
    roles?: readonly string[];
  },
  remember = true,
) {
  mutate((d) => {
    const email = (profile.email ?? "").toLowerCase();
    const existing = d.users.find((u) => u.id === profile.uid);

    if (existing) {
      existing.name = profile.name;
      existing.email = email;
    } else {
      d.users.push({
        id: profile.uid,
        name: profile.name,
        email,
        passwordHash: "",
        salt: "",
        createdAt: new Date().toISOString(),
      });
    }

    const roles = profile.roles?.length ? profile.roles : [profile.role];
    d.userRoles = d.userRoles.filter((r) => r.userId !== profile.uid);
    for (const r of roles) {
      d.userRoles.push({ id: uid(), userId: profile.uid, role: r as Role });
    }
  });

  const keep = remember ? localStorage : sessionStorage;
  const drop = remember ? sessionStorage : localStorage;
  keep.setItem(SESSION_KEY, profile.uid);
  keep.setItem(SESSION_EXPIRES_KEY, String(Date.now() + SESSION_TIMEOUT_MS));
  drop.removeItem(SESSION_KEY);
  drop.removeItem(SESSION_EXPIRES_KEY);
  listeners.forEach((l) => l());
}

// ---------- Backup ----------
export const exportDB = () => JSON.stringify(load(), null, 2);
export function importDB(json: string) {
  const data = JSON.parse(json);
  if (!data || !Array.isArray(data.users) || !Array.isArray(data.employees))
    throw new Error("This is not a Maayon backup file.");
  mutate(
    (d) => {
      Object.assign(d, empty(), data);
    },
    { action: "Backup restored", detail: "Data replaced from file" },
  );
}
