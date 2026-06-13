import db from "./db";
import { embed, cosine, fromBuffer } from "./embeddings";
import { rerank } from "./rerank";
import { rewriteQuery } from "./queryrewrite";

export interface RetrievedChunk {
  n: number; // citation number
  chunkId: string;
  sourceId: string;
  sourceTitle: string;
  notebookId?: string; // set on cross-notebook retrieval
  notebookTitle?: string;
  text: string;
  score: number;
}

interface ChunkRow {
  id: string;
  source_id: string;
  notebook_id: string;
  text: string;
  embedding: Buffer;
  source_title: string;
  notebook_title: string | null;
}

// Hybrid retrieval, research-backed pipeline:
//   vector (cosine) + keyword (BM25/FTS5) → Reciprocal Rank Fusion
//   → cross-encoder rerank → top-K.
// Set HYBRID=false in retrieveLegacy for an A/B baseline (used by the eval).
const CANDIDATES = 40; // pool size handed to the reranker (~50 is the sweet spot)
const RRF_K = 60;

// Build a safe FTS5 MATCH expression from free text: alnum tokens, OR-joined.
function ftsQuery(query: string): string | null {
  const tokens = (query.toLowerCase().match(/[a-z0-9]{2,}/g) ?? []).slice(0, 24);
  if (tokens.length === 0) return null;
  return [...new Set(tokens)].map((t) => `"${t}"`).join(" OR ");
}

function keywordRanked(notebookId: string | null, query: string, limit: number): string[] {
  const expr = ftsQuery(query);
  if (!expr) return [];
  try {
    const rows = db
      .prepare(
        `SELECT chunk_id FROM chunks_fts
         WHERE chunks_fts MATCH ? ${notebookId ? "AND notebook_id = ?" : ""}
         ORDER BY bm25(chunks_fts) LIMIT ?`
      )
      .all(...(notebookId ? [expr, notebookId, limit] : [expr, limit])) as { chunk_id: string }[];
    return rows.map((r) => r.chunk_id);
  } catch {
    return []; // FTS hiccup → fall back to vector-only
  }
}

// Reciprocal Rank Fusion over several ranked id lists.
function rrf(lists: string[][]): string[] {
  const scores = new Map<string, number>();
  for (const list of lists) {
    list.forEach((id, rank) => {
      scores.set(id, (scores.get(id) ?? 0) + 1 / (RRF_K + rank));
    });
  }
  return [...scores.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
}

async function search(
  notebookId: string | null,
  query: string,
  topK: number,
  hybrid = true,
  rewrite = true
): Promise<RetrievedChunk[]> {
  const rows = db
    .prepare(
      `SELECT c.id, c.source_id, c.notebook_id, c.text, c.embedding,
              s.title as source_title, n.title as notebook_title
       FROM chunks c
       JOIN sources s ON s.id = c.source_id
       JOIN notebooks n ON n.id = c.notebook_id
       WHERE s.status = 'ready' ${notebookId ? "AND c.notebook_id = ?" : ""}`
    )
    .all(...(notebookId ? [notebookId] : [])) as ChunkRow[];
  if (rows.length === 0) return [];
  const byId = new Map(rows.map((r) => [r.id, r]));

  // 0) query rewriting (spell-correct + expand acronyms + synonyms)
  const eq = hybrid && rewrite ? await rewriteQuery(query, notebookId) : query;

  // 1) vector ranking
  const [qVec] = await embed([eq]);
  const vectorRanked = rows
    .map((r) => ({ id: r.id, score: cosine(qVec, fromBuffer(r.embedding)) }))
    .sort((a, b) => b.score - a.score);
  const cosineById = new Map(vectorRanked.map((v) => [v.id, v.score]));

  let orderedIds: string[];
  if (hybrid) {
    // 2) keyword ranking + 3) RRF fusion → candidate pool
    const keyword = keywordRanked(notebookId, eq, CANDIDATES);
    orderedIds = rrf([vectorRanked.slice(0, CANDIDATES).map((v) => v.id), keyword]).slice(
      0,
      CANDIDATES
    );
  } else {
    orderedIds = vectorRanked.slice(0, CANDIDATES).map((v) => v.id);
  }

  const candidates = orderedIds.map((id) => byId.get(id)!).filter(Boolean);

  // 4) cross-encoder rerank → top-K  (legacy/baseline skips it)
  const finalRows = hybrid
    ? (await rerank(eq, candidates.map((c) => ({ id: c.id, text: c.text })), topK)).map(
        (x) => byId.get(x.id)!
      )
    : candidates.slice(0, topK);

  return finalRows.map((row, i) => ({
    n: i + 1,
    chunkId: row.id,
    sourceId: row.source_id,
    sourceTitle: row.source_title,
    ...(notebookId
      ? {}
      : { notebookId: row.notebook_id, notebookTitle: row.notebook_title ?? undefined }),
    text: row.text,
    score: cosineById.get(row.id) ?? 0,
  }));
}

export const retrieve = (notebookId: string, query: string, topK = 8) =>
  search(notebookId, query, topK);

// Cross-notebook: results carry which notebook each excerpt came from.
export const retrieveAll = (query: string, topK = 10) => search(null, query, topK);

// A/B variants for the eval harness:
//   legacy    = vector-only (no keyword, no rerank, no rewrite)
//   noRewrite = hybrid + rerank but WITHOUT query rewriting
export const retrieveLegacy = (notebookId: string | null, query: string, topK = 8) =>
  search(notebookId, query, topK, false, false);
export const retrieveNoRewrite = (notebookId: string | null, query: string, topK = 8) =>
  search(notebookId, query, topK, true, false);
