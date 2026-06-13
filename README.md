# Banyan

A source-grounded research assistant. Plant your documents; Banyan grows every answer from
them — with inline citations back to the exact passage, and a refusal to invent anything that
isn't in your sources. In the spirit of NotebookLM, powered by Claude, with embeddings that
run locally at zero API cost.

## How it works

```
Source (PDF / URL / text)
  → extract → chunk with overlap → local MiniLM embeddings → store in SQLite + FTS5

Question
  → rewrite (typos, acronyms)
  → hybrid search: vector + BM25, fused (RRF) → cross-encoder rerank
  → multi-hop self-ask for bridge facts
  → Claude answers ONLY from the retrieved excerpts, with [n] citations → streamed to the UI
```

The retrieval is hybrid (dense + keyword) with reranking, query rewriting, and iterative
multi-hop — the research-backed recipe for grounded question answering.

## Results

Benchmarked on **HotpotQA** (hard multi-hop QA: 100 questions, each with 2 relevant + 8
distractor paragraphs), retrieval held fixed, scored by a **neutral LLM judge** (DeepSeek V3 —
a different model family, so it can't favor its own outputs). Live at `/evals`.

| Generator | True accuracy | EM | F1 | TTFT | Cost / 100Q |
|-----------|:-------------:|:--:|:--:|:----:|:-----------:|
| Haiku 4.5 | 82% | 61% | 0.76 | 644ms | $0.10 |
| Sonnet 4.6 | 79% | 58% | 0.69 | 1168ms | $0.29 |
| Opus 4.8 | 84% | 67% | 0.79 | 1314ms | $0.65 |

All three land within a 5-point band — the pipeline, not the model, does the heavy lifting.
Reproduce any row: `GET /api/benchmark?model=<id>&arm=multiHop&judge=1&judgeModel=deepseek/deepseek-chat`.

## Architecture

Next.js (App Router, TypeScript, Tailwind) full-stack · SQLite (`better-sqlite3`) + FTS5 ·
`@huggingface/transformers` for local embeddings and reranking · Anthropic Claude SDK natively,
other providers via OpenRouter. A documented public REST API lives under `/api/v1` (see
[`API.md`](./API.md)).

```bash
echo "ANTHROPIC_API_KEY=sk-ant-..." > .env.local && npm run dev   # → http://localhost:3000
```
