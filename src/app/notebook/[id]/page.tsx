"use client";

import { use, useCallback, useEffect, useRef, useState, type ReactElement } from "react";
import Link from "next/link";
import ReactMarkdown from "react-markdown";
import Logo from "@/components/Logo";
import AudioOverview, { type Overview } from "@/components/AudioOverview";
import StreamingMarkdown, { MD_COMPONENTS } from "@/components/StreamingMarkdown";
import ModelSelector from "@/components/ModelSelector";
import { getModel, setStoredModel } from "@/lib/clientModel";
import type { ModelId } from "@/lib/pricing";
import {
  IconSparkle, IconHeadphones, IconSearch, IconDownload,
  IconFile, IconLink, IconText, IconBook, IconHelp, IconClock, IconClipboard,
} from "@/components/Icons";

const SourceIcon = ({ type, className }: { type: string; className?: string }) =>
  type === "pdf" ? <IconFile className={className} />
  : type === "url" ? <IconLink className={className} />
  : <IconText className={className} />;

const STUDIO_ICON: Record<string, (p: { className?: string }) => ReactElement> = {
  study_guide: IconBook,
  faq: IconHelp,
  timeline: IconClock,
  briefing: IconClipboard,
};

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
interface StudioOutput {
  id: string;
  kind: string;
  title: string;
  content: string;
  created_at: string;
}

const STUDIO_MENU: { kind: string; title: string; blurb: string }[] = [
  { kind: "study_guide", title: "Study guide", blurb: "Concepts, summaries & review questions" },
  { kind: "faq", title: "FAQ", blurb: "The key questions, answered" },
  { kind: "timeline", title: "Timeline", blurb: "Events & dates in order" },
  { kind: "briefing", title: "Briefing", blurb: "Executive overview & findings" },
];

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
  const [studio, setStudio] = useState<StudioOutput[]>([]);
  const [studioOpen, setStudioOpen] = useState(false);
  const [studioBusy, setStudioBusy] = useState<string | null>(null);
  const [studioView, setStudioView] = useState<StudioOutput | null>(null);
  const [audio, setAudio] = useState<Overview[]>([]);
  const [audioOpen, setAudioOpen] = useState(false);
  const [model, setModel] = useState<ModelId>("claude-opus-4-8");
  const [mobilePanel, setMobilePanel] = useState<"sources" | "notes" | null>(null);

  useEffect(() => {
    setModel(getModel());
  }, []);
  const fileRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);

  // Auto-grow the chat textarea up to a cap as the question gets longer.
  useEffect(() => {
    const el = taRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [input]);

  // Esc closes the studio modal or any open mobile drawer.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (studioOpen) setStudioOpen(false);
      else if (mobilePanel) setMobilePanel(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [studioOpen, mobilePanel]);

  // Clicking a citation opens the sources rail (on mobile) and flashes the row.
  function revealSource(sourceId: string) {
    setMobilePanel("sources");
    requestAnimationFrame(() => {
      const el = document.getElementById(`source-${sourceId}`);
      if (!el) return;
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.classList.remove("source-flash");
      void el.offsetWidth; // restart the animation if it's already applied
      el.classList.add("source-flash");
      window.setTimeout(() => el.classList.remove("source-flash"), 1900);
    });
  }

  const load = useCallback(async () => {
    const res = await fetch(`/api/notebooks/${id}`);
    if (!res.ok) return;
    const data = await res.json();
    setTitle(data.notebook.title);
    setSources(data.sources);
    setNotes(data.notes);
    setStudio(data.studio ?? []);
    setAudio(data.audio ?? []);
    setMessages(
      data.messages.map((m: Message & { citations: string | null }) => ({
        ...m,
        citations: m.citations ? JSON.parse(m.citations as unknown as string) : [],
      }))
    );
  }, [id]);

  async function generateStudio(kind: string) {
    setStudioBusy(kind);
    setError("");
    try {
      const res = await fetch(`/api/notebooks/${id}/studio`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, model }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "generation failed");
      await load();
      setStudioView(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "generation failed");
    } finally {
      setStudioBusy(null);
    }
  }

  async function deleteStudio(outputId: string) {
    await fetch(`/api/notebooks/${id}/studio`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ outputId }),
    });
    if (studioView?.id === outputId) setStudioView(null);
    load();
  }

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
      body: JSON.stringify({ message: text, model }),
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
    <main className="h-screen flex flex-col">
      <header className="glass border-b border-edge px-5 py-3 flex items-center gap-4 shrink-0 z-10">
        <Link
          href="/app"
          className="flex items-center gap-2 text-muted hover:text-ink text-sm transition"
        >
          <span className="text-accent">
            <Logo className="w-5 h-5" />
          </span>
          Notebooks
        </Link>
        <span className="text-edge2">/</span>
        <h1 className="font-medium truncate text-ink min-w-0">{title || "…"}</h1>
        <div className="ml-auto flex gap-2 items-center overflow-x-auto">
          {/* mobile panel toggles — rails become drawers below lg */}
          <button
            onClick={() => setMobilePanel(mobilePanel === "sources" ? null : "sources")}
            aria-label="Toggle sources panel"
            aria-expanded={mobilePanel === "sources"}
            className="lg:hidden shrink-0 inline-flex items-center gap-1.5 text-xs border border-edge bg-surface/60 hover:bg-surface2 rounded-lg px-3 py-1.5 transition"
          >
            <IconFile className="w-3.5 h-3.5" /> {sources.length}
          </button>
          <button
            onClick={() => setMobilePanel(mobilePanel === "notes" ? null : "notes")}
            aria-label="Toggle notes panel"
            aria-expanded={mobilePanel === "notes"}
            className="lg:hidden shrink-0 inline-flex items-center gap-1.5 text-xs border border-edge bg-surface/60 hover:bg-surface2 rounded-lg px-3 py-1.5 transition"
          >
            <IconClipboard className="w-3.5 h-3.5" /> {notes.length}
          </button>
          <button
            onClick={() => setAudioOpen(true)}
            className="shrink-0 inline-flex items-center gap-1.5 text-xs border border-edge2 bg-accent/10 text-ink hover:bg-accent/15 hover:border-accent/30 rounded-lg px-3 py-1.5 transition"
          >
            <IconHeadphones className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Audio</span>{audio.length ? ` · ${audio.length}` : ""}
          </button>
          <button
            onClick={() => setStudioOpen(true)}
            className="shrink-0 inline-flex items-center gap-1.5 text-xs border border-edge2 bg-accent/10 text-ink hover:bg-accent/15 hover:border-accent/30 rounded-lg px-3 py-1.5 transition"
          >
            <IconSparkle className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Studio</span>{studio.length ? ` · ${studio.length}` : ""}
          </button>
          <a
            href={`/api/notebooks/${id}/export?format=markdown`}
            className="shrink-0 inline-flex items-center gap-1.5 text-xs border border-edge bg-surface/60 hover:bg-surface2 hover:border-edge2 rounded-lg px-3 py-1.5 transition"
          >
            <IconDownload className="w-3.5 h-3.5" /> <span className="hidden sm:inline">Markdown</span>
          </a>
          <a
            href={`/api/notebooks/${id}/export?format=json`}
            className="shrink-0 inline-flex items-center gap-1.5 text-xs border border-edge bg-surface/60 hover:bg-surface2 hover:border-edge2 rounded-lg px-3 py-1.5 transition"
          >
            <IconDownload className="w-3.5 h-3.5" /> <span className="hidden sm:inline">JSON</span>
          </a>
        </div>
      </header>

      <div className="flex flex-1 min-h-0 relative">
        {/* dims the workspace behind an open drawer (mobile only) */}
        {mobilePanel && (
          <div
            className="lg:hidden absolute inset-0 z-30 bg-black/50 animate-fade-in"
            onClick={() => setMobilePanel(null)}
            aria-hidden
          />
        )}
        {/* Sources panel */}
        <aside
          className={`w-72 border-r border-edge flex flex-col shrink-0 bg-bark/40
            max-lg:absolute max-lg:inset-y-0 max-lg:left-0 max-lg:z-40 max-lg:w-80 max-lg:bg-bark max-lg:shadow-2xl max-lg:shadow-black/60 max-lg:transition-transform max-lg:duration-300
            ${mobilePanel === "sources" ? "max-lg:translate-x-0" : "max-lg:-translate-x-full max-lg:pointer-events-none"}`}
        >
          <div className="p-4 border-b border-edge">
            <div className="flex items-center mb-3">
              <div className="text-xs uppercase tracking-wider text-faint font-medium">
                Sources · {sources.length}
              </div>
              <button
                onClick={() => setMobilePanel(null)}
                aria-label="Close sources panel"
                className="lg:hidden ml-auto text-faint hover:text-ink text-sm transition"
              >
                ✕
              </button>
            </div>
            <div className="flex gap-2">
              {(["File", "URL", "Text"] as const).map((label) => (
                <button
                  key={label}
                  onClick={() =>
                    label === "File"
                      ? fileRef.current?.click()
                      : setAdding(label.toLowerCase() as "url" | "text")
                  }
                  className="flex-1 text-xs bg-surface border border-edge hover:border-accent/40 hover:bg-surface2 rounded-lg py-1.5 transition"
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              onClick={() => {
                setAdding("discover");
                setAddValue("");
                setSearchResults(null);
              }}
              className="mt-2 w-full inline-flex items-center justify-center gap-1.5 text-xs rounded-lg py-1.5 border border-edge2 bg-surface/60 text-muted hover:text-ink hover:bg-surface2 transition"
            >
              <IconSearch className="w-3.5 h-3.5" /> Discover sources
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
              <div className="mt-3 space-y-2 animate-fade-up">
                <div className="flex gap-2">
                  <input
                    autoFocus
                    value={addValue}
                    onChange={(e) => setAddValue(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && searchSources()}
                    placeholder="Search the web…"
                    className="flex-1 min-w-0 bg-surface border border-edge rounded-lg px-2.5 py-1.5 text-xs outline-none focus:border-accent2/50 transition"
                  />
                  <button
                    disabled={searching || !addValue.trim()}
                    onClick={searchSources}
                    className="text-xs bg-accent2 text-canvas rounded-lg px-3 py-1.5 font-semibold disabled:opacity-50 transition"
                  >
                    {searching ? "…" : "Search"}
                  </button>
                  <button
                    onClick={() => {
                      setAdding(null);
                      setSearchResults(null);
                    }}
                    className="text-xs text-faint hover:text-ink transition"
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
                          className="bg-surface border border-edge rounded-lg p-2"
                        >
                          <div className="text-xs leading-snug line-clamp-2 text-ink">{r.title}</div>
                          <div className="text-[10px] text-faint truncate mt-0.5">
                            {new URL(r.url).hostname}
                          </div>
                          {r.snippet && (
                            <div className="text-[10px] text-muted line-clamp-2 mt-1">
                              {r.snippet}
                            </div>
                          )}
                          <button
                            disabled={added || ingestingUrl !== null}
                            onClick={() => addSearchResult(r)}
                            className="mt-1.5 text-[11px] text-accent2 bg-accent2/10 hover:bg-accent2/20 rounded px-2 py-0.5 disabled:opacity-50 transition"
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
                      <p className="text-xs text-faint px-1 py-2">No results.</p>
                    )}
                  </div>
                )}
              </div>
            )}
            {adding && adding !== "discover" && (
              <div className="mt-3 space-y-2 animate-fade-up">
                {adding === "url" ? (
                  <input
                    autoFocus
                    value={addValue}
                    onChange={(e) => setAddValue(e.target.value)}
                    placeholder="https://…"
                    className="w-full bg-surface border border-edge rounded-lg px-2.5 py-1.5 text-xs outline-none focus:border-accent/50 transition"
                  />
                ) : (
                  <textarea
                    autoFocus
                    value={addValue}
                    onChange={(e) => setAddValue(e.target.value)}
                    placeholder="Paste text…"
                    rows={5}
                    className="w-full bg-surface border border-edge rounded-lg px-2.5 py-1.5 text-xs outline-none focus:border-accent/50 resize-none transition"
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
                    className="text-xs bg-accent text-canvas rounded-lg px-3 py-1.5 font-semibold disabled:opacity-50 hover:bg-accent-bright transition"
                  >
                    {ingesting ? "Ingesting…" : "Add"}
                  </button>
                  <button
                    onClick={() => setAdding(null)}
                    className="text-xs text-faint hover:text-ink transition"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
            {ingesting && !adding && (
              <div className="mt-2 text-xs text-muted">Ingesting…</div>
            )}
            {error && <div className="mt-2 text-xs text-red-400">{error}</div>}
          </div>
          <div className="flex-1 overflow-y-auto p-2">
            {sources.map((s) => (
              <div
                key={s.id}
                id={`source-${s.id}`}
                className="group flex items-start gap-2.5 rounded-xl px-2.5 py-2 hover:bg-surface transition animate-fade-in"
              >
                <span className="grid place-items-center w-8 h-8 rounded-lg bg-surface border border-edge text-muted shrink-0">
                  <SourceIcon type={s.type} className="w-4 h-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-xs leading-snug truncate text-ink">{s.title}</div>
                  <div className="mt-1">
                    {s.status === "ready" ? (
                      <span className="text-[10px] text-faint">
                        {Math.max(1, Math.round(s.char_count / 1000))}k chars
                      </span>
                    ) : (
                      <span
                        className={`text-[10px] rounded-full px-1.5 py-0.5 ${
                          s.status === "error"
                            ? "bg-red-500/10 text-red-400"
                            : "bg-accent/10 text-accent"
                        }`}
                      >
                        {s.status === "processing" ? "processing…" : s.status}
                      </span>
                    )}
                  </div>
                </div>
                <button
                  onClick={() => deleteSource(s.id)}
                  aria-label={`Delete source: ${s.title}`}
                  className="text-faint hover:text-red-400 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 text-xs transition"
                >
                  ✕
                </button>
              </div>
            ))}
            {sources.length === 0 && (
              <p className="text-xs text-faint px-2 py-3">
                Add a PDF, URL, or pasted text to start.
              </p>
            )}
          </div>
        </aside>

        {/* Chat panel */}
        <section className="flex-1 flex flex-col min-w-0">
          <div className="flex-1 overflow-y-auto px-6 py-5">
            <div className="max-w-3xl mx-auto space-y-5">
              {messages.map((m, i) => {
                const streaming = busy && i === messages.length - 1;
                const saved = notes.some((n) => n.content === m.content);
                return (
                <div
                  key={m.id}
                  className={`animate-fade-up ${m.role === "user" ? "flex justify-end" : "flex gap-3"}`}
                >
                  {m.role === "assistant" && (
                    <span className="grid place-items-center w-8 h-8 rounded-lg bg-surface border border-edge text-accent shrink-0 mt-0.5">
                      <Logo className="w-4 h-4" />
                    </span>
                  )}
                  <div
                    className={
                      m.role === "user"
                        ? "bg-surface2 border border-edge rounded-2xl rounded-br-sm px-4 py-2.5 max-w-[75%] text-sm text-ink"
                        : "max-w-[88%]"
                    }
                  >
                    {m.role === "assistant" ? (
                      <div className="text-sm leading-relaxed prose prose-invert prose-banyan prose-sm max-w-none">
                        <StreamingMarkdown content={m.content} streaming={streaming} />
                        {m.citations && m.citations.length > 0 && (
                          <div className="not-prose mt-3 flex flex-wrap gap-1.5">
                            {m.citations.map((c) => (
                              <button
                                key={c.n}
                                type="button"
                                onClick={() => revealSource(c.sourceId)}
                                title={c.snippet}
                                aria-label={`Show source: ${c.sourceTitle}`}
                                className="inline-flex items-center gap-1 text-[10px] bg-accent/10 border border-accent/25 rounded-full pl-1.5 pr-2 py-0.5 text-accent-bright cursor-pointer hover:bg-accent/15 hover:border-accent/40 transition"
                              >
                                <span className="grid place-items-center w-3.5 h-3.5 rounded-full bg-accent/20 text-[8px] font-semibold">
                                  {c.n}
                                </span>
                                {c.sourceTitle.slice(0, 40)}
                              </button>
                            ))}
                          </div>
                        )}
                        {m.content && !busy && (
                          <button
                            onClick={() => saveNote(m)}
                            disabled={saved}
                            className="not-prose mt-2.5 text-[11px] text-faint hover:text-accent disabled:text-faint/60 disabled:cursor-default transition"
                          >
                            {saved ? "✓ Saved to notes" : "＋ Save to notes"}
                          </button>
                        )}
                      </div>
                    ) : (
                      m.content
                    )}
                  </div>
                </div>
                );
              })}
              {messages.length === 0 && (
                <div className="text-center pt-16">
                  <span className="grid place-items-center w-12 h-12 rounded-2xl bg-surface border border-edge text-accent mx-auto mb-4">
                    <Logo className="w-7 h-7" />
                  </span>
                  <p className="text-muted text-sm">
                    Ask anything about your sources.
                  </p>
                  <p className="text-faint text-xs mt-1">
                    Answers are grounded and cited — never invented.
                  </p>
                </div>
              )}
              <div ref={bottomRef} />
            </div>
          </div>
          <div className="border-t border-edge p-4 shrink-0 glass">
            <div className="flex gap-2 max-w-3xl mx-auto items-end">
              <ModelSelector
                value={model}
                onChange={(m) => {
                  setModel(m);
                  setStoredModel(m);
                }}
              />
              <textarea
                ref={taRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    send();
                  }
                }}
                rows={1}
                placeholder={
                  sources.length ? "Ask your sources…" : "Add a source first…"
                }
                disabled={busy}
                className="flex-1 resize-none max-h-40 bg-surface border border-edge rounded-xl px-4 py-2.5 text-sm leading-relaxed outline-none focus:border-accent/60 focus:ring-2 focus:ring-accent/15 disabled:opacity-50 transition"
              />
              <button
                onClick={send}
                disabled={busy || !input.trim()}
                className="shrink-0 bg-accent text-canvas rounded-xl px-5 py-2.5 text-sm font-semibold disabled:opacity-40 hover:bg-accent-bright transition active:scale-[0.97]"
              >
                {busy ? "…" : "Send"}
              </button>
            </div>
            <p className="max-w-3xl mx-auto mt-1.5 text-[10px] text-faint hidden sm:block">
              Enter to send · Shift+Enter for a new line
            </p>
          </div>
        </section>

        {/* Notes panel */}
        <aside
          className={`w-72 border-l border-edge flex flex-col shrink-0 bg-bark/40
            max-lg:absolute max-lg:inset-y-0 max-lg:right-0 max-lg:z-40 max-lg:w-80 max-lg:bg-bark max-lg:shadow-2xl max-lg:shadow-black/60 max-lg:transition-transform max-lg:duration-300
            ${mobilePanel === "notes" ? "max-lg:translate-x-0" : "max-lg:translate-x-full max-lg:pointer-events-none"}`}
        >
          <div className="p-4 border-b border-edge flex items-center">
            <div className="text-xs uppercase tracking-wider text-faint font-medium">
              Notes · {notes.length}
            </div>
            <button
              onClick={() => setMobilePanel(null)}
              aria-label="Close notes panel"
              className="lg:hidden ml-auto text-faint hover:text-ink text-sm transition"
            >
              ✕
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-2 space-y-2">
            {notes.map((n) => (
              <div
                key={n.id}
                className="group bg-surface border border-edge rounded-xl p-3 hover:border-edge2 transition animate-fade-in"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="text-xs font-medium leading-snug text-ink">{n.title}</div>
                  <button
                    onClick={() => deleteNote(n.id)}
                    aria-label={`Delete note: ${n.title}`}
                    className="text-faint hover:text-red-400 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 text-xs shrink-0 transition"
                  >
                    ✕
                  </button>
                </div>
                <div className="text-[11px] text-muted mt-1 line-clamp-4 whitespace-pre-wrap">
                  {n.content}
                </div>
              </div>
            ))}
            {notes.length === 0 && (
              <p className="text-xs text-faint px-2 py-3">
                Save useful answers here.
              </p>
            )}
          </div>
        </aside>
      </div>

      {/* Audio Overview modal */}
      {audioOpen && (
        <AudioOverview
          notebookId={id}
          overviews={audio}
          hasSources={sources.length > 0}
          onChange={load}
          onClose={() => setAudioOpen(false)}
        />
      )}

      {/* Studio modal */}
      {studioOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-black/75 backdrop-blur-sm animate-fade-in"
          onClick={() => setStudioOpen(false)}
        >
          <div
            className="bg-bark border border-edge2 rounded-2xl w-full max-w-4xl h-[80vh] flex flex-col sm:flex-row overflow-hidden animate-pop shadow-2xl shadow-black/60"
            onClick={(e) => e.stopPropagation()}
          >
            {/* left rail: generators + saved outputs */}
            <div className="sm:w-64 w-full border-b sm:border-b-0 sm:border-r border-edge flex flex-col shrink-0 bg-canvas/50 max-sm:max-h-[45%]">
              <div className="px-4 py-3 border-b border-edge flex items-center gap-2">
                <IconSparkle className="w-4 h-4 text-accent" />
                <span className="font-medium text-ink text-sm">Studio</span>
                <button
                  onClick={() => setStudioOpen(false)}
                  aria-label="Close studio"
                  className="ml-auto text-faint hover:text-ink text-sm transition sm:hidden"
                >
                  ✕
                </button>
              </div>
              <div className="p-3 space-y-1.5 border-b border-edge">
                {STUDIO_MENU.map((s) => (
                  <button
                    key={s.kind}
                    disabled={studioBusy !== null || sources.length === 0}
                    onClick={() => generateStudio(s.kind)}
                    className="w-full text-left rounded-lg px-3 py-2 bg-surface border border-edge hover:border-accent/30 hover:bg-surface2 disabled:opacity-40 transition"
                  >
                    <div className="text-xs font-medium text-ink flex items-center gap-1.5">
                      {studioBusy === s.kind ? (
                        <span className="inline-block w-3.5 h-3.5 rounded-full border-2 border-accent/30 border-t-accent animate-spin" />
                      ) : (
                        (() => {
                          const Ic = STUDIO_ICON[s.kind];
                          return <Ic className="w-3.5 h-3.5 text-muted" />;
                        })()
                      )}
                      {s.title}
                    </div>
                    <div className="text-[10px] text-faint mt-0.5">{s.blurb}</div>
                  </button>
                ))}
                {sources.length === 0 && (
                  <p className="text-[10px] text-faint px-1 pt-1">Add a source first.</p>
                )}
              </div>
              <div className="flex-1 overflow-y-auto p-2">
                <div className="text-[10px] uppercase tracking-wider text-faint px-2 py-1.5">
                  Generated
                </div>
                {studio.map((o) => (
                  <div
                    key={o.id}
                    className={`group flex items-center gap-2 rounded-lg px-2.5 py-2 cursor-pointer transition ${
                      studioView?.id === o.id ? "bg-surface2" : "hover:bg-surface"
                    }`}
                    onClick={() => setStudioView(o)}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-xs text-ink truncate">{o.title}</div>
                      <div className="text-[10px] text-faint">{o.created_at?.slice(0, 16).replace("T", " ")}</div>
                    </div>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteStudio(o.id);
                      }}
                      aria-label={`Delete ${o.title}`}
                      className="text-faint hover:text-red-400 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 text-xs transition"
                    >
                      ✕
                    </button>
                  </div>
                ))}
                {studio.length === 0 && (
                  <p className="text-[10px] text-faint px-2 py-2">
                    Generate a document to see it here.
                  </p>
                )}
              </div>
            </div>

            {/* viewer */}
            <div className="flex-1 flex flex-col min-w-0">
              <div className="px-5 py-3 border-b border-edge flex items-center gap-3">
                <h2 className="font-medium text-ink text-sm truncate">
                  {studioView ? studioView.title : "Studio documents"}
                </h2>
                {studioView && (
                  <div className="ml-auto flex gap-2">
                    <button
                      onClick={() => navigator.clipboard.writeText(studioView.content)}
                      className="text-xs border border-edge bg-surface/60 hover:bg-surface2 rounded-lg px-2.5 py-1 transition"
                    >
                      Copy
                    </button>
                    <button
                      onClick={() =>
                        saveNote({ id: "studio", role: "assistant", content: studioView.content })
                      }
                      className="text-xs border border-edge bg-surface/60 hover:bg-surface2 rounded-lg px-2.5 py-1 transition"
                    >
                      Save to notes
                    </button>
                  </div>
                )}
                <button
                  onClick={() => setStudioOpen(false)}
                  aria-label="Close studio"
                  className="text-faint hover:text-ink text-sm transition"
                >
                  ✕
                </button>
              </div>
              <div className="flex-1 overflow-y-auto px-6 py-5">
                {studioBusy && !studioView ? (
                  <div className="flex items-center gap-2 text-sm text-muted">
                    <span className="typing-dot" />
                    <span className="typing-dot" />
                    <span className="typing-dot" />
                    <span className="ml-1">Generating…</span>
                  </div>
                ) : studioView ? (
                  <div className="prose prose-invert prose-banyan prose-sm max-w-none">
                    <ReactMarkdown components={MD_COMPONENTS}>{studioView.content}</ReactMarkdown>
                  </div>
                ) : (
                  <div className="text-center pt-20">
                    <IconSparkle className="w-7 h-7 text-accent mx-auto mb-3" />
                    <p className="text-muted text-sm">
                      Generate a study guide, FAQ, timeline, or briefing.
                    </p>
                    <p className="text-faint text-xs mt-1">
                      Grounded in this notebook&apos;s sources, with citations.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
