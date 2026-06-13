import { retrieve, retrieveAll, type RetrievedChunk } from "./retrieval";
import { llmGenerate } from "./llm";
import { rerank } from "./rerank";
import { recordUsage } from "./usage";
import type { ModelId } from "./pricing";

// Iterative multi-hop retrieval (self-ask style). Fixes the dominant
// HotpotQA error class: questions whose answer needs a BRIDGE fact not in the
// question ("which NY city is the director of X based in?" → find the
// director, then find their city). Adaptive: a cheap LLM inspects hop-1
// results and only triggers a second hop when a fact is still missing, so
// single-hop queries pay one tiny planner call and stop.
//
// Disable with BANYAN_MULTIHOP=off.

const PLANNER_MODEL: ModelId = "claude-haiku-4-5";

type Hop = (q: string, k: number) => Promise<RetrievedChunk[]>;

async function runMultiHop(
  hop: Hop,
  query: string,
  topK: number,
  notebookId: string | null
): Promise<RetrievedChunk[]> {
  const hop1 = await hop(query, topK);
  if (hop1.length === 0 || process.env.BANYAN_MULTIHOP === "off") return hop1;

  // planner: is a second (bridge) fact still needed?
  let followup = "";
  try {
    const ctx = hop1.map((c, i) => `[${i + 1}] ${c.text}`).join("\n\n");
    const { text, usage } = await llmGenerate({
      model: PLANNER_MODEL,
      maxTokens: 40,
      system:
        "You plan retrieval for multi-hop questions. Decide whether the CONTEXT already contains EVERY fact needed to answer the QUESTION. If it does, reply with exactly the word ENOUGH. If a second fact about a bridging entity is still missing (e.g. the question references something the context first has to identify), reply with ONLY a short keyword search query that would find that missing fact — nothing else.\n\nCONTEXT:\n" +
        ctx,
      messages: [{ role: "user", content: query }],
    });
    recordUsage({
      notebookId,
      model: PLANNER_MODEL,
      feature: "multihop",
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      costUsd: usage.costUsd,
    });
    const r = text.trim();
    if (r && !/^enough\b/i.test(r)) followup = r.split("\n")[0].slice(0, 120);
  } catch {
    return hop1;
  }
  if (!followup) return hop1;

  // second hop, then merge unique chunks
  const hop2 = await hop(followup, topK);
  const hop1Ids = new Set(hop1.map((c) => c.chunkId));
  const seen = new Set<string>();
  const merged: RetrievedChunk[] = [];
  for (const c of [...hop1, ...hop2]) {
    if (!seen.has(c.chunkId)) {
      seen.add(c.chunkId);
      merged.push(c);
    }
  }
  if (merged.length <= topK) return merged.map((c, i) => ({ ...c, n: i + 1 }));
  const byId = new Map(merged.map((c) => [c.chunkId, c]));

  // Rerank the union against the original query, but RESERVE the final slot for
  // the bridge hop's best new chunk — otherwise reranking against the original
  // query (which doesn't mention the bridge entity) drops it. This guarantees
  // the second hop adds coverage without displacing more than one hop-1 chunk.
  const reranked = await rerank(query, merged.map((c) => ({ id: c.chunkId, text: c.text })), topK);
  let ids = reranked.map((r) => r.id);
  const bridge = hop2.find((c) => !hop1Ids.has(c.chunkId));
  if (bridge && !ids.includes(bridge.chunkId)) ids = [...ids.slice(0, topK - 1), bridge.chunkId];
  return ids.map((id, i) => ({ ...byId.get(id)!, n: i + 1 }));
}

export const retrieveMultiHop = (notebookId: string, query: string, topK = 8) =>
  runMultiHop((q, k) => retrieve(notebookId, q, k), query, topK, notebookId);

export const retrieveAllMultiHop = (query: string, topK = 10) =>
  runMultiHop((q, k) => retrieveAll(q, k), query, topK, null);
