# Banyan

Like its namesake tree — many trunks, one root system — Banyan grows every answer from
the sources you plant. A source-grounded research assistant in the spirit of Google
DeepMind's **NotebookLM** —
answers questions using only the documents you give it, with citations — built to win where
NotebookLM is weak (no source cap, web search, cross-notebook ask, public API, full export).

Powered by **Claude**. Local embeddings (zero API cost). Stores everything in SQLite.

> 📋 **Read [`PROJECT_LOG.md`](./PROJECT_LOG.md)** for the goal, the decision trail, what's
> done, and what's next. **[`ROADMAP.md`](./ROADMAP.md)** has the competitive strategy.

## Quick start

```bash
# 1. Add your Anthropic key to .env.local
echo "ANTHROPIC_API_KEY=sk-ant-..." > .env.local

# 2. Run
npm run dev
# open http://localhost:3000
```

Ingestion, embeddings, and retrieval run locally with no key — only the chat answer calls Claude.
Set `ANTHROPIC_MODEL=claude-haiku-4-5` in `.env.local` for a cheaper model (default is `claude-opus-4-8`).

## Status

- ✅ **Phase 1 (done):** notebooks, PDF/URL/text ingestion, grounded streaming chat with inline
  citations, notes. 3-panel workspace.
- ✅ **Task 2 (done):** "Discover sources" — web search with one-click ingest, no source cap.
- ✅ **Task 4 (done):** public REST API with API-key auth ([`API.md`](./API.md)) + one-click
  Markdown/JSON export with citations intact.
- ✅ **Task 3 (done):** "Ask everything" — cross-notebook chat; citations carry which
  notebook each fact came from.
- ✅ **Task 5 (done):** Studio outputs — study guide, FAQ, timeline, briefing (grounded, cited).
- ✅ **Task 6 (done):** Audio Overview — two-host podcast script (Claude) voiced in-browser
  (Web Speech API, free), with selectable tone, length, and voices.
- 🎉 **All roadmap tasks complete.** Backlog: interactive mind map; optional paid TTS for MP3 export.

## How it works

```
Source (PDF/URL/text)
  → extract text            (src/lib/extract.ts)
  → chunk with overlap      (src/lib/chunker.ts)
  → local MiniLM embeddings (src/lib/embeddings.ts)
  → store in SQLite         (src/lib/db.ts)

Question
  → embed + cosine search   (src/lib/retrieval.ts)
  → Claude answers ONLY from retrieved excerpts, with [n] citations (src/lib/claude.ts)
  → streamed to the UI      (src/app/api/notebooks/[id]/chat/route.ts)
```

## Tech

Next.js 16 (App Router, TypeScript, Tailwind v4) · SQLite (`better-sqlite3`) ·
`@huggingface/transformers` (local embeddings) · Anthropic Claude SDK.
