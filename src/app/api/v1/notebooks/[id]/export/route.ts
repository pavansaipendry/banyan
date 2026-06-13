import { NextRequest, NextResponse } from "next/server";
import { requireApiKey } from "@/lib/apikeys";
import { exportNotebook, exportMarkdown } from "@/lib/export";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Params) {
  const denied = requireApiKey(req);
  if (denied) return denied;
  const { id } = await params;
  const data = exportNotebook(id);
  if (!data) return NextResponse.json({ error: "not found" }, { status: 404 });

  if (req.nextUrl.searchParams.get("format") === "markdown") {
    return new Response(exportMarkdown(data), {
      headers: { "Content-Type": "text/markdown; charset=utf-8" },
    });
  }
  return NextResponse.json(data);
}
