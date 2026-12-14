import { useEffect, useState } from "react";
import { onAuthStateChanged, type User } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";

export type Role = "owner" | "manager" | null;

export function useAuth() {
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<Role>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    return onAuthStateChanged(auth, async (u) => {
      setUser(u);
      if (u?.uid) {
        try {
          const snap = await getDoc(doc(db, "users", u.uid));
          setRole((snap.data()?.["role"] as Role) ?? null);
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
