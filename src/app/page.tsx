"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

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

export default function Home() {
  const [notebooks, setNotebooks] = useState<Notebook[]>([]);
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState("");
  const [showKeys, setShowKeys] = useState(false);
  const [keys, setKeys] = useState<ApiKey[]>([]);
  const [keyName, setKeyName] = useState("");
  const [freshKey, setFreshKey] = useState<string | null>(null);

  const load = () =>
    fetch("/api/notebooks").then((r) => r.json()).then(setNotebooks);
  const loadKeys = () => fetch("/api/keys").then((r) => r.json()).then(setKeys);

  useEffect(() => {
    load();
  }, []);

  async function createKey() {
    if (!keyName.trim()) return;
    const res = await fetch("/api/keys", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: keyName }),
    });
    const data = await res.json();
    setFreshKey(data.key);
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

  return (
    <main className="min-h-screen bg-neutral-950 text-neutral-100 px-8 py-12">
      <div className="max-w-5xl mx-auto">
        <header className="mb-10">
          <h1 className="text-3xl font-semibold tracking-tight">Banyan</h1>
          <p className="text-neutral-400 mt-1">
            Source-grounded research, powered by Claude. Your sources, your answers — with
            citations.
          </p>
        </header>

        <div className="flex items-center gap-3 mb-8">
          {creating ? (
            <div className="flex gap-2 w-full max-w-md">
              <input
                autoFocus
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && createNotebook()}
                placeholder="Notebook title…"
                className="flex-1 bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2 text-sm outline-none focus:border-neutral-500"
              />
              <button
                onClick={createNotebook}
                className="bg-white text-black rounded-lg px-4 py-2 text-sm font-medium hover:bg-neutral-200"
              >
                Create
              </button>
              <button
                onClick={() => setCreating(false)}
                className="text-neutral-400 text-sm px-2 hover:text-neutral-200"
              >
                Cancel
              </button>
            </div>
          ) : (
            <>
              <button
                onClick={() => setCreating(true)}
                className="bg-white text-black rounded-lg px-4 py-2 text-sm font-medium hover:bg-neutral-200"
              >
                + New notebook
              </button>
              <Link
                href="/ask"
                className="bg-neutral-800 hover:bg-neutral-700 rounded-lg px-4 py-2 text-sm font-medium"
              >
                🌐 Ask everything
              </Link>
            </>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {notebooks.map((nb) => (
            <div
              key={nb.id}
              className="group relative bg-neutral-900 border border-neutral-800 rounded-xl p-5 hover:border-neutral-600 transition-colors"
            >
              <Link href={`/notebook/${nb.id}`} className="block">
                <div className="text-2xl mb-3">{nb.emoji}</div>
                <div className="font-medium leading-snug">{nb.title}</div>
                <div className="text-xs text-neutral-500 mt-2">
                  {nb.source_count} source{nb.source_count === 1 ? "" : "s"} ·{" "}
                  {new Date(nb.created_at + "Z").toLocaleDateString()}
                </div>
              </Link>
              <button
                onClick={() => remove(nb.id)}
                className="absolute top-3 right-3 text-neutral-600 hover:text-red-400 opacity-0 group-hover:opacity-100 text-sm"
                title="Delete"
              >
                ✕
              </button>
            </div>
          ))}
          {notebooks.length === 0 && (
            <p className="text-neutral-500 text-sm col-span-full">
              No notebooks yet. Create one and add your first source.
            </p>
          )}
        </div>

        <section className="mt-14 border-t border-neutral-800 pt-6">
          <button
            onClick={() => {
              setShowKeys(!showKeys);
              if (!showKeys) loadKeys();
            }}
            className="text-sm text-neutral-400 hover:text-neutral-200"
          >
            {showKeys ? "▾" : "▸"} API keys
          </button>
          {showKeys && (
            <div className="mt-4 max-w-2xl space-y-3">
              <p className="text-xs text-neutral-500">
                Keys grant full access to the REST API (<code>/api/v1</code>). See{" "}
                <code>API.md</code> for endpoints and examples.
              </p>
              <div className="flex gap-2">
                <input
                  value={keyName}
                  onChange={(e) => setKeyName(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && createKey()}
                  placeholder="Key name (e.g. my-script)…"
                  className="flex-1 bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2 text-sm outline-none focus:border-neutral-500"
                />
                <button
                  onClick={createKey}
                  disabled={!keyName.trim()}
                  className="bg-white text-black rounded-lg px-4 py-2 text-sm font-medium disabled:opacity-40"
                >
                  Create key
                </button>
              </div>
              {freshKey && (
                <div className="bg-neutral-900 border border-amber-700/60 rounded-lg p-3 text-xs">
                  <div className="text-amber-400 mb-1">
                    Copy this key now — it won&apos;t be shown again.
                  </div>
                  <code className="break-all select-all">{freshKey}</code>
                </div>
              )}
              {keys.map((k) => (
                <div
                  key={k.id}
                  className="flex items-center gap-3 bg-neutral-900 border border-neutral-800 rounded-lg px-3 py-2 text-xs"
                >
                  <span className="font-medium">{k.name}</span>
                  <code className="text-neutral-500">{k.prefix}…</code>
                  <span className="text-neutral-600 ml-auto">
                    {k.last_used_at ? `last used ${k.last_used_at}` : "never used"}
                  </span>
                  <button
                    onClick={() => revokeKey(k.id)}
                    className="text-neutral-600 hover:text-red-400"
                  >
                    Revoke
                  </button>
                </div>
              ))}
              {keys.length === 0 && (
                <p className="text-xs text-neutral-600">No keys yet.</p>
              )}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
