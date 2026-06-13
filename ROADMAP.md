# OpenNotebook — Roadmap & Competitive Strategy

A source-grounded research assistant (NotebookLM-class) powered by Claude, built to win
where NotebookLM (~12M MAU) falls short.

## Where NotebookLM is strong (we must match this)
- **Source-grounded answers** — answers come only from uploaded sources, with citations
  back to the original passage. This is the core trust feature; non-negotiable.
- **Audio Overviews** — the two-host podcast is the signature wow feature.
- **Multi-document synthesis** — study guides, briefings, FAQs, timelines across sources.
- **Zero-friction UX** — no setup, no prompt engineering needed.

## Where NotebookLM sucks (our wedge)
| Pain point | Their behavior | Our answer |
|---|---|---|
| Source cap | 50 sources/notebook (free) | No artificial cap |
| No web search | Strictly limited to what you upload | "Discover sources" — search the web, preview, one-click ingest with provenance |
| Isolated notebooks | No cross-notebook querying | Global "Ask everything" across all notebooks, citations carry notebook provenance |
| No public API | Web UI only; power users scrape | Documented REST API with API-key auth for upload/query/export |
| Weak export | Copy-paste loses citations | One-click Markdown/JSON export of notes, chats, citations |
| Fixed audio voices | Same two voices, no customization | Selectable voices, tone, length for Audio Overviews |
| Complex-doc quality drop | Degrades on long/dense sources | Claude + careful chunking/retrieval tuned for dense documents |

## Phases
1. **Core RAG** (now): notebooks, ingestion (PDF/URL/text/paste), local embeddings
   (transformers.js MiniLM — zero cost), chat with inline citations, notes. SQLite storage.
2. **Studio outputs**: study guide, FAQ, briefing doc, timeline, interactive mind map.
3. **Differentiators**: web-search sources, cross-notebook ask, REST API, full export.
4. **Audio Overview**: Claude-written two-host script + TTS with customizable voices.

## Cost posture
- Embeddings: local (free). Storage: SQLite (free). Hosting: Vercel/local (free).
- Only paid dependency: Claude API calls at chat/generation time.
  Model: `ANTHROPIC_MODEL` env (default `claude-opus-4-8`; set `claude-haiku-4-5` for cheap mode).
