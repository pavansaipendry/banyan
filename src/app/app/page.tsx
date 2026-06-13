"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Logo from "@/components/Logo";
import { IconKey } from "@/components/Icons";

interface Notebook {
  id: string;
  title: string;
  emoji: string;
  created_at: string;
  source_count: number;
}
interface ApiKey {
  id: string;
  name: string;
  prefix: string;
  created_at: string;
  last_used_at: string | null;
}

function relativeTime(iso: string): string {
  const then = new Date(iso.replace(" ", "T") + "Z").getTime();
  const s = Math.max(1, Math.floor((Date.now() - then) / 1000));
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d ago`;
  return new Date(then).toLocaleDateString();
}

export default function AppHome() {
  const router = useRouter();
  const [me, setMe] = useState<{ name: string; email: string } | null>(null);
  const [notebooks, setNotebooks] = useState<Notebook[]>([]);
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState("");
  const [showKeys, setShowKeys] = useState(false);
  const [keys, setKeys] = useState<ApiKey[]>([]);
  const [keyName, setKeyName] = useState("");
  const [freshKey, setFreshKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const load = () =>
    fetch("/api/notebooks").then((r) => r.json()).then(setNotebooks);
  const loadKeys = () => fetch("/api/keys").then((r) => r.json()).then(setKeys);

  useEffect(() => {
    load();
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setMe(d.user))
      .catch(() => {});
  }, []);

  async function signOut() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  async function createNotebook() {
    if (!title.trim()) return;
    await fetch("/api/notebooks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title }),
    });
    setTitle("");
    setCreating(false);
    load();
  }

  async function remove(id: string) {
    if (!confirm("Delete this notebook and all its sources?")) return;
    await fetch(`/api/notebooks/${id}`, { method: "DELETE" });
    load();
  }

  async function createKey() {
    if (!keyName.trim()) return;
    const res = await fetch("/api/keys", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: keyName }),
    });
    const data = await res.json();
    setFreshKey(data.key);
    setCopied(false);
    setKeyName("");
    loadKeys();
  }

  async function revokeKey(id: string) {
    if (!confirm("Revoke this API key? Apps using it will stop working.")) return;
    await fetch("/api/keys", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    loadKeys();
  }

  return (
    <main className="min-h-screen px-8 py-14">
      <div className="max-w-5xl mx-auto">
        <header className="mb-12 animate-fade-up">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-3">
              <span className="grid place-items-center w-12 h-12 rounded-2xl bg-surface border border-edge text-accent shadow-lg shadow-black/40">
                <Logo className="w-7 h-7" />
              </span>
              <h1 className="text-4xl font-semibold tracking-[-0.02em] text-ink">Banyan</h1>
            </div>
            <nav className="flex items-center gap-4 text-sm">
              {me && (
                <span className="text-faint hidden sm:inline" title={me.email}>
                  {me.name}
                </span>
              )}
              <Link href="/settings" className="text-muted hover:text-ink transition">
                Settings
              </Link>
              <button onClick={signOut} className="text-faint hover:text-ink transition">
                Sign out
              </button>
            </nav>
          </div>
          <p className="text-muted mt-3 max-w-xl leading-relaxed">
            Source-grounded research, powered by Claude. Many notebooks, one root
            system — every answer grows from the sources you plant, with citations.
          </p>
        </header>

        <div className="flex items-center gap-3 mb-10 animate-fade-up" style={{ animationDelay: "60ms" }}>
          {creating ? (
            <div className="flex gap-2 w-full max-w-md">
              <input
                autoFocus
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && createNotebook()}
                placeholder="Notebook title…"
                className="flex-1 bg-surface border border-edge rounded-xl px-3.5 py-2.5 text-sm outline-none focus:border-accent/60 focus:ring-2 focus:ring-accent/15 transition"
              />
              <button
                onClick={createNotebook}
                className="bg-accent text-canvas rounded-xl px-4 py-2.5 text-sm font-semibold hover:bg-accent-bright transition active:scale-[0.97]"
              >
                Create
              </button>
              <button
                onClick={() => setCreating(false)}
                className="text-muted text-sm px-2 hover:text-ink transition"
              >
                Cancel
              </button>
            </div>
          ) : (
            <>
              <button
                onClick={() => setCreating(true)}
                className="group bg-accent text-canvas rounded-xl px-4 py-2.5 text-sm font-semibold hover:bg-accent-bright transition active:scale-[0.97] shadow-lg shadow-accent/10"
              >
                <span className="inline-block group-hover:rotate-90 transition-transform duration-300">＋</span>{" "}
                New notebook
              </button>
              <Link
                href="/ask"
                className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium border border-edge2 bg-surface/60 hover:bg-surface2 hover:border-accent/30 transition"
              >
                <Logo className="w-4 h-4 text-muted" /> Ask everything
              </Link>
            </>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {notebooks.map((nb, i) => (
            <div
              key={nb.id}
              className="group relative rounded-2xl p-px bg-gradient-to-b from-edge2/60 to-edge/30 hover:from-accent/50 hover:to-accent/10 transition-colors animate-fade-up"
              style={{ animationDelay: `${Math.min(i, 8) * 45 + 100}ms` }}
            >
              <div className="relative h-full rounded-[15px] bg-surface p-5 hover:bg-surface2 transition-colors">
                <Link href={`/notebook/${nb.id}`} className="block">
                  <div className="grid place-items-center w-11 h-11 rounded-xl bg-bark border border-edge text-2xl mb-3 group-hover:-translate-y-0.5 transition-transform">
                    {nb.emoji}
                  </div>
                  <div className="font-medium leading-snug text-ink">{nb.title}</div>
                  <div className="flex items-center gap-2 text-xs text-faint mt-2.5">
                    <span className="inline-flex items-center gap-1 rounded-full bg-bark border border-edge px-2 py-0.5 text-muted">
                      {nb.source_count} source{nb.source_count === 1 ? "" : "s"}
                    </span>
                    <span>{relativeTime(nb.created_at)}</span>
                  </div>
                </Link>
                <button
                  onClick={() => remove(nb.id)}
                  className="absolute top-3 right-3 grid place-items-center w-7 h-7 rounded-lg text-faint hover:text-red-400 hover:bg-bark opacity-0 group-hover:opacity-100 transition"
                  title="Delete notebook"
                >
                  ✕
                </button>
              </div>
            </div>
          ))}
          {notebooks.length === 0 && (
            <div className="col-span-full">
              <div className="rounded-2xl border border-dashed border-edge2 bg-surface/30 px-6 py-14 text-center">
                <Logo className="w-10 h-10 mx-auto text-edge2 mb-4" />
                <p className="text-muted text-sm">
                  No notebooks yet. Create one and add your first source to start
                  growing answers.
                </p>
              </div>
            </div>
          )}
        </div>

        <section className="mt-16 border-t border-edge pt-6">
          <button
            onClick={() => {
              setShowKeys(!showKeys);
              if (!showKeys) loadKeys();
            }}
            className="flex items-center gap-2 text-sm text-muted hover:text-ink transition"
          >
            <span className={`transition-transform ${showKeys ? "rotate-90" : ""}`}>▸</span>
            API keys
          </button>
          {showKeys && (
            <div className="mt-4 max-w-2xl space-y-3 animate-fade-up">
              <p className="text-xs text-faint">
                Keys grant full access to the REST API (<code className="text-accent/80">/api/v1</code>).
                See <code className="text-accent/80">API.md</code> for endpoints and examples.
              </p>
              <div className="flex gap-2">
                <input
                  value={keyName}
                  onChange={(e) => setKeyName(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && createKey()}
                  placeholder="Key name (e.g. my-script)…"
                  className="flex-1 bg-surface border border-edge rounded-xl px-3.5 py-2.5 text-sm outline-none focus:border-accent/60 focus:ring-2 focus:ring-accent/15 transition"
                />
                <button
                  onClick={createKey}
                  disabled={!keyName.trim()}
                  className="bg-accent text-canvas rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-40 hover:bg-accent-bright transition active:scale-[0.97]"
                >
                  Create key
                </button>
              </div>
              {freshKey && (
                <div className="rounded-xl bg-surface border border-accent/40 p-3.5 animate-pop">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs text-accent-bright">
                      Copy this key now — it won&apos;t be shown again.
                    </span>
                    <button
                      onClick={() => {
                        navigator.clipboard.writeText(freshKey);
                        setCopied(true);
                      }}
                      className="text-xs rounded-md bg-bark border border-edge px-2 py-1 hover:border-accent/50 transition"
                    >
                      {copied ? "✓ Copied" : "Copy"}
                    </button>
                  </div>
                  <code className="block break-all select-all text-xs font-mono text-accent2">
                    {freshKey}
                  </code>
                </div>
              )}
              {keys.map((k) => (
                <div
                  key={k.id}
                  className="flex items-center gap-3 rounded-xl bg-surface border border-edge px-3.5 py-2.5 text-xs hover:border-edge2 transition"
                >
                  <span className="grid place-items-center w-7 h-7 rounded-lg bg-bark border border-edge text-muted">
                    <IconKey className="w-3.5 h-3.5" />
                  </span>
                  <span className="font-medium text-ink">{k.name}</span>
                  <code className="text-faint font-mono">{k.prefix}…</code>
                  <span className="text-faint ml-auto">
                    {k.last_used_at ? `used ${relativeTime(k.last_used_at)}` : "never used"}
                  </span>
                  <button
                    onClick={() => revokeKey(k.id)}
                    className="text-faint hover:text-red-400 transition"
                  >
                    Revoke
                  </button>
                </div>
              ))}
              {keys.length === 0 && (
                <p className="text-xs text-faint">No keys yet.</p>
              )}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
