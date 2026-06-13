import db from "./db";
import { embed, cosine, fromBuffer } from "./embeddings";

export interface RetrievedChunk {
  n: number; // citation number
  chunkId: string;
  sourceId: string;
  sourceTitle: string;
  text: string;
  score: number;
}

interface ChunkRow {
  id: string;
  source_id: string;
  text: string;
  embedding: Buffer;
  source_title: string;
}

// Brute-force cosine over the notebook's chunks. Notebook corpora are small
// (thousands of chunks), so this is fast and needs no vector database.
export async function retrieve(
  notebookId: string,
  query: string,
  topK = 8
): Promise<RetrievedChunk[]> {
  const rows = db
    .prepare(
      `SELECT c.id, c.source_id, c.text, c.embedding, s.title as source_title
       FROM chunks c JOIN sources s ON s.id = c.source_id
       WHERE c.notebook_id = ? AND s.status = 'ready'`
    )
    .all(notebookId) as ChunkRow[];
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
    text: row.text,
    score,
  }));
}
