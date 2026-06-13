import { llmGenerate } from "./llm";
import { recordUsage } from "./usage";
import { DEFAULT_MODEL } from "./pricing";

// Query rewriting — a fast, cheap LLM pass that spell-corrects, expands
// acronyms (keeping BOTH forms), and adds a few synonyms BEFORE retrieval.
// Hardens the corner cases the stress test exposed: typos and obscure
// abbreviations (e.g. "evnts Halcion enjine" → "events Halcyon engine";
// "ML" → "ML machine learning"). Always falls back to the original query.
//
// Uses a cheap fixed model so it's near-free (~$0.0003/query). Disable with
// BANYAN_QUERY_REWRITE=off.

const REWRITE_MODEL = "claude-haiku-4-5";

const SYSTEM = `You rewrite a user's search query to maximize document-retrieval recall over a knowledge base. Given the query, output ONE line containing a cleaned, expanded version:
- fix all spelling mistakes and typos
- expand every abbreviation or acronym, keeping BOTH the acronym and its full form (e.g. "ML" -> "ML machine learning")
- add a few closely related synonyms or keywords
Output ONLY the rewritten line — no preamble, no quotes, no explanation, no markdown.`;

export async function rewriteQuery(
  query: string,
  notebookId: string | null = null
): Promise<string> {
  const q = query.trim();
  if (!q || process.env.BANYAN_QUERY_REWRITE === "off") return query;
  try {
    const { text, usage } = await llmGenerate({
      model: DEFAULT_MODEL === "claude-haiku-4-5" ? DEFAULT_MODEL : REWRITE_MODEL,
      maxTokens: 100,
      system: SYSTEM,
      messages: [{ role: "user", content: q }],
    });
    recordUsage({
      notebookId,
      model: REWRITE_MODEL,
      feature: "rewrite",
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      costUsd: usage.costUsd,
    });
    const rewritten = text.trim().split("\n")[0].trim();
    return rewritten.length >= 2 ? rewritten : query;
  } catch (err) {
    console.error("[queryrewrite] falling back to original query:", err);
    return query;
  }
}
