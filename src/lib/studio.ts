import db, { newId } from "./db";
import { anthropic, MODEL } from "./claude";

// Studio outputs synthesize across a notebook's *entire* corpus (not a
// query-targeted top-K like chat), so we gather all ready chunks per source.
export const STUDIO_KINDS = {
  study_guide: {
    title: "Study Guide",
    instruction:
      "Create a comprehensive **study guide** for this material. Include: a short overview, the key concepts each with a clear definition, thematic summaries grouped under headings, and a set of review questions with brief answers at the end. Use Markdown headings and bullet lists.",
  },
  faq: {
    title: "FAQ",
    instruction:
      "Generate a thorough **FAQ** covering the most important questions a careful reader would ask about this material. Group related questions under Markdown headings. Each answer must be grounded and concise.",
  },
  timeline: {
    title: "Timeline",
    instruction:
      "Extract a chronological **timeline** of the key events, dates, and milestones referenced in the sources, ordered earliest to latest as a Markdown list. If the material contains few explicit dates, build the best ordered sequence you can and note where dates are absent.",
  },
  briefing: {
    title: "Briefing",
    instruction:
      "Write a concise executive **briefing document**: a one-paragraph overview, the key findings as bullets, the implications (why it matters), and any open questions or gaps. Keep it skimmable with Markdown headings.",
  },
} as const;

export type StudioKind = keyof typeof STUDIO_KINDS;
export const isStudioKind = (k: string): k is StudioKind => k in STUDIO_KINDS;

export interface StudioOutput {
  id: string;
  kind: StudioKind;
  title: string;
  content: string;
  created_at: string;
}

interface ChunkRow { sid: string; title: string; text: string }

// Balanced coverage: cap each source to budget/N chars so one big source
// can't crowd out the others.
function gatherSources(notebookId: string, budget = 48000) {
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

export async function generateStudio(
  notebookId: string,
  kind: StudioKind
): Promise<StudioOutput> {
  const cfg = STUDIO_KINDS[kind];
  const sources = gatherSources(notebookId);
  if (sources.length === 0) throw new Error("notebook has no ready sources");

  const sourceBlock = sources
    .map((s) => `[${s.n}] "${s.title}"\n${s.text}`)
    .join("\n\n---\n\n");
  const system = `You are a source-grounded research assistant producing a polished studio document. Use ONLY the source excerpts below. Cite claims inline like [1] or [2][3], referring to the numbered sources. Never invent facts — if the sources don't cover something, say so. Output clean Markdown. Do NOT add a top-level # title (one is added for you).

SOURCES:
${sourceBlock}`;

  const res = await anthropic.messages.create({
    model: MODEL,
    max_tokens: 4096,
    thinking: { type: "adaptive" },
    system,
    messages: [{ role: "user", content: cfg.instruction }],
  });
  let content = res.content
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("");

  // Append a sources legend so the inline [n] markers are meaningful in the
  // viewer and in exports.
  content +=
    "\n\n---\n\n**Sources**\n" +
    sources.map((s) => `${s.n}. ${s.title}`).join("\n");

  const id = newId();
  db.prepare(
    `INSERT INTO studio_outputs (id, notebook_id, kind, title, content) VALUES (?, ?, ?, ?, ?)`
  ).run(id, notebookId, kind, cfg.title, content);
  return { id, kind, title: cfg.title, content, created_at: new Date().toISOString() };
}

export function listStudio(notebookId: string): StudioOutput[] {
  return db
    .prepare(
      `SELECT id, kind, title, content, created_at FROM studio_outputs
       WHERE notebook_id = ? ORDER BY created_at DESC`
    )
    .all(notebookId) as StudioOutput[];
}

export function deleteStudio(id: string): boolean {
  return db.prepare(`DELETE FROM studio_outputs WHERE id = ?`).run(id).changes > 0;
}
