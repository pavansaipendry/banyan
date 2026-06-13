import { NextRequest, NextResponse } from "next/server";
import db from "@/lib/db";
import { requireApiKey } from "@/lib/apikeys";
import { generateAudio, listAudio, isTone, isLength } from "@/lib/audio";
import { resolveModel } from "@/lib/pricing";

export const runtime = "nodejs";
export const maxDuration = 120;

type Params = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Params) {
  const denied = requireApiKey(req);
  if (denied) return denied;
  const { id } = await params;
  return NextResponse.json({ overviews: listAudio(id) });
}

// Generate a two-host Audio Overview script (TTS is rendered client-side).
export async function POST(req: NextRequest, { params }: Params) {
  const denied = requireApiKey(req);
  if (denied) return denied;
  const { id } = await params;
  const notebook = db.prepare(`SELECT id FROM notebooks WHERE id = ?`).get(id);
  if (!notebook) return NextResponse.json({ error: "notebook not found" }, { status: 404 });

  const { tone, length, model } = await req.json();
  if (!isTone(tone) || !isLength(length)) {
    return NextResponse.json({ error: "invalid tone or length" }, { status: 400 });
  }
  try {
    const overview = await generateAudio(id, tone, length, resolveModel(model));
    return NextResponse.json(overview, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "generation failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
