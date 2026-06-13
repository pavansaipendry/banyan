import db from "./db";

interface NotebookRow { id: string; title: string; emoji: string; created_at: string }
interface SourceRow {
  id: string; title: string; type: string; origin: string | null;
  status: string; char_count: number; created_at: string;
}
interface MessageRow {
  id: string; role: string; content: string; citations: string | null; created_at: string;
}
interface NoteRow { id: string; title: string; content: string; created_at: string }
interface StudioRow { id: string; kind: string; title: string; content: string; created_at: string }
interface AudioRow { id: string; title: string; tone: string; length: string; turns: { speaker: string; text: string }[]; created_at: string }
interface Citation { n: number; sourceId: string; sourceTitle: string; snippet: string }

export interface NotebookExport {
  notebook: NotebookRow;
  sources: SourceRow[];
  messages: (Omit<MessageRow, "citations"> & { citations: Citation[] })[];
  notes: NoteRow[];
  studio: StudioRow[];
  audio: AudioRow[];
  exported_at: string;
}

export function exportNotebook(notebookId: string): NotebookExport | null {
  const notebook = db
    .prepare(`SELECT * FROM notebooks WHERE id = ?`)
    .get(notebookId) as NotebookRow | undefined;
  if (!notebook) return null;
  const sources = db
    .prepare(
      `SELECT id, title, type, origin, status, char_count, created_at
       FROM sources WHERE notebook_id = ? ORDER BY created_at ASC`
    )
    .all(notebookId) as SourceRow[];
  const messages = (db
    .prepare(`SELECT * FROM messages WHERE notebook_id = ? ORDER BY created_at ASC`)
    .all(notebookId) as MessageRow[]).map((m) => ({
    ...m,
    citations: m.citations ? (JSON.parse(m.citations) as Citation[]) : [],
  }));
  const notes = db
    .prepare(`SELECT id, title, content, created_at FROM notes WHERE notebook_id = ? ORDER BY created_at ASC`)
    .all(notebookId) as NoteRow[];
  const studio = db
    .prepare(`SELECT id, kind, title, content, created_at FROM studio_outputs WHERE notebook_id = ? ORDER BY created_at ASC`)
    .all(notebookId) as StudioRow[];
  const audio = (db
    .prepare(`SELECT id, title, tone, length, script, created_at FROM audio_overviews WHERE notebook_id = ? ORDER BY created_at ASC`)
    .all(notebookId) as (Omit<AudioRow, "turns"> & { script: string })[]).map((a) => {
    const { script, ...rest } = a;
    return { ...rest, turns: JSON.parse(script) as AudioRow["turns"] };
  });
  return { notebook, sources, messages, notes, studio, audio, exported_at: new Date().toISOString() };
}

// Citations survive export — the gap NotebookLM's copy-paste loses.
export function exportMarkdown(data: NotebookExport): string {
  const { notebook, sources, messages, notes, studio, audio } = data;
  const lines: string[] = [
    `# ${notebook.emoji} ${notebook.title}`,
    ``,
    `_Exported from Banyan on ${data.exported_at.slice(0, 10)}_`,
    ``,
    `## Sources`,
    ``,
  ];
  sources.forEach((s, i) => {
    const origin = s.origin ? (s.type === "url" ? ` — <${s.origin}>` : ` — ${s.origin}`) : "";
    lines.push(`${i + 1}. **${s.title}** (${s.type}${origin})`);
  });

  if (messages.length) {
    lines.push(``, `## Chat`, ``);
    for (const m of messages) {
      if (m.role === "user") {
        lines.push(`### ❓ ${m.content}`, ``);
      } else {
        lines.push(m.content, ``);
        if (m.citations.length) {
          lines.push(
            `> **Citations**`,
            ...m.citations.map(
              (c) => `> - [${c.n}] ${c.sourceTitle}: "${c.snippet.replace(/\s+/g, " ").trim()}…"`
            ),
            ``
          );
        }
      }
    }
  }

  if (studio.length) {
    lines.push(`## Studio`, ``);
    for (const s of studio) {
      lines.push(`### ${s.title}`, ``, s.content, ``);
    }
  }

  if (audio.length) {
    lines.push(`## Audio Overviews`, ``);
    for (const a of audio) {
      lines.push(`### ${a.title}`, ``, `_${a.tone} · ${a.length}_`, ``);
      for (const t of a.turns) lines.push(`**${t.speaker}:** ${t.text}`, ``);
    }
  }

  if (notes.length) {
    lines.push(`## Notes`, ``);
    for (const n of notes) {
      lines.push(`### ${n.title}`, ``, n.content, ``);
    }
  }
  return lines.join("\n");
}
