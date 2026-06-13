import { NextRequest, NextResponse } from "next/server";
import db from "@/lib/db";
import { requireApiKey } from "@/lib/apikeys";
import { answerQuestion } from "@/lib/answer";
import { resolveModel } from "@/lib/pricing";

export const runtime = "nodejs";
export const maxDuration = 120;

type Params = { params: Promise<{ id: string }> };

// Stateless grounded Q&A: {question} → {answer, citations}.
// Does not touch the notebook's chat history.
export async function POST(req: NextRequest, { params }: Params) {
  const denied = requireApiKey(req);
  if (denied) return denied;
  const { id: notebookId } = await params;
  const notebook = db.prepare(`SELECT id FROM notebooks WHERE id = ?`).get(notebookId);
  if (!notebook) return NextResponse.json({ error: "notebook not found" }, { status: 404 });

  const { question, model } = await req.json();
  if (!question?.trim()) {
    return NextResponse.json({ error: "question required" }, { status: 400 });
  }
  try {
    const result = await answerQuestion(notebookId, question, resolveModel(model));
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "query failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
