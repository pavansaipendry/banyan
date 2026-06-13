import db, { newId } from "./db";
import { chunkText } from "./chunker";
import { embed, toBuffer } from "./embeddings";

export async function ingestSource(opts: {
  notebookId: string;
  title: string;
  type: "pdf" | "url" | "text";
  origin?: string;
  text: string;
}): Promise<{ sourceId: string; chunkCount: number }> {
  const sourceId = newId();
  db.prepare(
    `INSERT INTO sources (id, notebook_id, title, type, origin, status, char_count)
     VALUES (?, ?, ?, ?, ?, 'processing', ?)`
  ).run(sourceId, opts.notebookId, opts.title, opts.type, opts.origin ?? null, opts.text.length);

  try {
    const chunks = chunkText(opts.text);
    if (chunks.length === 0) throw new Error("No extractable text in source");
    const vectors = await embed(chunks);
    const insert = db.prepare(
      `INSERT INTO chunks (id, source_id, notebook_id, idx, text, embedding) VALUES (?, ?, ?, ?, ?, ?)`
    );
    const tx = db.transaction(() => {
      chunks.forEach((text, i) => {
        insert.run(newId(), sourceId, opts.notebookId, i, text, toBuffer(vectors[i]));
      });
      db.prepare(`UPDATE sources SET status = 'ready' WHERE id = ?`).run(sourceId);
    });
    tx();
    return { sourceId, chunkCount: chunks.length };
  } catch (err) {
    db.prepare(`UPDATE sources SET status = 'error' WHERE id = ?`).run(sourceId);
    throw err;
  }
}
