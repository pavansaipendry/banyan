import Anthropic from "@anthropic-ai/sdk";
import type { RetrievedChunk } from "./retrieval";

export const anthropic = new Anthropic();
export const MODEL = process.env.ANTHROPIC_MODEL || "claude-opus-4-8";

export function buildGroundedSystem(chunks: RetrievedChunk[]): string {
  const sources = chunks
    .map((c) => {
      const where = c.notebookTitle
        ? `(from "${c.sourceTitle}" in notebook "${c.notebookTitle}")`
        : `(from "${c.sourceTitle}")`;
      return `[${c.n}] ${where}\n${c.text}`;
    })
    .join("\n\n---\n\n");
  return `You are a source-grounded research assistant. Answer ONLY from the source excerpts below. Rules:
- Every factual claim must carry an inline citation like [1] or [2][3], referring to the numbered excerpts.
- If the sources don't contain the answer, say so plainly — never invent information.
- Be clear and well-structured; use markdown. Keep answers focused.

SOURCE EXCERPTS:
${sources}`;
}
