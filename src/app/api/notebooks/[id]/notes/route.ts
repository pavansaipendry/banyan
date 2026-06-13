import { NextRequest, NextResponse } from "next/server";
import db, { newId } from "@/lib/db";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: Params) {
  const { id: notebookId } = await params;
  const { title, content } = await req.json();
  if (!content?.trim()) {
    return NextResponse.json({ error: "content required" }, { status: 400 });
  }
  // Dedupe: don't save the same answer to the same notebook twice.
  const existing = db
    .prepare(`SELECT id FROM notes WHERE notebook_id = ? AND content = ?`)
    .get(notebookId, content) as { id: string } | undefined;
  if (existing) {
    return NextResponse.json({ id: existing.id, duplicate: true });
  }
  const id = newId();
  db.prepare(
    `INSERT INTO notes (id, notebook_id, title, content) VALUES (?, ?, ?, ?)`
  ).run(id, notebookId, title || "Note", content);
  return NextResponse.json({ id }, { status: 201 });
}

export async function DELETE(req: NextRequest) {
  const { noteId } = await req.json();
  db.prepare(`DELETE FROM notes WHERE id = ?`).run(noteId);
  return NextResponse.json({ ok: true });
}
