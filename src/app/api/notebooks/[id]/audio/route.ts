import { NextRequest, NextResponse } from "next/server";
import { generateAudio, listAudio, deleteAudio, isTone, isLength } from "@/lib/audio";
import { resolveModel } from "@/lib/pricing";

export const runtime = "nodejs";
export const maxDuration = 120;

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, { params }: Params) {
  const { id } = await params;
  return NextResponse.json({ overviews: listAudio(id) });
}

export async function POST(req: NextRequest, { params }: Params) {
  const { id } = await params;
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

export async function DELETE(req: NextRequest) {
  const { overviewId } = await req.json();
  if (!overviewId) return NextResponse.json({ error: "overviewId required" }, { status: 400 });
  return deleteAudio(overviewId)
    ? NextResponse.json({ ok: true })
    : NextResponse.json({ error: "not found" }, { status: 404 });
}
