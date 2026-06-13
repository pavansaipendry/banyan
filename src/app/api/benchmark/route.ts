import { NextRequest, NextResponse } from "next/server";
import db, { newId } from "@/lib/db";
import { ingestSource } from "@/lib/ingest";
import { retrieve, retrieveLegacy } from "@/lib/retrieval";
import { retrieveMultiHop } from "@/lib/multihop";
import { llmGenerate, llmStream } from "@/lib/llm";
import { recordUsage } from "@/lib/usage";
import { costUsd, isModel, MODELS, type ModelId } from "@/lib/pricing";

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
async function judge(
  judgeModel: ModelId,
  question: string,
  gold: string,
  pred: string
): Promise<{ ok: boolean; cost: number }> {
  try {
    const { text, usage } = await llmGenerate({
      model: judgeModel,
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
      model: judgeModel,
      feature: "query",
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      costUsd: usage.costUsd,
    });
    const cost = usage.costUsd ?? costUsd(judgeModel, usage.inputTokens, usage.outputTokens);
    return { ok: /^\s*yes/i.test(text), cost };
  } catch {
    return { ok: contains(pred, gold), cost: 0 }; // never let the judge break the run
  }
}

// Returns the prediction plus two latencies, streamed so we capture both:
//   ttft — time to FIRST token (what a user perceives, since the product streams)
//   ms   — time to the FULL answer (what a benchmark must wait for to score)
// plus cost. Local embedding/rerank happen outside this window.
async function answer(
  model: ModelId,
  question: string,
  chunks: { text: string }[]
): Promise<{ text: string; ms: number; ttft: number; cost: number }> {
  const context = chunks.map((c, i) => `[${i + 1}] ${c.text}`).join("\n\n");
  const t0 = performance.now();
  const { stream, getUsage } = llmStream({
    model,
    maxTokens: 64,
    system:
      "Answer the question using ONLY the context passages. Reply with the shortest possible exact answer — a name, a short phrase, a number, or just 'yes'/'no'. No explanation, no full sentence.\n\nCONTEXT:\n" +
      context,
    messages: [{ role: "user", content: question }],
  });
  let text = "";
  let ttft = 0;
  for await (const delta of stream) {
    if (!ttft) ttft = performance.now() - t0; // first token
    text += delta;
  }
  const ms = performance.now() - t0;
  const usage = getUsage();
  recordUsage({
    notebookId: null,
    model,
    feature: "query",
    inputTokens: usage.inputTokens,
    outputTokens: usage.outputTokens,
    costUsd: usage.costUsd,
  });
  const cost = usage.costUsd ?? costUsd(model, usage.inputTokens, usage.outputTokens);
  return { text: text.trim(), ms, ttft: Math.round(ttft), cost };
}

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const n = Math.min(Number(sp.get("n") ?? 20), 50);
  const offset = Number(sp.get("offset") ?? 0);
  const hardOnly = sp.get("hard") === "1";
  const useJudge = sp.get("judge") === "1"; // adds a semantic grade per arm
  // ?judgeModel= picks the grader (default Haiku). Use a different model FAMILY
  // (e.g. deepseek/deepseek-chat) to remove LLM-judge self-preference bias.
  const judgeModel: ModelId = isModel(sp.get("judgeModel")) ? (sp.get("judgeModel") as ModelId) : JUDGE_MODEL;
  // ?model= sets the generator (default Haiku, held fixed to isolate retrieval);
  // ?arm= restricts which retrieval arm(s) run so a multi-model sweep doesn't
  // pay 3× for arms it won't report. Default "all" keeps prior behavior.
  const genModel: ModelId = isModel(sp.get("model")) ? (sp.get("model") as ModelId) : GEN_MODEL;
  const armParam = (sp.get("arm") ?? "all").toLowerCase();
  // standard HotpotQA dev (distractor) sample; ?hard=1 restricts to hard level
  const res = await fetch(
    `https://datasets-server.huggingface.co/rows?dataset=hotpotqa%2Fhotpot_qa&config=distractor&split=validation&offset=${offset}&length=${n}`
  );
  const data = (await res.json()) as { rows: { row: HotpotRow }[] };
  let rows = data.rows.map((r) => r.row);
  if (hardOnly) rows = rows.filter((r) => r.level === "hard");
  rows = rows.slice(0, n);
  if (rows.length === 0) return NextResponse.json({ error: "no rows fetched" }, { status: 502 });

  const blankTally = () => ({ em: 0, f1: 0, contains: 0, bothGold: 0, judge: 0, cost: 0, ms: [] as number[], ttft: [] as number[] });
  const tally = { vectorOnly: blankTally(), full: blankTally(), multiHop: blankTally() };
  const blankDiag = () => ({ exact: 0, verbose_right: 0, retrieval_miss: 0, reasoning_miss: 0 });
  const diagnosis = { full: blankDiag(), multiHop: blankDiag() };
  const samples: unknown[] = [];
  let judgeCost = 0;

  // Which retrieval arms to run (arm=multiHop|full|vectorOnly|all).
  const allArms = [
    ["vectorOnly", retrieveLegacy],
    ["full", retrieve],
    ["multiHop", retrieveMultiHop],
  ] as const;
  const arms = armParam === "all" ? allArms : allArms.filter(([k]) => k.toLowerCase() === armParam);
  if (arms.length === 0) return NextResponse.json({ error: `unknown arm '${armParam}'` }, { status: 400 });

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

      for (const [key, retr] of arms) {
        const chunks = await retr(nbId, row.question, 6);
        const titles = new Set(chunks.map((c) => c.sourceTitle));
        const bothGold = gold.every((t) => titles.has(t)) ? 1 : 0;
        const { text: pred, ms, ttft, cost } = await answer(genModel, row.question, chunks);
        const isEm = em(pred, row.answer);
        const hasGold = contains(pred, row.answer);
        // When the judge is on, it (not the brittle substring test) decides
        // correctness — so the diagnosis split reflects true accuracy.
        let isRight = hasGold;
        if (useJudge) {
          if (!pred) {
            isRight = false; // an empty / abstained answer is never correct — don't ask the judge
          } else {
            const v = await judge(judgeModel, row.question, row.answer, pred);
            isRight = v.ok;
            judgeCost += v.cost;
          }
        }
        tally[key].em += isEm;
        tally[key].f1 += f1(pred, row.answer);
        tally[key].contains += hasGold ? 1 : 0;
        tally[key].judge += isRight ? 1 : 0;
        tally[key].bothGold += bothGold;
        tally[key].cost += cost;
        tally[key].ms.push(ms);
        tally[key].ttft.push(ttft);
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
  const r2 = (x: number) => Math.round(x * 100) / 100;
  const latency = (ms: number[]) => {
    if (!ms.length) return { count: 0, minMs: 0, maxMs: 0, avgMs: 0 };
    return {
      count: ms.length,
      minMs: Math.round(Math.min(...ms)),
      maxMs: Math.round(Math.max(...ms)),
      avgMs: Math.round(ms.reduce((a, b) => a + b, 0) / ms.length),
    };
  };
  const fmt = (t: typeof tally.full) => ({
    "EM%": pct(t.em),
    "F1": r2(t.f1 / N),
    "answer-contains-gold%": pct(t.contains),
    ...(useJudge ? { "true-accuracy% (LLM-judge)": pct(t.judge) } : {}),
    "both-gold-retrieved%": pct(t.bothGold),
    genCostUsd: r2(t.cost * 1000) / 1000, // 3dp dollars
    genLatency: latency(t.ms), // full answer
    ttft: latency(t.ttft.filter((x) => x > 0)), // first token — perceived (skip empty/abstained)
  });

  return NextResponse.json({
    benchmark: "HotpotQA (distractor, multi-hop)",
    questions: N,
    offset,
    genModel,
    genModelLabel: MODELS[genModel].label,
    arm: armParam,
    judge: useJudge ? judgeModel : "off (pass ?judge=1 for LLM-judged true accuracy)",
    judgeCostUsd: r2(judgeCost * 1000) / 1000,
    ...(arms.some(([k]) => k === "vectorOnly") ? { vectorOnly: fmt(tally.vectorOnly) } : {}),
    ...(arms.some(([k]) => k === "full") ? { fullPipeline: fmt(tally.full) } : {}),
    ...(arms.some(([k]) => k === "multiHop") ? { multiHop: fmt(tally.multiHop) } : {}),
    // raw per-arm sums (incl. the full latency array) so two offset batches can
    // be merged into one exact 100-question result downstream.
    raw: {
      n: N,
      diagnosis,
      tally: Object.fromEntries(arms.map(([k]) => [k, tally[k]])),
    },
    samples: samples.slice(0, 10),
  });
}
