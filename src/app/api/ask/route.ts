import { NextRequest } from "next/server";
import { retrieveAllMultiHop } from "@/lib/multihop";
import { buildGroundedSystem } from "@/lib/claude";
import { toCitations, citedOnly } from "@/lib/answer";
import { resolveModel } from "@/lib/pricing";
import { recordUsage } from "@/lib/usage";
import { llmStream } from "@/lib/llm";

export const runtime = "nodejs";
export const maxDuration = 120;

// Cross-notebook "ask everything". Same SSE protocol as the notebook chat
// (meta → text deltas → done). Conversation lives in the client and is sent
// back as `history`; nothing is persisted to any notebook.
export async function POST(req: NextRequest) {
  const { message, history = [], model: reqModel } = await req.json();
  const model = resolveModel(reqModel);
  if (!message?.trim()) return new Response("message required", { status: 400 });

  const chunks = await retrieveAllMultiHop(message);
  const citations = toCitations(chunks);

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
            "No notebook has any ready sources yet. Add sources to a notebook first, then ask across everything.";
          controller.enqueue(sse("text", { delta: full }));
        } else {
          const ls = llmStream({
            model,
            system: buildGroundedSystem(chunks),
            messages: [
              ...(history as { role: "user" | "assistant"; content: string }[])
                .slice(-10)
                .filter((m) => m.content?.trim()),
              { role: "user" as const, content: message },
            ],
          });
          for await (const delta of ls.stream) {
            full += delta;
            controller.enqueue(sse("text", { delta }));
          }
          const u = ls.getUsage();
          recordUsage({
            notebookId: null,
            model,
            feature: "ask",
            inputTokens: u.inputTokens,
            outputTokens: u.outputTokens,
            costUsd: u.costUsd,
          });
        }
        controller.enqueue(sse("done", { citations: citedOnly(full, citations) }));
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
