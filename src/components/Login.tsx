import { useEffect, useState } from "react";
import { useAuth } from "../contexts/AuthContext";
import { ShoppingCart } from "lucide-react";

export default function Login() {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);
  const [dismissAuthIssue, setDismissAuthIssue] = useState(false);
  const { signIn, signUpManager, authIssue } = useAuth();

  useEffect(() => {
    setDismissAuthIssue(false);
  }, [authIssue]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setNotice("");
    setLoading(true);
    setDismissAuthIssue(true);

    try {
      if (mode === "signup") {
        if (!fullName.trim()) {
          throw new Error("Full name is required for manager sign-up.");
        }

        if (password.length < 8) {
          throw new Error("Password must be at least 8 characters.");
        }

        if (password !== confirmPassword) {
          throw new Error("Password confirmation does not match.");
        }

        await signUpManager(fullName.trim(), email.trim(), password);
        setNotice("Manager account created. Redirecting to workspace...");
      } else {
        await signIn(email, password);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "An error occurred");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden p-4">
      <div className="pointer-events-none absolute -left-12 top-6 h-64 w-64 rounded-full bg-rose-300/40 blur-3xl" />
      <div className="pointer-events-none absolute -right-6 bottom-0 h-72 w-72 rounded-full bg-cyan-300/30 blur-3xl" />

      <div className="relative w-full max-w-md rounded-3xl border border-slate-200/80 bg-white/90 p-8 shadow-2xl backdrop-blur-xl">
        <div className="mb-8 flex items-center justify-center">
          <div className="rounded-2xl bg-slate-950 p-3">
            <ShoppingCart className="h-7 w-7 text-cyan-200" />
          </div>
        </div>

        <h1 className="mb-2 text-center text-3xl font-bold text-slate-900">
          Nova POS
        </h1>
        <p className="mb-8 text-center text-sm text-slate-500">
          {mode === "signin" ? "Sign in to continue" : "Create manager account"}
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          {authIssue && !dismissAuthIssue && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              {authIssue}
            </div>
          )}

          {notice && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
              {notice}
            </div>
          )}

          {mode === "signup" && (
            <div>
              <label className="mb-2 block text-sm font-medium text-slate-700">
                Full Name
              </label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => {
                  setFullName(e.target.value);
                  setDismissAuthIssue(true);
                }}
                className="ui-input"
                placeholder="Store owner"
                required
              />
            </div>
          )}

          <div>
            <label className="mb-2 block text-sm font-medium text-slate-700">
              Email
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setDismissAuthIssue(true);
              }}
              className="ui-input"
              placeholder="you@example.com"
              required
            />
          </div>

          <div>
            <label className="mb-2 block text-sm font-medium text-slate-700">
              Password
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setDismissAuthIssue(true);
              }}
              className="ui-input"
              placeholder="••••••••"
              required
            />
          </div>

          {mode === "signup" && (
            <div>
              <label className="mb-2 block text-sm font-medium text-slate-700">
                Confirm Password
              </label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  setDismissAuthIssue(true);
                }}
                className="ui-input"
                placeholder="••••••••"
                required
              />
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="ui-btn-primary w-full disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading
              ? "Processing..."
              : mode === "signin"
                ? "Sign In"
                : "Create Manager Account"}
          </button>
        </form>

        <div className="mt-4 text-center">
          <button
            type="button"
            onClick={() => {
              setMode((currentMode) =>
                currentMode === "signin" ? "signup" : "signin",
              );
              setError("");
              setNotice("");
              setPassword("");
              setConfirmPassword("");
            }}
            className="text-sm font-medium text-slate-700 transition hover:text-slate-900"
          >
            {mode === "signin"
              ? "New store manager? Create account"
              : "Already have an account? Sign in"}
          </button>
        </div>

        <p className="mt-6 text-center text-xs text-slate-500">
          Manager accounts can self-sign up. Cashier accounts are
          manager-created.
        </p>
      </div>
    </div>
  );
}
