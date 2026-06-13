import db from "./db";
import { embed, cosine, fromBuffer } from "./embeddings";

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

// Brute-force cosine over chunks; notebookId = null searches every notebook.
// Corpora are small (thousands of chunks), so this is fast and needs no
// vector database.
async function search(
  notebookId: string | null,
  query: string,
  topK: number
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

  const [qVec] = await embed([query]);
  const scored = rows
    .map((r) => ({ row: r, score: cosine(qVec, fromBuffer(r.embedding)) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);

  return scored.map(({ row, score }, i) => ({
    n: i + 1,
    chunkId: row.id,
    sourceId: row.source_id,
    sourceTitle: row.source_title,
    ...(notebookId
      ? {}
      : { notebookId: row.notebook_id, notebookTitle: row.notebook_title ?? undefined }),
    text: row.text,
    score,
  }));
}

export const retrieve = (notebookId: string, query: string, topK = 8) =>
  search(notebookId, query, topK);

// Cross-notebook: results carry which notebook each excerpt came from.
export const retrieveAll = (query: string, topK = 10) => search(null, query, topK);
