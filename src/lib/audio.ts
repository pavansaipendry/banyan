import db, { newId } from "./db";
import { anthropic } from "./claude";
import { gatherNotebookSources } from "./corpus";
import { DEFAULT_MODEL, thinkingFor, type ModelId } from "./pricing";
import { recordUsage } from "./usage";

// Two fixed host personas; the browser maps each to a chosen voice.
export const HOST_A = "Maya";
export const HOST_B = "Leo";

export const AUDIO_TONES = {
  conversational: "warm, friendly and casual — like two smart friends chatting",
  energetic: "upbeat, fast-paced and enthusiastic, with genuine excitement",
  formal: "polished and professional, like a well-produced news segment",
  deepdive: "thoughtful and analytical, probing the nuances and implications",
} as const;
export type AudioTone = keyof typeof AUDIO_TONES;
export const isTone = (t: string): t is AudioTone => t in AUDIO_TONES;

export const AUDIO_LENGTHS = {
  short: { label: "Short (~2 min)", exchanges: "about 8" },
  medium: { label: "Medium (~5 min)", exchanges: "about 16" },
  long: { label: "Long (~10 min)", exchanges: "about 28" },
} as const;
export type AudioLength = keyof typeof AUDIO_LENGTHS;
export const isLength = (l: string): l is AudioLength => l in AUDIO_LENGTHS;

export interface Turn { speaker: string; text: string }
export interface AudioOverview {
  id: string;
  title: string;
  tone: string;
  length: string;
  turns: Turn[];
  created_at: string;
}

function parseScript(raw: string): { title: string; turns: Turn[] } {
  // Claude is asked for a JSON object; tolerate prose/code-fences around it.
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start === -1 || end === -1) throw new Error("model did not return a script");
  const parsed = JSON.parse(raw.slice(start, end + 1));
  const turns: Turn[] = Array.isArray(parsed.turns)
    ? parsed.turns
        .filter((t: Turn) => t && typeof t.text === "string" && t.text.trim())
        .map((t: Turn) => ({
          speaker: t.speaker === HOST_B ? HOST_B : HOST_A,
          text: t.text.trim(),
        }))
    : [];
  if (turns.length === 0) throw new Error("script had no usable dialogue");
  return { title: String(parsed.title || "Audio Overview"), turns };
}

export async function generateAudio(
  notebookId: string,
  tone: AudioTone,
  length: AudioLength,
  model: ModelId = DEFAULT_MODEL
): Promise<AudioOverview> {
  const sources = gatherNotebookSources(notebookId);
  if (sources.length === 0) throw new Error("notebook has no ready sources");

  const sourceBlock = sources
    .map((s) => `[${s.n}] "${s.title}"\n${s.text}`)
    .join("\n\n---\n\n");

  const system = `You are the writer of a two-host podcast called an "Audio Overview". The hosts are ${HOST_A} and ${HOST_B}. Write a natural spoken-word dialogue that explains the source material to a curious listener.

Rules:
- Base EVERYTHING strictly on the sources below. Never invent facts, names, numbers, or quotes. If something isn't covered, don't claim it.
- This is spoken audio: no headings, no bullet points, no citation markers like [1]. Write how people actually talk — contractions, brief reactions, the occasional "right", "exactly", "so here's the wild part".
- ${HOST_A} tends to guide the conversation; ${HOST_B} digs into details and asks the questions a listener would.
- Open with a quick hook, cover the key ideas, and close with a satisfying takeaway.
- Tone: ${AUDIO_TONES[tone]}.
- Length: ${AUDIO_LENGTHS[length].exchanges} back-and-forth exchanges.

Return ONLY a JSON object, no other text:
{"title": "<short catchy episode title>", "turns": [{"speaker": "${HOST_A}", "text": "..."}, {"speaker": "${HOST_B}", "text": "..."}]}

SOURCES:
${sourceBlock}`;

  const res = await anthropic.messages.create({
    model,
    max_tokens: 8192,
    ...thinkingFor(model),
    system,
    messages: [{ role: "user", content: "Write the Audio Overview script now." }],
  });
  const raw = res.content
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("");
  const { title, turns } = parseScript(raw);

  recordUsage({
    notebookId,
    model,
    feature: "audio",
    inputTokens: res.usage.input_tokens,
    outputTokens: res.usage.output_tokens,
  });

  const id = newId();
  db.prepare(
    `INSERT INTO audio_overviews (id, notebook_id, title, tone, length, script)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(id, notebookId, title, tone, length, JSON.stringify(turns));
  return { id, title, tone, length, turns, created_at: new Date().toISOString() };
}

interface AudioRow {
  id: string;
  title: string;
  tone: string;
  length: string;
  script: string;
  created_at: string;
}

export function listAudio(notebookId: string): AudioOverview[] {
  const rows = db
    .prepare(
      `SELECT id, title, tone, length, script, created_at FROM audio_overviews
       WHERE notebook_id = ? ORDER BY created_at DESC`
    )
    .all(notebookId) as AudioRow[];
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    tone: r.tone,
    length: r.length,
    turns: JSON.parse(r.script) as Turn[],
    created_at: r.created_at,
  }));
}

export function deleteAudio(id: string): boolean {
  return db.prepare(`DELETE FROM audio_overviews WHERE id = ?`).run(id).changes > 0;
}
