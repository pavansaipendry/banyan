import { NextRequest, NextResponse } from "next/server";
import db from "@/lib/db";
import { requireApiKey } from "@/lib/apikeys";
import { ingestSource } from "@/lib/ingest";
import { extractUrl } from "@/lib/extract";

export const runtime = "nodejs";
export const maxDuration = 120;

type Params = { params: Promise<{ id: string }> };

// Accepts JSON: {url, title?} or {text, title?}. (File upload: use the web UI.)
export async function POST(req: NextRequest, { params }: Params) {
  const denied = requireApiKey(req);
  if (denied) return denied;
  const { id: notebookId } = await params;
  const notebook = db.prepare(`SELECT id FROM notebooks WHERE id = ?`).get(notebookId);
  if (!notebook) return NextResponse.json({ error: "notebook not found" }, { status: 404 });

  try {
    const body = await req.json();
    if (body.url) {
      const { text, title } = await extractUrl(body.url);
      const result = await ingestSource({
        notebookId,
        title: body.title || title,
        type: "url",
        origin: body.url,
        text,
      });
      return NextResponse.json(result, { status: 201 });
    }
    if (body.text) {
      const result = await ingestSource({
        notebookId,
        title: body.title || "Pasted text",
        type: "text",
        text: body.text,
      });
      return NextResponse.json(result, { status: 201 });
    }
    return NextResponse.json({ error: "provide url or text" }, { status: 400 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "ingestion failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
