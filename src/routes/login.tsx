import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import {
  browserLocalPersistence,
  browserSessionPersistence,
  setPersistence,
} from "firebase/auth";
import { loginUser } from "@/services/authService";
import logo from "@/assets/Group-3.png";
import { startSession } from "@/lib/db";
// @ts-ignore -- the JavaScript Firebase module has no declaration file.
import { auth } from "@/lib/firebase";

export const Route = createFileRoute("/login")({
  component: LoginPage,
});

const roleRoutes = {
  owner: "/dashboard",
  hr: "/hr",
  manager: "/manager",
} as const;

const REMEMBER_EMAIL_KEY = "maayon_remembered_email";

function readSavedEmail(): string {
  try {
    return localStorage.getItem(REMEMBER_EMAIL_KEY) ?? "";
  } catch {
    return "";
  }
}

function LoginPage() {
  const navigate = useNavigate();

  const [email, setEmail] = useState(readSavedEmail);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  // Ticked by default. If an email was saved before, it was ticked then too.
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleLogin = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      // Ticked: stay signed in after the browser is closed.
      // Not ticked: sign out when the browser tab/window is closed.
      // This must run before the sign-in.
      try {
        await setPersistence(
          auth,
          rememberMe ? browserLocalPersistence : browserSessionPersistence,
        );
      } catch (persistErr) {
        console.warn("could not set persistence:", persistErr);
      }

      const user = await loginUser(email, password);

      // Remember only the email (never the password)
      try {
        if (rememberMe) localStorage.setItem(REMEMBER_EMAIL_KEY, email);
        else localStorage.removeItem(REMEMBER_EMAIL_KEY);
      } catch {
        /* storage not available */
      }

      // Save the session so the dashboard's route guard recognises the user
      startSession(user, rememberMe);

      const target = roleRoutes[user.role];
      if (!target) {
        setError(`No page set for role "${user.role}"`);
        return;
      }

      await navigate({ to: target });
    } catch (err: unknown) {
      console.error("login error:", err);

      const code =
        typeof err === "object" && err !== null && "code" in err
          ? String(err.code)
          : "";

      const message =
        err instanceof Error ? err.message : "Unable to login.";

      if (code === "auth/invalid-credential") {
        setError("Incorrect email or password.");
      } else if (code === "auth/too-many-requests") {
        setError("Too many attempts. Try again later.");
      } else {
        setError(message);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <div className="w-full max-w-md rounded-2xl bg-card p-8 border border-border shadow-card">

        <div className="mb-8 text-center">
          <img
            src={logo}
            alt=""
            className="mx-auto h-20 w-auto"
          />
          <h1 className="mt-3 text-2xl font-bold text-primary">
            Maayon Groups
          </h1>
          <p className="text-sm font-medium text-foreground">
            Krishna Traders
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            People & Pay Management
          </p>
        </div>

        <div className="mb-6">
          <h2 className="text-2xl font-semibold text-primary">
            Welcome Back
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Sign in to continue to your account
          </p>
        </div>

        <form onSubmit={handleLogin} className="space-y-5">
          <div>
            <label htmlFor="email" className="mb-2 block text-sm font-medium">
              Email Address
            </label>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Enter your email"
              className="w-full rounded-lg border p-3 outline-none border-input bg-card focus:border-primary focus:ring-2 focus:ring-ring/30"
              required
            />
          </div>

          <div>
            <label htmlFor="password" className="mb-2 block text-sm font-medium">
              Password
            </label>

            <div className="relative">
              <input
                id="password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full rounded-lg border p-3 pr-20 outline-none border-input bg-card focus:border-primary focus:ring-2 focus:ring-ring/30"
                required
              />

              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-primary"
              >
                {showPassword ? "Hide" : "Show"}
              </button>
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-sm text-foreground">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="size-4 rounded border-input accent-[var(--primary,#510A06)]"
            />
            Remember me
          </label>

          {error && (
            <div className="rounded-lg bg-danger-soft p-3 text-sm text-destructive">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-primary p-3 font-semibold text-primary-foreground transition hover:bg-primary/90 disabled:opacity-60"
          >
            {loading ? "Signing in..." : "Login"}
          </button>
        </form>

        <p className="mt-8 text-center text-xs text-muted-foreground">
          MAAYON People & Pay Management System
        </p>
      </div>
    </div>
  );
}