// One-time eval sweep: runs the HotpotQA benchmark for each generator model,
// merges two 50-question batches into one exact 100-question result, and writes
// a committed snapshot the /evals page renders. Sequential by design — clean
// latency numbers, no contention. Re-run: `node scripts/run-evals.mjs`.
import { writeFileSync } from "node:fs";

const BASE = process.env.BASE ?? "http://localhost:3000";
const ARM = "multiHop";
const PER_BATCH = 50;
const OFFSETS = [0, 50]; // → 100 questions total
// Neutral judge: a DIFFERENT model family from the generators (all Anthropic),
// so the grader can't self-prefer. DeepSeek V3 via OpenRouter.
const JUDGE = process.env.JUDGE ?? "deepseek/deepseek-chat";
const MODELS = [
  { id: "claude-haiku-4-5", label: "Haiku 4.5", tier: "Cheap" },
  { id: "claude-sonnet-4-6", label: "Sonnet 4.6", tier: "Balanced" },
  { id: "claude-opus-4-8", label: "Opus 4.8", tier: "Frontier" },
];

const sum = (a, b) => a + b;

async function runModel(m) {
  let n = 0,
    judgeCost = 0;
  const t = { em: 0, f1: 0, contains: 0, bothGold: 0, judge: 0, cost: 0, ms: [], ttft: [] };
  const diag = { exact: 0, verbose_right: 0, retrieval_miss: 0, reasoning_miss: 0 };
  for (const offset of OFFSETS) {
    const url = `${BASE}/api/benchmark?model=${m.id}&arm=${ARM}&judge=1&judgeModel=${encodeURIComponent(JUDGE)}&n=${PER_BATCH}&offset=${offset}`;
    console.error(`[${m.label}] offset=${offset} …`);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${m.label} offset=${offset} → HTTP ${res.status}`);
    const j = await res.json();
    const arm = j.raw.tally[ARM];
    n += j.raw.n;
    judgeCost += j.judgeCostUsd ?? 0;
    t.em += arm.em;
    t.f1 += arm.f1;
    t.contains += arm.contains;
    t.bothGold += arm.bothGold;
    t.judge += arm.judge;
    t.cost += arm.cost;
    t.ms.push(...arm.ms);
    t.ttft.push(...arm.ttft);
    for (const k of Object.keys(diag)) diag[k] += j.raw.diagnosis.multiHop[k];
    console.error(`  ✓ ${j.raw.n} Q · trueAcc so far ${Math.round((t.judge / n) * 100)}%`);
  }
  const stats = (arr) => {
    const a = arr.map(Math.round);
    return { min: Math.min(...a), max: Math.max(...a), avg: Math.round(a.reduce(sum, 0) / a.length) };
  };
  return {
    model: m.id,
    label: m.label,
    tier: m.tier,
    questions: n,
    emPct: Math.round((t.em / n) * 100),
    f1: Math.round((t.f1 / n) * 100) / 100,
    trueAccPct: Math.round((t.judge / n) * 100),
    bothGoldPct: Math.round((t.bothGold / n) * 100),
    genCostUsd: Math.round(t.cost * 1000) / 1000,
    totalCostUsd: Math.round((t.cost + judgeCost) * 1000) / 1000,
    latencyMs: stats(t.ms), // full answer
    ttftMs: stats(t.ttft.filter((x) => x > 0)), // first token — perceived (skip empty/abstained)
    errorAnalysis: diag,
  };
}

const results = [];
for (const m of MODELS) {
  results.push(await runModel(m));
}

const snapshot = {
  benchmark: "HotpotQA (distractor, validation)",
  description:
    "100 multi-hop questions, each with 2 gold + 8 distractor paragraphs. Retrieval is held fixed (hybrid + rerank + query-rewrite + multi-hop self-ask); only the generator model varies. Latency is measured two ways — time-to-first-token (what a user perceives, since the product streams) and full-answer. Cost is total (generator + judge). Scored with a NEUTRAL LLM judge (DeepSeek V3, a different model family from the Anthropic generators, so it can't self-prefer) for true semantic accuracy, alongside official EM/F1.",
  questions: 100,
  retrieval: "multi-hop (hybrid BM25+vector → RRF → cross-encoder rerank → self-ask)",
  judge: `${JUDGE} (neutral LLM-judge — different model family from the generators)`,
  ranAt: new Date().toISOString().slice(0, 10),
  results,
};

writeFileSync(new URL("../src/app/evals/results.json", import.meta.url), JSON.stringify(snapshot, null, 2) + "\n");
console.error("\n✅ wrote src/app/evals/results.json");
console.error(
  results
    .map((r) => `${r.label}: trueAcc ${r.trueAccPct}% · EM ${r.emPct}% · TTFT ${r.ttftMs.avg}ms · full ${r.latencyMs.avg}ms · $${r.totalCostUsd}`)
    .join("\n")
);
