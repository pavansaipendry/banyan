import db from "./db";

export interface CorpusSource {
  n: number;
  title: string;
  text: string;
}

interface ChunkRow { sid: string; title: string; text: string }

// Gather a notebook's whole corpus for synthesis tasks (studio, audio) — not
// query-targeted like chat retrieval. Each source is capped to budget/N chars
// so one big source can't crowd out the others.
export function gatherNotebookSources(notebookId: string, budget = 48000): CorpusSource[] {
  const rows = db
    .prepare(
      `SELECT s.id sid, s.title, c.text
       FROM chunks c JOIN sources s ON s.id = c.source_id
       WHERE c.notebook_id = ? AND s.status = 'ready'
       ORDER BY s.created_at, c.idx`
    )
    .all(notebookId) as ChunkRow[];

  const bySource = new Map<string, { title: string; texts: string[] }>();
  for (const r of rows) {
    if (!bySource.has(r.sid)) bySource.set(r.sid, { title: r.title, texts: [] });
    bySource.get(r.sid)!.texts.push(r.text);
  }
  const sources = [...bySource.values()];
  if (sources.length === 0) return [];
  const perCap = Math.floor(budget / sources.length);
  return sources.map((s, i) => ({
    n: i + 1,
    title: s.title,
    text: s.texts.join("\n\n").slice(0, perCap),
  }));
}
