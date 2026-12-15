import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import {
  browserSessionPersistence,
  GoogleAuthProvider,
  setPersistence,
  signInWithPopup,
  signOut,
} from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import logo from "@/assets/Group-3.png";
import {
  getAllowedAccess,
  normalizeAppRole,
  roleRoutes,
  rolesForPrimaryRole,
} from "@/lib/authAllowlist";
import { startSession } from "@/lib/db";
import { auth, db } from "@/lib/firebase";

export const Route = createFileRoute("/login")({
  component: LoginPage,
});

function LoginPage() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleGoogleLogin = async () => {
    setError("");
    setLoading(true);

    try {
      // Keep Google sign-in for the current browser session across page reloads
      await setPersistence(auth, browserSessionPersistence);

      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });

      const { user } = await signInWithPopup(auth, provider);
      const email = user.email?.trim().toLowerCase() ?? "";
      const allowlistAccess = getAllowedAccess(email);

      if (allowlistAccess) {
        startSession(
          {
            uid: user.uid,
            email,
            name: allowlistAccess.name,
            role: allowlistAccess.role,
            roles: allowlistAccess.roles,
          },
          false,
        );
        await navigate({ to: roleRoutes[allowlistAccess.role] });
        return;
      }

      // Fallback for any additional admins/users registered in Firestore `users/{uid}`
      let firestoreRole: ReturnType<typeof normalizeAppRole> = null;
      let firestoreName = "";
      let firestoreActive = true;

      try {
        const snap = await getDoc(doc(db, "users", user.uid));
        if (snap.exists()) {
          const data = snap.data();
          firestoreActive = data["active"] !== false;
          firestoreRole = normalizeAppRole(data["role"]);
          if (typeof data["name"] === "string" && data["name"].trim()) {
            firestoreName = data["name"].trim();
          }
        }
      } catch {
        // Ignore if no Firestore profile exists for an unauthorized account
      }

      if (!firestoreActive) {
        await signOut(auth);
        setError("Your account is inactive. Please contact the owner.");
        return;
      }

      if (!firestoreRole) {
        await signOut(auth);
        setError(`${email || "This account"} is not authorised to use this system.`);
        return;
      }

      startSession(
        {
          uid: user.uid,
          email,
          name:
            firestoreName ||
            user.displayName?.trim() ||
            (firestoreRole === "owner" ? "Admin" : firestoreRole.toUpperCase()),
          role: firestoreRole,
          roles: rolesForPrimaryRole(firestoreRole),
        },
        false,
      );

      await navigate({ to: roleRoutes[firestoreRole] });
    } catch (err: unknown) {
      const code = typeof err === "object" && err !== null && "code" in err ? String(err.code) : "";

      if (code === "auth/popup-closed-by-user") {
        setError("Sign-in was cancelled.");
      } else if (code === "auth/popup-blocked") {
        setError("Allow pop-ups for this site, then try again.");
      } else if (code === "auth/unauthorized-domain") {
        console.warn("Firebase unauthorized domain:", window.location.hostname);
        setError(
          `Domain "${window.location.hostname}" is not authorized in Firebase Console (hr-managment-5ed6c -> Authentication -> Settings -> Authorized domains).`,
        );
      } else if (code === "auth/operation-not-allowed") {
        console.warn("Firebase Google sign-in provider is not enabled.");
        setError("Enable Google sign-in in Firebase Console -> Authentication -> Sign-in method.");
      } else {
        console.error("login error:", err);
        setError("Unable to sign in. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <div className="w-full max-w-md rounded-2xl bg-card p-8 border border-border shadow-card">
        <div className="mb-8 text-center">
          <img src={logo} alt="" className="mx-auto h-20 w-auto" />
          <h1 className="mt-3 text-2xl font-bold text-primary">Maayon Groups</h1>
          <p className="text-sm font-medium text-foreground">Krishna Traders</p>
          <p className="mt-2 text-sm text-muted-foreground">People & Pay Management</p>
        </div>

        <div className="mb-6">
          <h2 className="text-2xl font-semibold text-primary">Welcome Back</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Sign in with your authorised Google account
          </p>
        </div>

        <div className="space-y-5">
          {error && (
            <div role="alert" className="rounded-lg bg-danger-soft p-3 text-sm text-destructive">
              {error}
            </div>
          )}

          <button
            type="button"
            onClick={handleGoogleLogin}
            disabled={loading}
            className="w-full rounded-lg bg-primary p-3 font-semibold text-primary-foreground transition hover:bg-primary/90 disabled:opacity-60"
          >
            {loading ? "Signing in..." : "Sign in with Google"}
          </button>
        </div>

        <p className="mt-8 text-center text-xs text-muted-foreground">
          MAAYON People & Pay Management System
        </p>
      </div>
    </div>
  );
}
