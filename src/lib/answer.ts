import { retrieve } from "./retrieval";
import { anthropic, MODEL, buildGroundedSystem } from "./claude";

export interface GroundedAnswer {
  answer: string;
  citations: { n: number; sourceId: string; sourceTitle: string; snippet: string }[];
}

// Non-streaming, stateless counterpart to the chat route, for the public API.
// Does not read or write chat history.
export async function answerQuestion(
  notebookId: string,
  question: string
): Promise<GroundedAnswer> {
  const chunks = await retrieve(notebookId, question);
  if (chunks.length === 0) {
    return {
      answer: "This notebook has no ready sources to ground an answer in.",
      citations: [],
    };
  }
  const citations = chunks.map(({ n, sourceId, sourceTitle, text }) => ({
    n,
    sourceId,
    sourceTitle,
    snippet: text.slice(0, 280),
  }));

  const res = await anthropic.messages.create({
    model: MODEL,
    max_tokens: 4096,
    thinking: { type: "adaptive" },
    system: buildGroundedSystem(chunks),
    messages: [{ role: "user", content: question }],
  });
  const answer = res.content
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("");

  const used = new Set([...answer.matchAll(/\[(\d+)\]/g)].map((m) => parseInt(m[1], 10)));
  return { answer, citations: citations.filter((c) => used.has(c.n)) };
}
