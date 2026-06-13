"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Logo from "@/components/Logo";

// Real email/password auth (cookie session). Google is shown but not wired yet.
export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const endpoint = mode === "signup" ? "/api/auth/signup" : "/api/auth/login";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "something went wrong");
      const next = new URLSearchParams(window.location.search).get("next");
      router.push(next && next.startsWith("/") ? next : "/app");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "something went wrong");
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen grid place-items-center px-6 relative overflow-clip">
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 grid place-items-center opacity-[0.025]"
      >
        <Logo className="w-[80vmin] h-[80vmin] text-accent" />
      </div>

      <div className="relative z-10 w-full max-w-sm">
        <Link href="/" className="flex items-center justify-center gap-2.5 mb-8">
          <span className="grid place-items-center w-10 h-10 rounded-xl bg-surface border border-edge text-accent">
            <Logo className="w-6 h-6" />
          </span>
          <span className="font-semibold tracking-tight text-ink text-xl">Banyan</span>
        </Link>

        <div className="rounded-2xl border border-edge bg-surface/70 glass p-6 animate-pop">
          {/* tabs */}
          <div className="flex rounded-lg bg-bark border border-edge p-0.5 mb-6 text-sm">
            {(["signin", "signup"] as const).map((m) => (
              <button
                key={m}
                onClick={() => {
                  setMode(m);
                  setError("");
                }}
                className={`flex-1 rounded-md py-1.5 transition ${
                  mode === m ? "bg-surface2 text-ink" : "text-faint hover:text-muted"
                }`}
              >
                {m === "signin" ? "Sign in" : "Sign up"}
              </button>
            ))}
          </div>

          {/* Google (not wired yet) */}
          <button
            onClick={() => setError("Google sign-in isn’t connected yet — use email below.")}
            className="w-full flex items-center justify-center gap-2.5 rounded-xl border border-edge2 bg-surface hover:bg-surface2 py-2.5 text-sm font-medium text-ink transition"
          >
            <GoogleMark />
            Continue with Google
          </button>

          <div className="flex items-center gap-3 my-5">
            <div className="h-px flex-1 bg-edge" />
            <span className="text-[10px] uppercase tracking-wider text-faint">or</span>
            <div className="h-px flex-1 bg-edge" />
          </div>

          {/* email form */}
          <form onSubmit={submit} className="space-y-3">
            {mode === "signup" && (
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Name"
                autoComplete="name"
                className="w-full bg-bark border border-edge rounded-xl px-3.5 py-2.5 text-sm outline-none focus:border-accent/40 transition"
              />
            )}
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email"
              autoComplete="email"
              className="w-full bg-bark border border-edge rounded-xl px-3.5 py-2.5 text-sm outline-none focus:border-accent/40 transition"
            />
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === "signup" ? "Password (min 8 characters)" : "Password"}
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
              className="w-full bg-bark border border-edge rounded-xl px-3.5 py-2.5 text-sm outline-none focus:border-accent/40 transition"
            />
            {error && <p className="text-xs text-red-400">{error}</p>}
            <button
              type="submit"
              disabled={busy}
              className="w-full bg-accent text-canvas rounded-xl py-2.5 text-sm font-semibold disabled:opacity-50 hover:bg-accent-bright transition active:scale-[0.98]"
            >
              {busy ? "…" : mode === "signin" ? "Sign in" : "Create account"}
            </button>
          </form>
        </div>
      </div>
    </main>
  );
}

// Neutral monochrome "G" mark (avoids using Google's trademarked color logo).
function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" aria-hidden>
      <path
        d="M21.6 12.2c0-.7-.06-1.2-.18-1.8H12v3.3h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.7 3-4.3 3-7z"
        fill="currentColor" fillOpacity="0.9"
      />
      <path
        d="M12 22c2.7 0 4.96-.9 6.6-2.4l-3.2-2.5c-.9.6-2 .95-3.4.95-2.6 0-4.8-1.75-5.6-4.1H3.1v2.6A10 10 0 0 0 12 22z"
        fill="currentColor" fillOpacity="0.6"
      />
      <path
        d="M6.4 13.95a6 6 0 0 1 0-3.9V7.45H3.1a10 10 0 0 0 0 9.1l3.3-2.6z"
        fill="currentColor" fillOpacity="0.4"
      />
      <path
        d="M12 5.95c1.47 0 2.78.5 3.8 1.5l2.85-2.85A10 10 0 0 0 3.1 7.45l3.3 2.6C7.2 7.7 9.4 5.95 12 5.95z"
        fill="currentColor" fillOpacity="0.75"
      />
    </svg>
  );
}
