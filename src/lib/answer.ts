import { retrieve, retrieveAll, type RetrievedChunk } from "./retrieval";
import { anthropic, buildGroundedSystem } from "./claude";
import { DEFAULT_MODEL, thinkingFor, type ModelId } from "./pricing";
import { recordUsage } from "./usage";

export interface AnswerCitation {
  n: number;
  sourceId: string;
  sourceTitle: string;
  notebookId?: string;
  notebookTitle?: string;
  snippet: string;
}

export interface GroundedAnswer {
  answer: string;
  citations: AnswerCitation[];
}

export function toCitations(chunks: RetrievedChunk[]): AnswerCitation[] {
  return chunks.map(({ n, sourceId, sourceTitle, notebookId, notebookTitle, text }) => ({
    n,
    sourceId,
    sourceTitle,
    ...(notebookId ? { notebookId, notebookTitle } : {}),
    snippet: text.slice(0, 280),
  }));
}

export function citedOnly(answer: string, citations: AnswerCitation[]): AnswerCitation[] {
  const used = new Set([...answer.matchAll(/\[(\d+)\]/g)].map((m) => parseInt(m[1], 10)));
  return citations.filter((c) => used.has(c.n));
}

// Non-streaming, stateless grounded Q&A for the public API.
// notebookId = null asks across every notebook.
export async function answerQuestion(
  notebookId: string | null,
  question: string,
  model: ModelId = DEFAULT_MODEL
): Promise<GroundedAnswer> {
  const chunks = notebookId
    ? await retrieve(notebookId, question)
    : await retrieveAll(question);
  if (chunks.length === 0) {
    return {
      answer: notebookId
        ? "This notebook has no ready sources to ground an answer in."
        : "No notebook has any ready sources to ground an answer in yet.",
      citations: [],
    };
  }
  const citations = toCitations(chunks);

  const res = await anthropic.messages.create({
    model,
    max_tokens: 4096,
    ...thinkingFor(model),
    system: buildGroundedSystem(chunks),
    messages: [{ role: "user", content: question }],
  });
  const answer = res.content
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("");

  recordUsage({
    notebookId,
    model,
    feature: notebookId ? "query" : "ask",
    inputTokens: res.usage.input_tokens,
    outputTokens: res.usage.output_tokens,
  });

  return { answer, citations: citedOnly(answer, citations) };
}
