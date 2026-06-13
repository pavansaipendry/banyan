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

export default function Home() {
  const [notebooks, setNotebooks] = useState<Notebook[]>([]);
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState("");

  const load = () =>
    fetch("/api/notebooks").then((r) => r.json()).then(setNotebooks);

  useEffect(() => {
    load();
  }, []);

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
          <h1 className="text-3xl font-semibold tracking-tight">OpenNotebook</h1>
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
            <button
              onClick={() => setCreating(true)}
              className="bg-white text-black rounded-lg px-4 py-2 text-sm font-medium hover:bg-neutral-200"
            >
              + New notebook
            </button>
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
      </div>
    </main>
  );
}
