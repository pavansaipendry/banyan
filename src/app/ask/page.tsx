"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import ReactMarkdown from "react-markdown";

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
    <main className="h-screen bg-neutral-950 text-neutral-100 flex flex-col">
      <header className="border-b border-neutral-800 px-5 py-3 flex items-center gap-4 shrink-0">
        <Link href="/" className="text-neutral-400 hover:text-neutral-100 text-sm">
          ← Notebooks
        </Link>
        <h1 className="font-medium">🌐 Ask everything</h1>
        <span className="text-xs text-neutral-500">
          answers drawn from all notebooks · citations show where
        </span>
      </header>

      <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
        <div className="max-w-3xl mx-auto space-y-5">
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
                          <Link
                            key={c.n}
                            href={c.notebookId ? `/notebook/${c.notebookId}` : "#"}
                            title={c.snippet}
                            className="text-[10px] bg-neutral-900 border border-neutral-700 rounded-full px-2 py-0.5 text-neutral-300 hover:border-neutral-500"
                          >
                            [{c.n}] {c.notebookTitle ? `${c.notebookTitle} › ` : ""}
                            {c.sourceTitle.slice(0, 32)}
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
            <div className="text-neutral-600 text-sm pt-10 text-center">
              Ask across <em>all</em> your notebooks at once. Citations tell you which
              notebook and source each fact came from.
            </div>
          )}
          <div ref={bottomRef} />
        </div>
      </div>

      <div className="border-t border-neutral-800 p-4 shrink-0">
        <div className="flex gap-2 max-w-3xl mx-auto">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && send()}
            placeholder="Ask across all notebooks…"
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
    </main>
  );
}
