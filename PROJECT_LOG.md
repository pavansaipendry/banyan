# Banyan — Project Log

> **Naming (2026-06-12):** formerly "OpenNotebook." Renamed **Banyan** — the tree with many
> trunks and one root system: notebooks are the branches, your sources are the roots.

_A running record of what we're building, why, how we got here, and what's next._

Last updated: 2026-06-12

---

## 0. Where everything lives

| What | Location |
|---|---|
| **Project root** | `/Users/pavansaipendry/Desktop/Projects/notebooklm-clone` |
| Source code | `src/` (Next.js App Router) |
| Backend logic | `src/lib/` (db, embeddings, chunker, extract, ingest, retrieval, claude) |
| API routes | `src/app/api/` |
| UI pages | `src/app/page.tsx` (home), `src/app/notebook/[id]/page.tsx` (workspace) |
| Local database | `data/banyan.db` (SQLite — git-ignored, created on first run) |
| Secrets | `.env.local` (git-ignored) — needs `ANTHROPIC_API_KEY` |
| Strategy doc | `ROADMAP.md` |
| API reference | `API.md` (public REST API under `/api/v1`) |
| This log | `PROJECT_LOG.md` |

This is a **separate project** from your portfolio site. Nothing here touches the portfolio.

---

## 1. The goal

Build a product in the spirit of Google DeepMind's **NotebookLM** — a "source-grounded" research assistant that answers questions using *only* the documents you give it, with citations — but **better than NotebookLM where NotebookLM is weak.**

NotebookLM has ~12M monthly active users, which proves the demand is real. The strategy is not to copy it 1:1, but to match its strengths and then win on the gaps its own users complain about. We want our product to be *more valuable* than NotebookLM, not just a lookalike.

---

## 2. How we got here (the decision trail)

1. **Picked a DeepMind project to build.** We listed DeepMind's famous/recent work (Gemini, AlphaFold, Genie, Veo, AlphaZero, NotebookLM, etc.).
2. **Filtered by cost.** We ranked them by how expensive they'd be to build. A NotebookLM-style RAG app came out as the best effort-to-impressiveness ratio: cheap to run, modern, genuinely useful.
3. **Chose NotebookLM** and decided to clone it fully — then sharpened the goal to *beat* it.
4. **Locked the build decisions** (via a quick Q&A):
   - **Scope:** full feature set, built in phases.
   - **LLM:** Claude (Anthropic) — best for grounded Q&A with citations.
   - **Stack:** Next.js full-stack (one TypeScript codebase, deploys free like your portfolio).
5. **Researched NotebookLM's weaknesses** (Reddit + reviews, 2025–2026) so we'd know exactly where to aim. That research is the foundation of the roadmap.

---

## 3. What NotebookLM is good at vs. where it sucks

**Strong (we must match):** source-grounded answers with citations, multi-document synthesis, the Audio Overview (two-host podcast), and a zero-setup UX.

**Weak (our wedge):**

| Pain point | NotebookLM | Our answer |
|---|---|---|
| Source cap | 50 sources/notebook (free) | No artificial cap |
| Web search | Can't — only what you upload | "Discover sources" from the web, then ingest |
| Isolated notebooks | No cross-notebook querying | Global "ask everything" across all notebooks |
| No public API | Web UI only; people scrape it | Documented REST API |
| Weak export | Copy-paste loses citations | One-click Markdown/JSON export |
| Fixed audio voices | Same two voices | Selectable voices, tone, length |

---

## 4. What we've done so far — Phase 1 (DONE & verified)

A working, source-grounded research app. Verified end-to-end: ingested a real document, asked a question, and Claude streamed back an answer with an inline `[1]` citation pointing to the exact source passage.

**Architecture & cost posture**
- **Next.js 16** full-stack (App Router, TypeScript, Tailwind v4).
- **SQLite** (`better-sqlite3`) for all storage — free, local, no DB server.
- **Local embeddings** (MiniLM via `@huggingface/transformers`) — runs on your machine, **zero API cost**. The model (~25 MB) downloads once on first use.
- **Claude** is the *only* paid dependency, and only at chat/generation time. Model is configurable via `ANTHROPIC_MODEL` (default `claude-opus-4-8`; set `claude-haiku-4-5` for a cheap mode).

**Features shipped**
- Create / delete **notebooks**.
- Add **sources**: PDF upload, URL (fetched + cleaned), or pasted text.
- **Paragraph-aware chunking** tuned for dense documents, with overlap.
- **Retrieval**: embed the question, cosine-match against the notebook's chunks.
- **Grounded streaming chat**: Claude answers *only* from retrieved excerpts, with inline `[n]` citations; refuses to invent facts when sources don't cover the question.
- **Citations UI**: hover a citation chip to see the source snippet.
- **Notes**: save any answer to a notes panel.
- **3-panel workspace**: sources (left) · chat (center) · notes (right).

**How the pieces map to files**
- `src/lib/db.ts` — SQLite schema (notebooks, sources, chunks, messages, notes).
- `src/lib/embeddings.ts` — local MiniLM embeddings + cosine similarity.
- `src/lib/chunker.ts` — paragraph/sentence chunking with overlap.
- `src/lib/extract.ts` — PDF and URL text extraction.
- `src/lib/ingest.ts` — chunk → embed → store pipeline.
- `src/lib/retrieval.ts` — top-K semantic search over a notebook.
- `src/lib/claude.ts` — Claude client + the grounded system prompt.
- `src/app/api/...` — REST routes for notebooks, sources, chat (SSE streaming), notes.
- `src/app/page.tsx`, `src/app/notebook/[id]/page.tsx` — the UI.

---

## 5. Task 2 — Web search as a source (DONE & verified)

The #1 thing NotebookLM users wish they had. There is also **no source cap** anywhere in the code — that half of the task was already true by construction.

- **"🔍 Discover sources"** button in the sources panel: type a query, get web results (title, domain, snippet), and one-click **＋ Add** any of them. The panel stays open so you can add several; already-added results show "✓ Added".
- **Provenance is preserved**: ingested results are `url`-type sources with `origin` = the page URL, flowing through the same chunk → embed → cite pipeline.
- **Zero cost**: search uses DuckDuckGo's HTML endpoint (no API key), parsed with cheerio. Ads are filtered; DDG redirect links are resolved to the real target URL.
- **Files**: `src/lib/websearch.ts` (search + parsing), `src/app/api/search/route.ts` (`GET /api/search?q=`), UI in `src/app/notebook/[id]/page.tsx`.
- **Verified end-to-end**: searched live, ingested a result via the API, confirmed it chunked/embedded with correct provenance (`status: ready`).

---

## 6. Task 4 — Public REST API + full export (DONE & verified)

NotebookLM has no public API and loses citations on copy-paste. We now have both.

- **API-key auth**: keys created/revoked from the home page ("API keys" section). Stored as sha256 hashes (plaintext shown once); format `bny_…`; `last_used_at` tracked.
- **REST API** under `/api/v1` (`Authorization: Bearer bny_…`): list/create/get/delete notebooks, add sources (URL or text), **stateless grounded query** (`POST …/query` → answer + citations, no chat-history side effects), and export (JSON or Markdown).
- **One-click export in the UI**: ⬇ Markdown / ⬇ JSON buttons in the notebook header download everything — sources, full chat **with citations intact**, and notes.
- **Documented** in `API.md` with curl examples for every endpoint.
- **Files**: `src/lib/apikeys.ts` (create/verify/revoke + auth gate), `src/lib/export.ts` (shared JSON/Markdown builders), `src/lib/answer.ts` (non-streaming grounded answer), `src/app/api/keys/`, `src/app/api/v1/…`, `src/app/api/notebooks/[id]/export/`.
- **Verified end-to-end**: 401 without/with-bad/with-revoked key; created notebook + ingested source + queried via the API (answer came back with correct `[1]` citation); both export formats; key revocation.

---

## 7. Task 3 — Cross-notebook "Ask everything" (DONE & verified)

NotebookLM silos every notebook; you can't query across them. We can.

- **"🌐 Ask everything"** entry point on the home page → `/ask`, a streaming chat that retrieves across **all** notebooks at once.
- **Provenance in every citation**: cross-notebook citations carry `notebookId`/`notebookTitle`; the chips read `[n] Notebook › Source` and link straight to that notebook.
- **Retrieval refactor**: one `search()` does both modes — `retrieve(notebookId, …)` (scoped, unchanged) and `retrieveAll(…)` (all notebooks). The grounded system prompt names the notebook each excerpt came from so Claude can attribute correctly. Verified that scoped notebook queries stay isolated (no cross-leak).
- **Public API**: `POST /api/v1/query` (no notebook id) answers across everything with provenance-bearing citations; documented in `API.md`.
- **Files**: `src/lib/retrieval.ts` (`retrieveAll`), `src/lib/answer.ts` (global mode + shared `toCitations`/`citedOnly`), `src/app/api/ask/route.ts` (SSE), `src/app/api/v1/query/route.ts`, `src/app/ask/page.tsx`.
- **Verified end-to-end**: built "Oceans" + "Mountains" notebooks, asked one question spanning both — answer cited `[1]` from Oceans and `[2]` from Mountains, each tagged with its notebook.

This completes the differentiator trio (web search · public API · cross-notebook).

---

## 8. What's next — the roadmap

Tracked as tasks; full detail in `ROADMAP.md`.

- **Task 5 — Studio outputs.** Generate study guides, FAQs, briefing docs, timelines, and an interactive mind map from your sources.
- **Task 6 — Audio Overview.** Claude writes a two-host podcast script + TTS, with **selectable voices, tone, and length** (NotebookLM can't customize this).

**Recommended order:** studio outputs next, then audio to reach feature parity-plus.

---

## 9. How to run it

```bash
cd /Users/pavansaipendry/Desktop/Projects/notebooklm-clone
# add your key:  ANTHROPIC_API_KEY=sk-ant-...   in .env.local
npm run dev
# open http://localhost:3000
```

Ingestion, embeddings, and retrieval all work without a key — only the chat answer needs `ANTHROPIC_API_KEY`.
