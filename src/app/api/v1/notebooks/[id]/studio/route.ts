import { NextRequest, NextResponse } from "next/server";
import db from "@/lib/db";
import { requireApiKey } from "@/lib/apikeys";
import { generateStudio, listStudio, isStudioKind } from "@/lib/studio";
import { resolveModel } from "@/lib/pricing";

export const runtime = "nodejs";
export const maxDuration = 120;

type Params = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Params) {
  const denied = requireApiKey(req);
  if (denied) return denied;
  const { id } = await params;
  return NextResponse.json({ outputs: listStudio(id) });
}

// Generate a studio document (study_guide | faq | timeline | briefing).
export async function POST(req: NextRequest, { params }: Params) {
  const denied = requireApiKey(req);
  if (denied) return denied;
  const { id } = await params;
  const notebook = db.prepare(`SELECT id FROM notebooks WHERE id = ?`).get(id);
  if (!notebook) return NextResponse.json({ error: "notebook not found" }, { status: 404 });

  const { kind, model } = await req.json();
  if (!isStudioKind(kind)) {
    return NextResponse.json({ error: "invalid kind" }, { status: 400 });
  }
  try {
    const output = await generateStudio(id, kind, resolveModel(model));
    return NextResponse.json(output, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "generation failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
