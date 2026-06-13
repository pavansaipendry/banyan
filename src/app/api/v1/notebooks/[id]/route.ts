import { NextRequest, NextResponse } from "next/server";
import db from "@/lib/db";
import { requireApiKey } from "@/lib/apikeys";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Params) {
  const denied = requireApiKey(req);
  if (denied) return denied;
  const { id } = await params;
  const notebook = db.prepare(`SELECT * FROM notebooks WHERE id = ?`).get(id);
  if (!notebook) return NextResponse.json({ error: "not found" }, { status: 404 });
  const sources = db
    .prepare(
      `SELECT id, title, type, origin, status, char_count, created_at
       FROM sources WHERE notebook_id = ? ORDER BY created_at ASC`
    )
    .all(id);
  return NextResponse.json({ notebook, sources });
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const denied = requireApiKey(req);
  if (denied) return denied;
  const { id } = await params;
  const res = db.prepare(`DELETE FROM notebooks WHERE id = ?`).run(id);
  if (res.changes === 0) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
