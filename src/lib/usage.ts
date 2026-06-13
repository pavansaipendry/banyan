import db, { newId } from "./db";
import { costUsd, type ModelId } from "./pricing";

export type Feature = "chat" | "ask" | "query" | "studio" | "audio" | "rewrite" | "multihop";

// Record one Claude call's token usage + computed cost. We bill for model
// usage only — the tools themselves are free.
export function recordUsage(opts: {
  notebookId: string | null;
  model: ModelId;
  feature: Feature;
  inputTokens: number;
  outputTokens: number;
  costUsd?: number; // real cost from OpenRouter; otherwise computed from the table
}): void {
  const cost = opts.costUsd ?? costUsd(opts.model, opts.inputTokens, opts.outputTokens);
  db.prepare(
    `INSERT INTO usage (id, notebook_id, model, feature, input_tokens, output_tokens, cost_usd)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    newId(),
    opts.notebookId,
    opts.model,
    opts.feature,
    opts.inputTokens,
    opts.outputTokens,
    cost
  );
}

interface TotalsRow { input_tokens: number; output_tokens: number; cost_usd: number; calls: number }

export function usageSummary() {
  const totals = db
    .prepare(
      `SELECT COALESCE(SUM(input_tokens),0) input_tokens,
              COALESCE(SUM(output_tokens),0) output_tokens,
              COALESCE(SUM(cost_usd),0) cost_usd,
              COUNT(*) calls
       FROM usage`
    )
    .get() as TotalsRow;
  const byModel = db
    .prepare(
      `SELECT model, SUM(input_tokens) input_tokens, SUM(output_tokens) output_tokens,
              SUM(cost_usd) cost_usd, COUNT(*) calls
       FROM usage GROUP BY model ORDER BY cost_usd DESC`
    )
    .all();
  const byFeature = db
    .prepare(
      `SELECT feature, SUM(input_tokens) input_tokens, SUM(output_tokens) output_tokens,
              SUM(cost_usd) cost_usd, COUNT(*) calls
       FROM usage GROUP BY feature ORDER BY cost_usd DESC`
    )
    .all();
  const recent = db
    .prepare(
      `SELECT u.model, u.feature, u.input_tokens, u.output_tokens, u.cost_usd, u.created_at,
              n.title as notebook_title
       FROM usage u LEFT JOIN notebooks n ON n.id = u.notebook_id
       ORDER BY u.created_at DESC LIMIT 25`
    )
    .all();
  return { totals, byModel, byFeature, recent };
}
