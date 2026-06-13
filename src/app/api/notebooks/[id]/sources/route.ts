import { NextRequest, NextResponse } from "next/server";
import { ingestSource } from "@/lib/ingest";
import { extractPdf, extractUrl } from "@/lib/extract";

export const runtime = "nodejs";
export const maxDuration = 120;

type Params = { params: Promise<{ id: string }> };

// Accepts multipart (file upload) or JSON ({url} | {text, title})
export async function POST(req: NextRequest, { params }: Params) {
  const { id: notebookId } = await params;
  try {
    const contentType = req.headers.get("content-type") ?? "";

    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      const file = form.get("file") as File | null;
      if (!file) return NextResponse.json({ error: "file required" }, { status: 400 });
      const buf = Buffer.from(await file.arrayBuffer());
      let text: string;
      if (file.name.toLowerCase().endsWith(".pdf") || file.type === "application/pdf") {
        ({ text } = await extractPdf(buf));
      } else {
        text = buf.toString("utf-8");
      }
      const result = await ingestSource({
        notebookId,
        title: file.name,
        type: file.type === "application/pdf" ? "pdf" : "text",
        origin: file.name,
        text,
      });
      return NextResponse.json(result, { status: 201 });
    }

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
    return NextResponse.json({ error: "provide file, url, or text" }, { status: 400 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "ingestion failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
