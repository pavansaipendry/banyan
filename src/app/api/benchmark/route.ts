import { NextRequest, NextResponse } from "next/server";
import db, { newId } from "@/lib/db";
import { ingestSource } from "@/lib/ingest";
import { retrieve, retrieveLegacy } from "@/lib/retrieval";
import { llmGenerate } from "@/lib/llm";
import { recordUsage } from "@/lib/usage";
import type { ModelId } from "@/lib/pricing";

export const runtime = "nodejs";
export const maxDuration = 800;

// REAL benchmark: HotpotQA (distractor) — the standard hard multi-hop QA set.
// Each question ships 10 paragraphs (2 gold + 8 distractors); multi-hop means
// the system must find BOTH gold paragraphs and combine them. We ingest those
// into Banyan, run OLD (vector-only) vs NEW (hybrid+rerank+rewrite) retrieval +
// grounded generation, and score with HotpotQA's official Exact-Match / F1.
// Questions are written by the HotpotQA authors, not us — no leakage.

interface HotpotRow {
  question: string;
  answer: string;
  type: string;
  level: string;
  supporting_facts: { title: string[]; sent_id: number[] };
  context: { title: string[]; sentences: string[][] };
}

const GEN_MODEL: ModelId = "claude-haiku-4-5"; // held fixed so we isolate retrieval

function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/\b(a|an|the)\b/g, " ")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
function em(pred: string, gold: string): number {
  return normalize(pred) === normalize(gold) ? 1 : 0;
}
function f1(pred: string, gold: string): number {
  const p = normalize(pred).split(" ").filter(Boolean);
  const g = normalize(gold).split(" ").filter(Boolean);
  if (!p.length || !g.length) return p.length === g.length ? 1 : 0;
  const gc: Record<string, number> = {};
  g.forEach((t) => (gc[t] = (gc[t] || 0) + 1));
  let same = 0;
  const pc: Record<string, number> = {};
  p.forEach((t) => (pc[t] = (pc[t] || 0) + 1));
  for (const t in pc) if (gc[t]) same += Math.min(pc[t], gc[t]);
  if (!same) return 0;
  const prec = same / p.length;
  const rec = same / g.length;
  return (2 * prec * rec) / (prec + rec);
}
const contains = (pred: string, gold: string) => normalize(pred).includes(normalize(gold));

async function answer(question: string, chunks: { text: string }[]): Promise<string> {
  const context = chunks.map((c, i) => `[${i + 1}] ${c.text}`).join("\n\n");
  const { text, usage } = await llmGenerate({
    model: GEN_MODEL,
    maxTokens: 64,
    system:
      "Answer the question using ONLY the context passages. Reply with the shortest possible exact answer — a name, a short phrase, a number, or just 'yes'/'no'. No explanation, no full sentence.\n\nCONTEXT:\n" +
      context,
    messages: [{ role: "user", content: question }],
  });
  recordUsage({
    notebookId: null,
    model: GEN_MODEL,
    feature: "query",
    inputTokens: usage.inputTokens,
    outputTokens: usage.outputTokens,
    costUsd: usage.costUsd,
  });
  return text.trim();
}

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const n = Math.min(Number(sp.get("n") ?? 20), 50);
  const offset = Number(sp.get("offset") ?? 0);
  const hardOnly = sp.get("hard") === "1";
  // standard HotpotQA dev (distractor) sample; ?hard=1 restricts to hard level
  const res = await fetch(
    `https://datasets-server.huggingface.co/rows?dataset=hotpotqa%2Fhotpot_qa&config=distractor&split=validation&offset=${offset}&length=${n}`
  );
  const data = (await res.json()) as { rows: { row: HotpotRow }[] };
  let rows = data.rows.map((r) => r.row);
  if (hardOnly) rows = rows.filter((r) => r.level === "hard");
  rows = rows.slice(0, n);
  if (rows.length === 0) return NextResponse.json({ error: "no rows fetched" }, { status: 502 });

  const tally = {
    vectorOnly: { em: 0, f1: 0, contains: 0, bothGold: 0 },
    full: { em: 0, f1: 0, contains: 0, bothGold: 0 },
  };
  // error analysis for the full pipeline: where does each point go?
  const diagnosis = { exact: 0, verbose_right: 0, retrieval_miss: 0, reasoning_miss: 0 };
  const samples: unknown[] = [];

  for (const row of rows) {
    const nbId = newId();
    db.prepare(`INSERT INTO notebooks (id, title) VALUES (?, ?)`).run(nbId, "__bench__");
    try {
      for (let i = 0; i < row.context.title.length; i++) {
        await ingestSource({
          notebookId: nbId,
          title: row.context.title[i],
          type: "text",
          text: row.context.sentences[i].join(" "),
        });
      }
      const gold = [...new Set(row.supporting_facts.title)];

      for (const [key, retr] of [
        ["vectorOnly", retrieveLegacy],
        ["full", retrieve],
      ] as const) {
        const chunks = await retr(nbId, row.question, 6);
        const titles = new Set(chunks.map((c) => c.sourceTitle));
        const bothGold = gold.every((t) => titles.has(t)) ? 1 : 0;
        const pred = await answer(row.question, chunks);
        const isEm = em(pred, row.answer);
        const hasGold = contains(pred, row.answer);
        tally[key].em += isEm;
        tally[key].f1 += f1(pred, row.answer);
        tally[key].contains += hasGold ? 1 : 0;
        tally[key].bothGold += bothGold;
        if (key === "full") {
          // categorize where each point went (mutually exclusive)
          const cat = isEm
            ? "exact"
            : hasGold
              ? "verbose_right" // correct answer, just not exact-match (eval artifact)
              : bothGold
                ? "reasoning_miss" // had both gold paragraphs, still wrong → generation
                : "retrieval_miss"; // missing a gold paragraph → retrieval
          diagnosis[cat] += 1;
          if (samples.length < rows.length)
            samples.push({ q: row.question.slice(0, 64), gold: row.answer, pred: pred.slice(0, 80), cat });
        }
      }
    } finally {
      db.prepare(`DELETE FROM chunks WHERE notebook_id = ?`).run(nbId);
      db.prepare(`DELETE FROM sources WHERE notebook_id = ?`).run(nbId);
      db.prepare(`DELETE FROM notebooks WHERE id = ?`).run(nbId);
    }
  }

  const N = rows.length;
  const pct = (x: number) => Math.round((x / N) * 100);
  const fmt = (t: typeof tally.full) => ({
    "EM%": pct(t.em),
    "F1": Math.round((t.f1 / N) * 100) / 100,
    "answer-contains-gold%": pct(t.contains),
    "both-gold-retrieved%": pct(t.bothGold),
  });

  return NextResponse.json({
    benchmark: "HotpotQA (distractor, hard, multi-hop)",
    questions: N,
    genModel: GEN_MODEL,
    vectorOnly: fmt(tally.vectorOnly),
    fullPipeline: fmt(tally.full),
    raw: { n: N, vectorOnly: tally.vectorOnly, full: tally.full, diagnosis }, // for batch aggregation
    errorAnalysis: {
      exact: diagnosis.exact,
      verbose_right: diagnosis.verbose_right,
      retrieval_miss: diagnosis.retrieval_miss,
      reasoning_miss: diagnosis.reasoning_miss,
      note: "verbose_right = correct but EM penalised (fix eval); retrieval_miss = fix retrieval; reasoning_miss = fix model/prompt",
    },
    samples: samples.slice(0, 12),
  });
}
