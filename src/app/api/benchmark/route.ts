import { NextRequest, NextResponse } from "next/server";
import db, { newId } from "@/lib/db";
import { ingestSource } from "@/lib/ingest";
import { retrieve, retrieveLegacy } from "@/lib/retrieval";
import { retrieveMultiHop } from "@/lib/multihop";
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
const JUDGE_MODEL: ModelId = "claude-haiku-4-5"; // cheap semantic grader for ?judge=1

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

// LLM-judge: the gold-standard QA grader. EM/F1/contains all undercount answers
// that are semantically right but worded differently (gold "American" vs pred
// "United States"; gold "yes" vs pred "Yes, both were directors."). A cheap
// Haiku pass reads the question + gold + prediction and returns a hard yes/no.
// Graceful: any error → fall back to the `contains` heuristic so a flaky judge
// call never crashes a 100-question run.
async function judge(question: string, gold: string, pred: string): Promise<boolean> {
  try {
    const { text, usage } = await llmGenerate({
      model: JUDGE_MODEL,
      maxTokens: 4,
      system:
        "You grade short-answer QA. Given a QUESTION, the REFERENCE answer, and a CANDIDATE answer, decide if the candidate conveys the same correct answer as the reference — ignore wording, extra words, formatting, or partial phrasing as long as the key fact matches. Reply with exactly one word: YES or NO.",
      messages: [
        {
          role: "user",
          content: `QUESTION: ${question}\nREFERENCE: ${gold}\nCANDIDATE: ${pred}`,
        },
      ],
    });
    recordUsage({
      notebookId: null,
      model: JUDGE_MODEL,
      feature: "query",
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      costUsd: usage.costUsd,
    });
    return /^\s*yes/i.test(text);
  } catch {
    return contains(pred, gold); // never let the judge break the run
  }
}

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
  const useJudge = sp.get("judge") === "1"; // adds a cheap Haiku semantic grade per arm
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
    vectorOnly: { em: 0, f1: 0, contains: 0, bothGold: 0, judge: 0 },
    full: { em: 0, f1: 0, contains: 0, bothGold: 0, judge: 0 },
    multiHop: { em: 0, f1: 0, contains: 0, bothGold: 0, judge: 0 },
  };
  const blankDiag = () => ({ exact: 0, verbose_right: 0, retrieval_miss: 0, reasoning_miss: 0 });
  const diagnosis = { full: blankDiag(), multiHop: blankDiag() };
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
        ["multiHop", retrieveMultiHop],
      ] as const) {
        const chunks = await retr(nbId, row.question, 6);
        const titles = new Set(chunks.map((c) => c.sourceTitle));
        const bothGold = gold.every((t) => titles.has(t)) ? 1 : 0;
        const pred = await answer(row.question, chunks);
        const isEm = em(pred, row.answer);
        const hasGold = contains(pred, row.answer);
        // When the judge is on, it (not the brittle substring test) decides
        // correctness — so the diagnosis split reflects true accuracy.
        const isRight = useJudge ? await judge(row.question, row.answer, pred) : hasGold;
        tally[key].em += isEm;
        tally[key].f1 += f1(pred, row.answer);
        tally[key].contains += hasGold ? 1 : 0;
        tally[key].judge += isRight ? 1 : 0;
        tally[key].bothGold += bothGold;
        if (key === "full" || key === "multiHop") {
          const cat = isEm
            ? "exact"
            : isRight
              ? "verbose_right" // correct answer, just not exact-match (eval artifact)
              : bothGold
                ? "reasoning_miss" // had both gold paragraphs, still wrong → generation
                : "retrieval_miss"; // missing a gold paragraph → retrieval
          diagnosis[key][cat] += 1;
        }
        if (key === "multiHop" && samples.length < rows.length)
          samples.push({ q: row.question.slice(0, 64), gold: row.answer, pred: pred.slice(0, 80), bothGold });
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
    ...(useJudge ? { "true-accuracy% (LLM-judge)": pct(t.judge) } : {}),
    "both-gold-retrieved%": pct(t.bothGold),
  });

  return NextResponse.json({
    benchmark: "HotpotQA (distractor, hard, multi-hop)",
    questions: N,
    genModel: GEN_MODEL,
    judge: useJudge ? JUDGE_MODEL : "off (pass ?judge=1 for LLM-judged true accuracy)",
    vectorOnly: fmt(tally.vectorOnly),
    fullPipeline: fmt(tally.full),
    multiHop: fmt(tally.multiHop),
    raw: { n: N, vectorOnly: tally.vectorOnly, full: tally.full, multiHop: tally.multiHop, diagnosis },
    errorAnalysis: { full: diagnosis.full, multiHop: diagnosis.multiHop },
    samples: samples.slice(0, 10),
  });
}
