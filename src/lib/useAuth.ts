import { useEffect, useState } from "react";
import { onAuthStateChanged, type User } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { getAllowedAccess, normalizeAppRole, type AppRole } from "@/lib/authAllowlist";
import { auth, db } from "@/lib/firebase";

export type Role = AppRole | null;

export function useAuth() {
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<Role>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    return onAuthStateChanged(auth, async (u) => {
      setUser(u);
      if (u?.uid) {
        const allowlistRole = getAllowedAccess(u.email)?.role ?? null;
        if (allowlistRole) {
          setRole(allowlistRole);
          setReady(true);
          return;
        }
        try {
          const snap = await getDoc(doc(db, "users", u.uid));
          const data = snap.exists() ? snap.data() : undefined;
          const isActive = data?.["active"] !== false;
          setRole(isActive ? normalizeAppRole(data?.["role"]) : null);
        } catch {
          setRole(null);
        }
      } else {
        setRole(null);
      }
      setReady(true);
    });
  }, []);

  return { user, role, ready };
}
