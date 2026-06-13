"use client";

import { use, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import ReactMarkdown from "react-markdown";

interface Source {
  id: string;
  title: string;
  type: string;
  origin: string | null;
  status: string;
  char_count: number;
}
interface Citation {
  n: number;
  sourceId: string;
  sourceTitle: string;
  snippet: string;
}
interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations?: Citation[];
}
interface Note {
  id: string;
  title: string;
  content: string;
}
interface SearchResult {
  title: string;
  url: string;
  snippet: string;
}

export default function NotebookPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const [title, setTitle] = useState("");
  const [sources, setSources] = useState<Source[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState<"url" | "text" | "discover" | null>(null);
  const [addValue, setAddValue] = useState("");
  const [ingesting, setIngesting] = useState(false);
  const [error, setError] = useState("");
  const [searchResults, setSearchResults] = useState<SearchResult[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [ingestingUrl, setIngestingUrl] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    const res = await fetch(`/api/notebooks/${id}`);
    if (!res.ok) return;
    const data = await res.json();
    setTitle(data.notebook.title);
    setSources(data.sources);
    setNotes(data.notes);
    setMessages(
      data.messages.map((m: Message & { citations: string | null }) => ({
        ...m,
        citations: m.citations ? JSON.parse(m.citations as unknown as string) : [],
      }))
    );
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  async function addSource(payload: FormData | object) {
    setIngesting(true);
    setError("");
    try {
      const res = await fetch(`/api/notebooks/${id}/sources`, {
        method: "POST",
        ...(payload instanceof FormData
          ? { body: payload }
          : {
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payload),
            }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "ingestion failed");
      }
      setAdding(null);
      setAddValue("");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "ingestion failed");
    } finally {
      setIngesting(false);
    }
  }

  async function searchSources() {
    const q = addValue.trim();
    if (!q || searching) return;
    setSearching(true);
    setError("");
    setSearchResults(null);
    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "search failed");
      setSearchResults(data.results);
    } catch (e) {
      setError(e instanceof Error ? e.message : "search failed");
    } finally {
      setSearching(false);
    }
  }

  // Unlike addSource, keeps the panel open so several results can be added.
  async function addSearchResult(r: SearchResult) {
    setIngestingUrl(r.url);
    setError("");
    try {
      const res = await fetch(`/api/notebooks/${id}/sources`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: r.url, title: r.title }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "ingestion failed");
      }
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "ingestion failed");
    } finally {
      setIngestingUrl(null);
    }
  }

  async function deleteSource(sid: string) {
    await fetch(`/api/sources/${sid}`, { method: "DELETE" });
    load();
  }

  async function send() {
    const text = input.trim();
    if (!text || busy) return;
    setInput("");
    setBusy(true);
    setMessages((m) => [
      ...m,
      { id: "u" + Date.now(), role: "user", content: text },
      { id: "a" + Date.now(), role: "assistant", content: "", citations: [] },
    ]);

    const res = await fetch(`/api/notebooks/${id}/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: text }),
    });
    if (!res.body) {
      setBusy(false);
      return;
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    const updateLast = (fn: (m: Message) => Message) =>
      setMessages((msgs) => {
        const copy = [...msgs];
        copy[copy.length - 1] = fn(copy[copy.length - 1]);
        return copy;
      });

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const events = buffer.split("\n\n");
      buffer = events.pop() ?? "";
      for (const block of events) {
        const eventMatch = block.match(/^event: (.+)$/m);
        const dataMatch = block.match(/^data: (.+)$/m);
        if (!eventMatch || !dataMatch) continue;
        const data = JSON.parse(dataMatch[1]);
        if (eventMatch[1] === "text") {
          updateLast((m) => ({ ...m, content: m.content + data.delta }));
        } else if (eventMatch[1] === "done") {
          updateLast((m) => ({ ...m, citations: data.citations }));
        } else if (eventMatch[1] === "error") {
          updateLast((m) => ({
            ...m,
            content: m.content + `\n\n_Error: ${data.message}_`,
          }));
        }
      }
    }
    setBusy(false);
  }

  async function saveNote(msg: Message) {
    await fetch(`/api/notebooks/${id}/notes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: msg.content.slice(0, 60).replace(/\n/g, " "),
        content: msg.content,
      }),
    });
    load();
  }

  async function deleteNote(noteId: string) {
    await fetch(`/api/notebooks/${id}/notes`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ noteId }),
    });
    load();
  }

  return (
    <main className="h-screen bg-neutral-950 text-neutral-100 flex flex-col">
      <header className="border-b border-neutral-800 px-5 py-3 flex items-center gap-4 shrink-0">
        <Link href="/" className="text-neutral-400 hover:text-neutral-100 text-sm">
          ← Notebooks
        </Link>
        <h1 className="font-medium truncate">{title || "…"}</h1>
        <div className="ml-auto flex gap-2">
          <a
            href={`/api/notebooks/${id}/export?format=markdown`}
            className="text-xs bg-neutral-800 hover:bg-neutral-700 rounded-md px-3 py-1.5"
          >
            ⬇ Markdown
          </a>
          <a
            href={`/api/notebooks/${id}/export?format=json`}
            className="text-xs bg-neutral-800 hover:bg-neutral-700 rounded-md px-3 py-1.5"
          >
            ⬇ JSON
          </a>
        </div>
      </header>

      <div className="flex flex-1 min-h-0">
        {/* Sources panel */}
        <aside className="w-72 border-r border-neutral-800 flex flex-col shrink-0">
          <div className="p-4 border-b border-neutral-800">
            <div className="text-xs uppercase tracking-wide text-neutral-500 mb-3">
              Sources ({sources.length})
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => fileRef.current?.click()}
                className="flex-1 text-xs bg-neutral-800 hover:bg-neutral-700 rounded-md py-1.5"
              >
                File
              </button>
              <button
                onClick={() => setAdding("url")}
                className="flex-1 text-xs bg-neutral-800 hover:bg-neutral-700 rounded-md py-1.5"
              >
                URL
              </button>
              <button
                onClick={() => setAdding("text")}
                className="flex-1 text-xs bg-neutral-800 hover:bg-neutral-700 rounded-md py-1.5"
              >
                Text
              </button>
            </div>
            <button
              onClick={() => {
                setAdding("discover");
                setAddValue("");
                setSearchResults(null);
              }}
              className="mt-2 w-full text-xs bg-neutral-800 hover:bg-neutral-700 rounded-md py-1.5"
            >
              🔍 Discover sources
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".pdf,.txt,.md"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                const fd = new FormData();
                fd.append("file", f);
                addSource(fd);
                e.target.value = "";
              }}
            />
            {adding === "discover" && (
              <div className="mt-3 space-y-2">
                <div className="flex gap-2">
                  <input
                    autoFocus
                    value={addValue}
                    onChange={(e) => setAddValue(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && searchSources()}
                    placeholder="Search the web…"
                    className="flex-1 min-w-0 bg-neutral-900 border border-neutral-700 rounded-md px-2 py-1.5 text-xs outline-none"
                  />
                  <button
                    disabled={searching || !addValue.trim()}
                    onClick={searchSources}
                    className="text-xs bg-white text-black rounded-md px-3 py-1.5 font-medium disabled:opacity-50"
                  >
                    {searching ? "…" : "Search"}
                  </button>
                  <button
                    onClick={() => {
                      setAdding(null);
                      setSearchResults(null);
                    }}
                    className="text-xs text-neutral-400"
                  >
                    ✕
                  </button>
                </div>
                {searchResults && (
                  <div className="max-h-64 overflow-y-auto space-y-1.5">
                    {searchResults.map((r) => {
                      const added = sources.some((s) => s.origin === r.url);
                      return (
                        <div
                          key={r.url}
                          className="bg-neutral-900 border border-neutral-800 rounded-md p-2"
                        >
                          <div className="text-xs leading-snug line-clamp-2">{r.title}</div>
                          <div className="text-[10px] text-neutral-500 truncate mt-0.5">
                            {new URL(r.url).hostname}
                          </div>
                          {r.snippet && (
                            <div className="text-[10px] text-neutral-400 line-clamp-2 mt-1">
                              {r.snippet}
                            </div>
                          )}
                          <button
                            disabled={added || ingestingUrl !== null}
                            onClick={() => addSearchResult(r)}
                            className="mt-1.5 text-[11px] text-neutral-300 bg-neutral-800 hover:bg-neutral-700 rounded px-2 py-0.5 disabled:opacity-50"
                          >
                            {added
                              ? "✓ Added"
                              : ingestingUrl === r.url
                                ? "Ingesting…"
                                : "＋ Add"}
                          </button>
                        </div>
                      );
                    })}
                    {searchResults.length === 0 && (
                      <p className="text-xs text-neutral-600 px-1 py-2">No results.</p>
                    )}
                  </div>
                )}
              </div>
            )}
            {adding && adding !== "discover" && (
              <div className="mt-3 space-y-2">
                {adding === "url" ? (
                  <input
                    autoFocus
                    value={addValue}
                    onChange={(e) => setAddValue(e.target.value)}
                    placeholder="https://…"
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-md px-2 py-1.5 text-xs outline-none"
                  />
                ) : (
                  <textarea
                    autoFocus
                    value={addValue}
                    onChange={(e) => setAddValue(e.target.value)}
                    placeholder="Paste text…"
                    rows={5}
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-md px-2 py-1.5 text-xs outline-none resize-none"
                  />
                )}
                <div className="flex gap-2">
                  <button
                    disabled={ingesting}
                    onClick={() =>
                      addSource(
                        adding === "url" ? { url: addValue } : { text: addValue }
                      )
                    }
                    className="text-xs bg-white text-black rounded-md px-3 py-1.5 font-medium disabled:opacity-50"
                  >
                    {ingesting ? "Ingesting…" : "Add"}
                  </button>
                  <button
                    onClick={() => setAdding(null)}
                    className="text-xs text-neutral-400"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
            {ingesting && !adding && (
              <div className="mt-2 text-xs text-neutral-400">Ingesting…</div>
            )}
            {error && <div className="mt-2 text-xs text-red-400">{error}</div>}
          </div>
          <div className="flex-1 overflow-y-auto p-2">
            {sources.map((s) => (
              <div
                key={s.id}
                className="group flex items-start gap-2 rounded-lg px-2 py-2 hover:bg-neutral-900"
              >
                <span className="text-sm mt-0.5">
                  {s.type === "pdf" ? "📄" : s.type === "url" ? "🔗" : "📝"}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-xs leading-snug truncate">{s.title}</div>
                  <div className="text-[10px] text-neutral-500">
                    {s.status === "ready"
                      ? `${Math.round(s.char_count / 1000)}k chars`
                      : s.status}
                  </div>
                </div>
                <button
                  onClick={() => deleteSource(s.id)}
                  className="text-neutral-600 hover:text-red-400 opacity-0 group-hover:opacity-100 text-xs"
                >
                  ✕
                </button>
              </div>
            ))}
            {sources.length === 0 && (
              <p className="text-xs text-neutral-600 px-2 py-3">
                Add a PDF, URL, or pasted text to start.
              </p>
            )}
          </div>
        </aside>

        {/* Chat panel */}
        <section className="flex-1 flex flex-col min-w-0">
          <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
            {messages.map((m) => (
              <div key={m.id} className={m.role === "user" ? "flex justify-end" : ""}>
                <div
                  className={
                    m.role === "user"
                      ? "bg-neutral-800 rounded-2xl rounded-br-sm px-4 py-2.5 max-w-[75%] text-sm"
                      : "max-w-[90%]"
                  }
                >
                  {m.role === "assistant" ? (
                    <div className="text-sm leading-relaxed prose prose-invert prose-sm max-w-none">
                      <ReactMarkdown>{m.content || "…"}</ReactMarkdown>
                      {m.citations && m.citations.length > 0 && (
                        <div className="not-prose mt-3 flex flex-wrap gap-1.5">
                          {m.citations.map((c) => (
                            <span
                              key={c.n}
                              title={c.snippet}
                              className="text-[10px] bg-neutral-900 border border-neutral-700 rounded-full px-2 py-0.5 text-neutral-300 cursor-help"
                            >
                              [{c.n}] {c.sourceTitle.slice(0, 40)}
                            </span>
                          ))}
                        </div>
                      )}
                      {m.content && !busy && (
                        <button
                          onClick={() => saveNote(m)}
                          className="not-prose mt-2 text-[11px] text-neutral-500 hover:text-neutral-200"
                        >
                          ＋ Save to notes
                        </button>
                      )}
                    </div>
                  ) : (
                    m.content
                  )}
                </div>
              </div>
            ))}
            {messages.length === 0 && (
              <div className="text-neutral-600 text-sm pt-10 text-center">
                Ask anything about your sources. Answers are grounded and cited.
              </div>
            )}
            <div ref={bottomRef} />
          </div>
          <div className="border-t border-neutral-800 p-4 shrink-0">
            <div className="flex gap-2 max-w-3xl mx-auto">
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && send()}
                placeholder={
                  sources.length ? "Ask your sources…" : "Add a source first…"
                }
                disabled={busy}
                className="flex-1 bg-neutral-900 border border-neutral-700 rounded-xl px-4 py-2.5 text-sm outline-none focus:border-neutral-500 disabled:opacity-50"
              />
              <button
                onClick={send}
                disabled={busy || !input.trim()}
                className="bg-white text-black rounded-xl px-5 text-sm font-medium disabled:opacity-40"
              >
                {busy ? "…" : "Send"}
              </button>
            </div>
          </div>
        </section>

        {/* Notes panel */}
        <aside className="w-72 border-l border-neutral-800 flex flex-col shrink-0">
          <div className="p-4 border-b border-neutral-800 text-xs uppercase tracking-wide text-neutral-500">
            Notes ({notes.length})
          </div>
          <div className="flex-1 overflow-y-auto p-2 space-y-2">
            {notes.map((n) => (
              <div
                key={n.id}
                className="group bg-neutral-900 border border-neutral-800 rounded-lg p-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="text-xs font-medium leading-snug">{n.title}</div>
                  <button
                    onClick={() => deleteNote(n.id)}
                    className="text-neutral-600 hover:text-red-400 opacity-0 group-hover:opacity-100 text-xs shrink-0"
                  >
                    ✕
                  </button>
                </div>
                <div className="text-[11px] text-neutral-400 mt-1 line-clamp-4 whitespace-pre-wrap">
                  {n.content}
                </div>
              </div>
            ))}
            {notes.length === 0 && (
              <p className="text-xs text-neutral-600 px-2 py-3">
                Save useful answers here.
              </p>
            )}
          </div>
        </aside>
      </div>
    </main>
  );
}
