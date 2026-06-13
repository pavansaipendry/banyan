import { NextRequest, NextResponse } from "next/server";
import { generateStudio, listStudio, deleteStudio, isStudioKind } from "@/lib/studio";
import { resolveModel } from "@/lib/pricing";

export const runtime = "nodejs";
export const maxDuration = 120;

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, { params }: Params) {
  const { id } = await params;
  return NextResponse.json({ outputs: listStudio(id) });
}

export async function POST(req: NextRequest, { params }: Params) {
  const { id } = await params;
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

export async function DELETE(req: NextRequest) {
  const { outputId } = await req.json();
  if (!outputId) return NextResponse.json({ error: "outputId required" }, { status: 400 });
  return deleteStudio(outputId)
    ? NextResponse.json({ ok: true })
    : NextResponse.json({ error: "not found" }, { status: 404 });
}
