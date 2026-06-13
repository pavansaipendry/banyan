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
| Backend logic | `src/lib/` (db, embeddings, chunker, extract, ingest, retrieval, claude, websearch, apikeys, export, answer) |
| API routes | `src/app/api/` |
| UI pages | `src/app/page.tsx` (home), `src/app/notebook/[id]/page.tsx` (workspace), `src/app/ask/page.tsx` (ask everything) |
| Design system | `src/app/globals.css` (tokens + motion), `src/components/Logo.tsx`, `src/app/icon.svg` |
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
6. **Named it Banyan** (was "OpenNotebook") and gave it a real visual identity — monochrome "quiet luxury" (after a first attempt at organic/warm that read cheap).

---

## 3. What NotebookLM is good at vs. where it sucks

**Strong (we must match):** source-grounded answers with citations, multi-document synthesis, the Audio Overview (two-host podcast), and a zero-setup UX.

**Weak (our wedge):**

| Pain point | NotebookLM | Our answer | Status |
|---|---|---|---|
| Source cap | 50 sources/notebook (free) | No artificial cap | ✅ |
| Web search | Can't — only what you upload | "Discover sources" from the web, then ingest | ✅ |
| Isolated notebooks | No cross-notebook querying | Global "ask everything" across all notebooks | ✅ |
| No public API | Web UI only; people scrape it | Documented REST API | ✅ |
| Weak export | Copy-paste loses citations | One-click Markdown/JSON export | ✅ |
| Fixed audio voices | Same two voices | Selectable voices, tone, length | ✅ |

---

## 4. Phase 1 — core RAG (DONE & verified)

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
- **Citations UI**, **notes**, and a **3-panel workspace** (sources · chat · notes).

**How the pieces map to files**
- `src/lib/db.ts` — SQLite schema (notebooks, sources, chunks, messages, notes, api_keys).
- `src/lib/embeddings.ts` — local MiniLM embeddings + cosine similarity.
- `src/lib/chunker.ts` — paragraph/sentence chunking with overlap.
- `src/lib/extract.ts` — PDF and URL text extraction.
- `src/lib/ingest.ts` — chunk → embed → store pipeline.
- `src/lib/retrieval.ts` — top-K semantic search (per-notebook and cross-notebook).
- `src/lib/claude.ts` — Claude client + the grounded system prompt.

---

## 5. Task 2 — Web search as a source (DONE & verified)

The #1 thing NotebookLM users wish they had. There is also **no source cap** anywhere in the code.

- **"🔍 Discover sources"** button in the sources panel: type a query, get web results, one-click **＋ Add**. Provenance preserved (url-type source, origin = page URL).
- **Zero cost**: DuckDuckGo HTML endpoint (no API key), parsed with cheerio.
- **Files**: `src/lib/websearch.ts`, `src/app/api/search/route.ts`, UI in the notebook page.

---

## 6. Task 4 — Public REST API + full export (DONE & verified)

- **API-key auth**: keys created/revoked from the home page; sha256-hashed (`bny_…`, shown once).
- **REST API** under `/api/v1` (`Authorization: Bearer bny_…`): notebooks CRUD, add sources (url/text), stateless grounded **query**, export (JSON/Markdown).
- **One-click UI export**: ⬇ Markdown / ⬇ JSON — keeps chat **citations intact**.
- **Documented** in `API.md`.
- **Files**: `src/lib/apikeys.ts`, `src/lib/export.ts`, `src/lib/answer.ts`, `src/app/api/keys/`, `src/app/api/v1/…`, `src/app/api/notebooks/[id]/export/`.

---

## 7. Task 3 — Cross-notebook "Ask everything" (DONE & verified)

- **"🌳 Ask everything"** → `/ask`, a streaming chat that retrieves across **all** notebooks.
- **Provenance in every citation**: `notebookId`/`notebookTitle`; chips read `[n] Notebook › Source` and link to the notebook.
- **Public API**: `POST /api/v1/query` (no notebook id) answers globally.
- **Files**: `retrieveAll` in `src/lib/retrieval.ts`, global mode in `src/lib/answer.ts`, `src/app/api/ask/route.ts`, `src/app/api/v1/query/route.ts`, `src/app/ask/page.tsx`.

This completes the **differentiator trio**: web search · public API · cross-notebook.

---

## 8. Frontend redesign — "monochrome quiet luxury" (DONE & verified)

Gave Banyan a real visual identity. First tried "organic & warm" (green + amber/gold) — Pavan found it cheap-looking, so we pivoted to **monochrome**.

- **Final direction:** monochrome quiet-luxury (Linear/Vercel) — true-neutral near-black base (`#08090b`, no green tint), **white as the only accent**, hairline borders, restrained grayscale. Chosen by Pavan after rejecting the green/gold v1.
- **Token system** in `globals.css`: `--color-canvas/bark/surface/edge/ink/muted/faint` + `accent` (white) and `accent2` (soft neutral). Subtle white radial glow, neutral scrollbars/selection, glassmorphism headers/footers.
- **Motion (CSS-only, no new deps):** fade-up/pop entrance, streaming typing-dots, shimmer skeleton; honors `prefers-reduced-motion`.
- **Brand:** `src/components/Logo.tsx` (canopy + aerial-roots glyph, `currentColor`) + monochrome `src/app/icon.svg` favicon (default Next favicon removed). Colorful 🌳 emojis replaced by the logo glyph.
- **Pages:** home (logo + solid wordmark, elevated notebook cards, polished empty state, copy-to-clipboard API keys), notebook workspace (glass header, source tiles + status pills, assistant avatar + streaming indicator, white citation chips), ask-everything (monochrome global identity, notebook-path chips).
- **Verified:** fresh Turbopack build serves the monochrome tokens; old palette fully gone; all routes 200. _Gotcha (twice now): a long-running dev server serves **stale CSS** after big token edits — kill it, `rm -rf .next`, restart, and re-check the compiled CSS. See [[banyan-dev-server-cache]]._

---

## 9. Task 5 — Studio outputs (DONE & verified)

Claude turns a notebook's whole corpus into polished, grounded documents — the multi-document synthesis NotebookLM is known for.

- **Four kinds:** study guide, FAQ, timeline, briefing. Each synthesizes across **all** the notebook's ready sources (balanced per-source char cap, not query-targeted top-K), grounded with inline `[n]` citations + a Sources legend.
- **Persisted** in a `studio_outputs` table; generate once, revisit anytime.
- **UI:** "✦ Studio" button in the notebook header opens a modal — generate buttons (with spinners), a list of saved outputs, and a Markdown viewer with Copy / Save to notes.
- **Exports include them:** a `## Studio` section in Markdown, and a `studio` array in JSON.
- **Public API:** `POST /api/v1/notebooks/[id]/studio { kind }` + `GET` to list; documented in `API.md`.
- **Files:** `src/lib/studio.ts` (kinds + generation), `src/app/api/notebooks/[id]/studio/`, `src/app/api/v1/notebooks/[id]/studio/`, modal in the notebook page; `studio_outputs` table in `db.ts`; export wired in `src/lib/export.ts`.
- **Verified end-to-end:** generated a study guide (21 inline citations) and a FAQ via both the internal and authed v1 endpoints; confirmed persistence, 400 on bad kind, 401 without key, and `## Studio` in the export.
- **Fast-follow (not yet built):** interactive **mind map** — deferred because it needs a graph-viz layer; the four text outputs ship first.

---

## 10. Task 6 — Audio Overview (DONE & verified)

The signature NotebookLM feature — a two-host podcast — but **customizable** (tone, length, voices), which NotebookLM can't do, and at **zero cost**.

- **Script (Claude, server):** two hosts **Maya** & **Leo** discuss the notebook's whole corpus as natural spoken dialogue (strictly grounded, no invented facts, no citation markers). Returns JSON `{title, turns:[{speaker, text}]}`; tolerant parser handles fenced/prose-wrapped JSON.
- **Selectable:** 4 **tones** (conversational / energetic / formal / deep-dive) × 3 **lengths** (short ~2m / medium ~5m / long ~10m).
- **Voicing (browser, free):** Web Speech API — **no TTS provider, no API key, no cost** (chosen by Pavan to keep the zero-cost posture). The player picks an OS voice per host, plus speed/pitch controls, play/pause/stop, and a live-highlighted transcript (click any line to start there). Trade-off: live playback only, no MP3 export.
- **Persisted** in `audio_overviews` (script stored as JSON); included in notebook GET and in **exports** (a `## Audio Overviews` transcript section).
- **Public API:** `POST /api/v1/notebooks/[id]/audio { tone, length }` + `GET`; returns the script (TTS is client-side). Documented in `API.md`.
- **Files:** `src/lib/audio.ts`, `src/lib/corpus.ts` (shared whole-notebook gatherer, also now used by studio), `src/components/AudioOverview.tsx` (player), routes under `src/app/api/notebooks/[id]/audio/` and `src/app/api/v1/notebooks/[id]/audio/`; `audio_overviews` table.
- **Verified end-to-end:** generated overviews via internal + authed v1 endpoints (12- and 11-turn scripts, two speakers, grounded); 400 on bad params, 401 without key, persistence confirmed, `## Audio Overviews` in export. _Browser playback (Web Speech API) is client-side — verify by pressing Play in the UI._

🎉 **All six roadmap tasks are done.** Banyan matches NotebookLM's strengths (grounded chat, studio outputs, audio overview) and beats it on every documented weakness (no source cap, web search, cross-notebook, public API, full export, customizable audio).

---

## 11. Accounts shell, landing page & token billing (DONE & verified)

Turned Banyan from a single-screen tool into a product with a front door and a pricing model.

- **Routing:** landing at `/`, mocked auth at `/login`, the app at `/app` (moved from `/`), plus `/settings`. Headers/links updated; "Sign out" → `/`.
- **Landing page (`src/app/page.tsx`):** premium monochrome marketing page with **Lenis** smooth scroll (`npm i lenis`) + IntersectionObserver scroll-reveals; hero, feature rows, pricing strip, final CTA. Includes a **"Skip to the app →"** testing shortcut straight to `/app` (no sign-in), per Pavan.
- **Login (`src/app/login/page.tsx`):** sign-in/sign-up tabs, "Continue with Google" (neutral monochrome G mark — no trademarked color logo), email/password — all **mocked** (any action enters the app; not wired to real auth yet).
- **Logo:** kept our **original** banyan glyph (`src/components/Logo.tsx`) — generated from scratch, so it's IP-safe by construction (Pavan's "don't get sued" ask). No uploaded logo was found on disk; if one is provided later, drop it in `public/`.
- **Token billing (the model-usage charge):** we bill for **model tokens only — tools are free**.
  - `src/lib/pricing.ts` — model catalog + per-MTok rates (Opus 4.8 $5/$25 · Sonnet 4.6 $3/$15 · Haiku 4.5 $1/$5), `resolveModel`, `costUsd`, and `thinkingFor()` which gates adaptive thinking (**Haiku 4.5 doesn't support it — it was 400ing**; caught in verification).
  - `usage` table + `src/lib/usage.ts` — records every Claude call's input/output tokens + computed cost; captured from `finalMessage()` (streaming chat/ask) and `res.usage` (query/studio/audio). All call sites (internal + v1) accept a `model`.
  - **Model picker** in the chat & ask bars (frontier → cheap, persisted in localStorage); **`/settings`** shows total cost, tokens, by-model / by-feature breakdown, and recent calls. `GET /api/usage`.
- **Verified:** real chat on both Haiku and Opus recorded usage with correct per-model cost (Opus ≈6× Haiku); all routes 200; landing renders with no client errors. _Auth is intentionally non-functional for now._

---

## 12. Multi-model support via OpenRouter (DONE & verified)

Banyan is no longer Claude-only — it can use most models on the market.

- **Decision (Pavan):** OpenRouter — one key (`OPENROUTER_API_KEY`) unlocks Claude, GPT, Gemini, Llama, Mistral, DeepSeek, Grok, etc., via an OpenAI-compatible API, and OpenRouter returns the **real cost per call** so billing stays exact.
- **`src/lib/llm.ts`** — provider-agnostic layer (`llmGenerate` / `llmStream` → unified `{text, usage}`). **Routing:** Claude models run on the **native Anthropic SDK** when no OpenRouter key is set (keeps adaptive thinking + works with the existing key); Claude + everything else route through **OpenRouter** (`openai` SDK at `openrouter.ai/api/v1`) once `OPENROUTER_API_KEY` is present. Non-Claude models without the key fail with a clear "add OPENROUTER_API_KEY" error (no crash).
- **All Claude call sites refactored** onto `llm.ts`: chat + ask (streaming), query + studio + audio (non-streaming). `recordUsage` now takes the **real cost** from OpenRouter when available, else computes from the table.
- **Catalog** (`src/lib/pricing.ts`): Claude (native) + a curated cross-provider set (GPT-5.1, Gemini 2.5 Pro/Flash, Llama 3.3, DeepSeek V3, Mistral Large, Grok 3). Non-Anthropic prices are flagged `~approx` (OpenRouter bills actual). Model picker is grouped by provider; `/settings` lists them all.
- **Verified:** native Claude chat still records usage/cost; a non-Claude model without the key returns the graceful error; typecheck + all routes 200. _The OpenRouter happy path needs a key to test live — couldn't verify here._

---

## 13. RAG upgrade — Phase 1: hybrid retrieval + reranking (DONE & verified)

Modernized the retrieval core to the research-backed recipe (hybrid + rerank is the consensus across academic benchmarks, Anthropic's Contextual Retrieval, and production case studies).

- **Keyword index:** SQLite **FTS5 (BM25)** over chunks (`chunks_fts`), synced via triggers + one-time backfill (`db.ts`). Zero new dependencies.
- **Hybrid pipeline** (`src/lib/retrieval.ts`): vector cosine **+** BM25, fused with **Reciprocal Rank Fusion** → ~40-candidate pool → **cross-encoder rerank** → top-K. `retrieveLegacy()` keeps the vector-only baseline for A/B.
- **Reranker** (`src/lib/rerank.ts`): local cross-encoder `Xenova/ms-marco-MiniLM-L-6-v2` via transformers.js — CPU, **no API key, no cost**; graceful fallback to fusion order on any error.
- **Eval harness** (`GET /api/eval`): seeds a known corpus, measures vector-only vs hybrid+rerank recall, self-cleans.
- **Proven:** on easy corpora both tie at ~100% (our vector search is already strong on small/clean notebooks — honest finding); on the **exact-code case** (dense embeddings' documented weak spot) hybrid+rerank lifted **recall@1 90% → 100%** (a missed part code went from not-in-top-5 to rank 1). Real chat still returns grounded, cited answers.
- **Query rewriting (DONE):** `src/lib/queryrewrite.ts` — a cheap Haiku pass before retrieval fixes typos, expands acronyms (keeps both forms, e.g. ML → "ML machine learning"), adds synonyms; feeds the corrected query to vector + keyword + reranker. Graceful fallback; `BANYAN_QUERY_REWRITE=off` to disable; ~$0.0002/query, recorded as `rewrite` usage.
- **Stress-test finding (3-arm eval on an 8.2k-word jumbled doc, 72 chunks):** full pipeline (hybrid+rerank+rewrite) = **100% recall / MRR 1.00, zero failures** across clean/typo/abbrev/paraphrase. Important: hybrid+rerank **without** rewrite *regressed* on brutal typos (33%, worse than vector-only's 100%) because BM25 matches garbage on misspelled tokens and misleads fusion/rerank — **rewriting is what makes hybrid safe.** Re-runnable at `GET /api/eval` (3 arms: vector-only / hybrid / +rewrite).
- **Multi-hop retrieval (DONE):** `src/lib/multihop.ts` — iterative/self-ask. Retrieve hop-1 → cheap Haiku planner says ENOUGH or emits a follow-up query for the missing bridge fact → hop-2 → merge+rerank against the original query, **reserving the final slot for the bridge chunk** so rerank can't drop it. Adaptive (single-hop pays one planner call). Wired into chat/ask/query; `BANYAN_MULTIHOP=off` to disable. Note: the first naive version *regressed* (rerank displaced already-found golds) — the reserve-a-slot fix made it a win.
- **Real benchmark (`GET /api/benchmark`, HotpotQA distractor, official EM/F1, batchable via offset):**
  - 100-Q (Haiku gen): vector-only EM 46% / both-gold 64% → full pipeline EM 54% / both-gold 74% (true acc ~67%). Error split: ~13% verbose-but-right (eval artifact), ~18% retrieval miss, ~15% reasoning miss.
  - +Multi-hop (100-Q): TRUE acc 67%→76%, EM 51%→61%, F1 0.66→0.73, both-gold 75%→82%, retrieval-miss 17→12 AND reasoning-miss 16→12. Multi-hop is what converted the retrieval gains into answers.
  - **Honest take:** ~67% true accuracy with the *cheap* model is okay-not-great; clear path up: LLM-judge eval (reveals true score), Opus for reasoning, multi-hop (done) for retrieval.
- **LLM-judge scoring (DONE):** the benchmark now grades semantic correctness, not just string overlap. `GET /api/benchmark?judge=1` runs a cheap Haiku grader per (question × arm) that reads question + gold + prediction and returns YES/NO — counting paraphrases EM/F1/`contains` miss (gold "American" vs pred "United States"; gold "yes" vs "Yes, both were directors"). Output gains a `true-accuracy% (LLM-judge)` field per arm, and the error-split (`verbose_right` / `reasoning_miss` / `retrieval_miss`) is driven by the judge verdict instead of the brittle substring test when it's on. Graceful: any judge-call error falls back to `contains` so a flaky call never breaks a 100-question run. Off by default (`?judge=1` to enable). Verified live (n=3): judge runs, records usage, feeds the diagnosis, surfaces true accuracy.
- **Deferred (cheap follow-ups):** contextual retrieval (adds ingest cost), chunk-size→~512.

**Phase 2 (planned):** GraphRAG as an *additional feature* for global/whole-library questions (wired into "Ask everything"/Studio), gated due to its LLM-per-chunk ingest cost. Pairs with the eventual Postgres/pgvector + auth migration.

---

## 13a. Public evals page — model sweep, neutral judge, latency (DONE & verified)

Turned the internal benchmark into a public **/evals** credibility page: "most RAG products show a demo; we show the numbers." A static committed snapshot rendered as a fast server page (linked from the landing nav).

- **Benchmark generalized** (`src/app/api/benchmark/route.ts`): `?model=` (any generator), `?arm=` (run one retrieval arm so a multi-model sweep doesn't pay 3×), `?judgeModel=` (configurable grader), `?judge=1`. The generator call is now **streamed** to capture **TTFT (time-to-first-token)** alongside full-answer latency + per-call cost. Empty/abstained answers now correctly score **wrong** (was an LLM-judge false-positive). Latency stats exclude zero-TTFT (empty) responses.
- **Claude stays native** (`src/lib/llm.ts`): `viaOpenRouter` now routes **only non-Anthropic** models through OpenRouter — so adding `OPENROUTER_API_KEY` (for the DeepSeek judge) no longer silently re-routes/re-bills Claude, and keeps adaptive thinking.
- **Sweep runner** (`scripts/run-evals.mjs`): sequential (clean latency, no contention), merges two 50-Q batches into an exact 100-Q result per model, writes `src/app/evals/results.json`.
- **The Haiku-beats-Sonnet mystery — solved.** First sweep (Haiku self-judging) gave a nonsensical Haiku 84% / Sonnet 74% / Opus 85%. Swapping to a **neutral judge (DeepSeek V3 via OpenRouter — different model family, can't self-prefer)** fixed it: **Haiku 82% / Sonnet 79% / Opus 84%** — frontier on top, tight 5-pt band. Haiku had been over-crediting itself (84→82); Sonnet had been unfairly penalized (74→79). Diagnosed live: Sonnet both *abstained* (empty answer) and *over-explained* on the same terse-answer question — classic over-refusal/verbosity on extractive QA, plus the documented LLM-judge self-preference bias.
- **Final numbers (HotpotQA distractor, 100Q, multi-hop arm, DeepSeek judge, 2026-06-13):** Haiku 4.5 — 82% true / EM 61 / F1 0.76 / TTFT 644ms / $0.10. Sonnet 4.6 — 79% / 58 / 0.69 / 1168ms / $0.29. Opus 4.8 — 84% / 67 / 0.79 / 1314ms / $0.65. Retrieval (both-gold) 82/84/83 — confirms retrieval is even across models; the spread is generator + noise. **Takeaway:** the pipeline (not the model) does the heavy lifting; Haiku is the value pick (82% at 1/7 Opus cost, 2× faster perceived); all three sub-1.3s TTFT.
- **Files:** `src/app/evals/page.tsx` + `results.json`, `scripts/run-evals.mjs`, nav link in `src/app/page.tsx`. Reproduce: `GET /api/benchmark?model=…&arm=multiHop&judge=1&judgeModel=deepseek/deepseek-chat&n=50&offset=0` or `node scripts/run-evals.mjs`. _Note: the DeepSeek judge needs `OPENROUTER_API_KEY`; the sweep is otherwise Anthropic-native._

---

## 14. What's next — backlog

- **Wire real auth** (Google OAuth + email) and real per-user billing/metering when ready — the UI shell and usage ledger are in place.
- **Confirm non-Claude prices/IDs** against openrouter.ai/models (billing uses OpenRouter's real cost regardless, so this is display-only).
- **Studio mind map** — the one deferred sub-feature (needs a graph-viz layer).
- **Polish / hardening:** PDF upload via the public API, source re-processing, auth on the internal `/api/*` routes if deployed, optional paid TTS for downloadable MP3s.

---

## 15. How to run it

```bash
cd /Users/pavansaipendry/Desktop/Projects/notebooklm-clone
# add your key:  ANTHROPIC_API_KEY=sk-ant-...   in .env.local
npm run dev
# open http://localhost:3000
```

Ingestion, embeddings, web search, retrieval, and export all work without a key — only the chat answer needs `ANTHROPIC_API_KEY`.
