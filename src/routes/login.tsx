import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import {
  GoogleAuthProvider,
  inMemoryPersistence,
  setPersistence,
  signInWithPopup,
  signOut,
} from "firebase/auth";
import logo from "@/assets/Group-3.png";
import { startSession } from "@/lib/db";
import { auth } from "@/lib/firebase";

export const Route = createFileRoute("/login")({
  component: LoginPage,
});

// Only these Google accounts can sign in. Write emails in lowercase.
const allowedUsers = {
  "themaayongroup@gmail.com": { role: "owner", name: "Admin", roles: ["owner"] },
  "adminmaayon@gmail.com": {
    role: "owner",
    name: "Admin",
    roles: ["owner", "hr", "manager"],
  },
  "krishnamillravi@gmail.com": { role: "manager", name: "Manager", roles: ["manager"] },
  "krishnatraderstvk@gmail.com": { role: "hr", name: "HR", roles: ["hr"] },
} as const;

const roleRoutes = {
  owner: "/dashboard",
  hr: "/hr",
  manager: "/manager",
} as const;

function LoginPage() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleGoogleLogin = async () => {
    setError("");
    setLoading(true);

    try {
      // Keep the sign-in in memory only: closing or reloading the page signs out
      await setPersistence(auth, inMemoryPersistence);

      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });

      const { user } = await signInWithPopup(auth, provider);
      const email = user.email?.trim().toLowerCase() ?? "";
      const access = allowedUsers[email as keyof typeof allowedUsers];

      if (!access) {
        await signOut(auth);
        setError(`${email} is not authorised to use this system.`);
        return;
      }

      // Check that these fields match what your startSession() expects
      const sessionUser = {
        uid: user.uid,
        email,
        name: access.name,
        role: access.role,
        roles: access.roles,
      };
      startSession(sessionUser, false);

      await navigate({ to: roleRoutes[access.role] });
    } catch (err: unknown) {
      console.error("login error:", err);
      const code =
        typeof err === "object" && err !== null && "code" in err
          ? String(err.code)
          : "";

      if (code === "auth/popup-closed-by-user") {
        setError("Sign-in was cancelled.");
      } else if (code === "auth/popup-blocked") {
        setError("Allow pop-ups for this site, then try again.");
      } else if (code === "auth/unauthorized-domain") {
        const host = typeof window !== "undefined" ? window.location.hostname : "";
        setError(
          host
            ? `Domain "${host}" is not added to Firebase Authorised Domains (Authentication → Settings → Authorized domains).`
            : "This website is not added to Firebase authorised domains.",
        );
      } else if (
        code === "auth/invalid-api-key" ||
        code === "auth/api-key-not-valid.-please-pass-a-valid-api-key."
      ) {
        setError("Firebase is not configured. Set the VITE_FIREBASE_* environment variables.");
      } else {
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
          <p className="mt-2 text-sm text-muted-foreground">
            People & Pay Management
          </p>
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