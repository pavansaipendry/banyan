import { NextRequest, NextResponse } from "next/server";
import { requireApiKey } from "@/lib/apikeys";
import { answerQuestion } from "@/lib/answer";
import { resolveModel } from "@/lib/pricing";

export const runtime = "nodejs";
export const maxDuration = 120;

// Global grounded Q&A across every notebook: {question} → {answer, citations}.
// Citations carry notebookId/notebookTitle provenance.
export async function POST(req: NextRequest) {
  const denied = requireApiKey(req);
  if (denied) return denied;
  const { question, model } = await req.json();
  if (!question?.trim()) {
    return NextResponse.json({ error: "question required" }, { status: 400 });
  }
  try {
    const result = await answerQuestion(null, question, resolveModel(model));
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "query failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
