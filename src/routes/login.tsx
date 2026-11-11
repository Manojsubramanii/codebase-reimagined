import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { loginUser } from "@/services/authService";
import logo from "@/assets/Group-3.png";
import { startSession } from "@/lib/db";

export const Route = createFileRoute("/login")({
  component: LoginPage,
});

const roleRoutes = {
  owner: "/dashboard",
  hr: "/hr",
  manager: "/manager",
} as const;

function LoginPage() {
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleLogin = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const user = await loginUser(email, password);

      // Save the session so the dashboard's route guard recognises the user
      startSession(user);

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
            <label className="mb-2 block text-sm font-medium">
              Email Address
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Enter your email"
              className="w-full rounded-lg border p-3 outline-none border-input bg-card focus:border-primary focus:ring-2 focus:ring-ring/30"
              required
            />
          </div>

          <div>
            <label className="mb-2 block text-sm font-medium">
              Password
            </label>

            <div className="relative">
              <input
                type={showPassword ? "text" : "password"}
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