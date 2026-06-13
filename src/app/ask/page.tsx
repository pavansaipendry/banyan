"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import ReactMarkdown from "react-markdown";
import Logo from "@/components/Logo";

interface Citation {
  n: number;
  sourceId: string;
  sourceTitle: string;
  notebookId?: string;
  notebookTitle?: string;
  snippet: string;
}
interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations?: Citation[];
}

export default function AskEverythingPage() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  async function send() {
    const text = input.trim();
    if (!text || busy) return;
    setInput("");
    setBusy(true);
    const history = messages.map(({ role, content }) => ({ role, content }));
    setMessages((m) => [
      ...m,
      { id: "u" + Date.now(), role: "user", content: text },
      { id: "a" + Date.now(), role: "assistant", content: "", citations: [] },
    ]);

    const res = await fetch("/api/ask", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: text, history }),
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

  return (
    <main className="h-screen flex flex-col">
      <header className="glass border-b border-edge px-5 py-3 flex items-center gap-4 shrink-0 z-10">
        <Link
          href="/"
          className="flex items-center gap-2 text-muted hover:text-ink text-sm transition"
        >
          <span className="text-amber">
            <Logo className="w-5 h-5" />
          </span>
          Notebooks
        </Link>
        <span className="text-edge2">/</span>
        <h1 className="font-medium text-ink flex items-center gap-2">
          <span className="grid place-items-center w-6 h-6 rounded-md bg-leaf/15 border border-leaf/30 text-xs">
            🌳
          </span>
          Ask everything
        </h1>
        <span className="text-xs text-faint hidden sm:inline">
          across all notebooks · citations show where
        </span>
      </header>

      <div className="flex-1 overflow-y-auto px-6 py-5">
        <div className="max-w-3xl mx-auto space-y-5">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`animate-fade-up ${m.role === "user" ? "flex justify-end" : "flex gap-3"}`}
            >
              {m.role === "assistant" && (
                <span className="grid place-items-center w-8 h-8 rounded-lg bg-leaf/10 border border-leaf/30 text-leaf shrink-0 mt-0.5 text-sm">
                  🌳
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
                    {m.content ? (
                      <ReactMarkdown>{m.content}</ReactMarkdown>
                    ) : (
                      <div className="flex gap-1.5 py-2">
                        <span className="typing-dot" style={{ background: "var(--color-leaf)" }} />
                        <span className="typing-dot" style={{ background: "var(--color-leaf)" }} />
                        <span className="typing-dot" style={{ background: "var(--color-leaf)" }} />
                      </div>
                    )}
                    {m.citations && m.citations.length > 0 && (
                      <div className="not-prose mt-3 flex flex-wrap gap-1.5">
                        {m.citations.map((c) => (
                          <Link
                            key={c.n}
                            href={c.notebookId ? `/notebook/${c.notebookId}` : "#"}
                            title={c.snippet}
                            className="inline-flex items-center gap-1 text-[10px] bg-leaf/10 border border-leaf/25 rounded-full pl-1.5 pr-2 py-0.5 text-leaf hover:bg-leaf/20 transition"
                          >
                            <span className="grid place-items-center w-3.5 h-3.5 rounded-full bg-leaf/20 text-[8px] font-semibold">
                              {c.n}
                            </span>
                            {c.notebookTitle ? (
                              <span className="text-leaf/70">{c.notebookTitle} ›</span>
                            ) : null}{" "}
                            {c.sourceTitle.slice(0, 30)}
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  m.content
                )}
              </div>
            </div>
          ))}
          {messages.length === 0 && (
            <div className="text-center pt-16">
              <span className="grid place-items-center w-12 h-12 rounded-2xl bg-leaf/10 border border-leaf/30 text-2xl mx-auto mb-4">
                🌳
              </span>
              <p className="text-muted text-sm">
                Ask across <em>all</em> your notebooks at once.
              </p>
              <p className="text-faint text-xs mt-1">
                Citations tell you which notebook and source each fact came from.
              </p>
            </div>
          )}
          <div ref={bottomRef} />
        </div>
      </div>

      <div className="border-t border-edge p-4 shrink-0 glass">
        <div className="flex gap-2 max-w-3xl mx-auto">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && send()}
            placeholder="Ask across all notebooks…"
            disabled={busy}
            className="flex-1 bg-surface border border-edge rounded-xl px-4 py-2.5 text-sm outline-none focus:border-leaf/60 focus:ring-2 focus:ring-leaf/15 disabled:opacity-50 transition"
          />
          <button
            onClick={send}
            disabled={busy || !input.trim()}
            className="bg-leaf text-canvas rounded-xl px-5 text-sm font-semibold disabled:opacity-40 hover:brightness-110 transition active:scale-[0.97]"
          >
            {busy ? "…" : "Send"}
          </button>
        </div>
      </div>
    </main>
  );
}
