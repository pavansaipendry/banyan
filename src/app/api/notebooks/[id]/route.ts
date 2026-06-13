import { NextRequest, NextResponse } from "next/server";
import db from "@/lib/db";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, { params }: Params) {
  const { id } = await params;
  const notebook = db.prepare(`SELECT * FROM notebooks WHERE id = ?`).get(id);
  if (!notebook) return NextResponse.json({ error: "not found" }, { status: 404 });
  const sources = db
    .prepare(`SELECT id, title, type, origin, status, char_count, created_at
              FROM sources WHERE notebook_id = ? ORDER BY created_at DESC`)
    .all(id);
  const messages = db
    .prepare(`SELECT * FROM messages WHERE notebook_id = ? ORDER BY created_at ASC`)
    .all(id);
  const notes = db
    .prepare(`SELECT * FROM notes WHERE notebook_id = ? ORDER BY created_at DESC`)
    .all(id);
  const studio = db
    .prepare(
      `SELECT id, kind, title, content, created_at FROM studio_outputs
       WHERE notebook_id = ? ORDER BY created_at DESC`
    )
    .all(id);
  const audio = db
    .prepare(
      `SELECT id, title, tone, length, script, created_at FROM audio_overviews
       WHERE notebook_id = ? ORDER BY created_at DESC`
    )
    .all(id) as { script: string }[];
  const audioParsed = audio.map((a) => ({ ...a, turns: JSON.parse(a.script) }));
  return NextResponse.json({ notebook, sources, messages, notes, studio, audio: audioParsed });
}

export async function PATCH(req: NextRequest, { params }: Params) {
  const { id } = await params;
  const { title } = await req.json();
  db.prepare(`UPDATE notebooks SET title = ? WHERE id = ?`).run(title, id);
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  const { id } = await params;
  db.prepare(`DELETE FROM notebooks WHERE id = ?`).run(id);
  return NextResponse.json({ ok: true });
}
