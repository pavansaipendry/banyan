import { NextRequest } from "next/server";
import db, { newId } from "@/lib/db";
import { retrieve } from "@/lib/retrieval";
import { anthropic, buildGroundedSystem } from "@/lib/claude";
import { resolveModel, thinkingFor } from "@/lib/pricing";
import { recordUsage } from "@/lib/usage";

export const runtime = "nodejs";
export const maxDuration = 120;

type Params = { params: Promise<{ id: string }> };

interface MessageRow { role: string; content: string }

// Streams SSE: first a `meta` event with the retrieved citations,
// then `text` deltas, then `done`.
export async function POST(req: NextRequest, { params }: Params) {
  const { id: notebookId } = await params;
  const { message, model: reqModel } = await req.json();
  const model = resolveModel(reqModel);
  if (!message?.trim()) return new Response("message required", { status: 400 });

  const chunks = await retrieve(notebookId, message);
  const citations = chunks.map(({ n, sourceId, sourceTitle, text }) => ({
    n,
    sourceId,
    sourceTitle,
    snippet: text.slice(0, 280),
  }));

  const history = (db
    .prepare(
      `SELECT role, content FROM messages WHERE notebook_id = ?
       ORDER BY created_at DESC LIMIT 10`
    )
    .all(notebookId) as MessageRow[]).reverse();

  db.prepare(
    `INSERT INTO messages (id, notebook_id, role, content) VALUES (?, ?, 'user', ?)`
  ).run(newId(), notebookId, message);

  const encoder = new TextEncoder();
  const sse = (event: string, data: unknown) =>
    encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

  const stream = new ReadableStream({
    async start(controller) {
      controller.enqueue(sse("meta", { citations }));
      let full = "";
      try {
        if (chunks.length === 0) {
          full =
            "I don't have any sources to ground an answer in yet. Add a PDF, URL, or pasted text to this notebook first.";
          controller.enqueue(sse("text", { delta: full }));
        } else {
          const claudeStream = anthropic.messages.stream({
            model,
            max_tokens: 4096,
            ...thinkingFor(model),
            system: buildGroundedSystem(chunks),
            messages: [
              ...history.map((m) => ({
                role: m.role as "user" | "assistant",
                content: m.content,
              })),
              { role: "user" as const, content: message },
            ],
          });
          for await (const event of claudeStream) {
            if (
              event.type === "content_block_delta" &&
              event.delta.type === "text_delta"
            ) {
              full += event.delta.text;
              controller.enqueue(sse("text", { delta: event.delta.text }));
            }
          }
          const finalMsg = await claudeStream.finalMessage();
          recordUsage({
            notebookId,
            model,
            feature: "chat",
            inputTokens: finalMsg.usage.input_tokens,
            outputTokens: finalMsg.usage.output_tokens,
          });
        }
        // persist only citations actually referenced in the answer
        const used = new Set(
          [...full.matchAll(/\[(\d+)\]/g)].map((m) => parseInt(m[1], 10))
        );
        const usedCitations = citations.filter((c) => used.has(c.n));
        db.prepare(
          `INSERT INTO messages (id, notebook_id, role, content, citations)
           VALUES (?, ?, 'assistant', ?, ?)`
        ).run(newId(), notebookId, full, JSON.stringify(usedCitations));
        controller.enqueue(sse("done", { citations: usedCitations }));
      } catch (err) {
        const msg = err instanceof Error ? err.message : "stream failed";
        controller.enqueue(sse("error", { message: msg }));
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}
