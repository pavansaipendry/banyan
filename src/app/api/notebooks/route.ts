import { NextRequest, NextResponse } from "next/server";
import db, { newId } from "@/lib/db";

export const runtime = "nodejs";

export async function GET() {
  const notebooks = db
    .prepare(
      `SELECT n.*,
        (SELECT COUNT(*) FROM sources s WHERE s.notebook_id = n.id) as source_count
       FROM notebooks n ORDER BY n.created_at DESC`
    )
    .all();
  return NextResponse.json(notebooks);
}

export async function POST(req: NextRequest) {
  const { title, emoji } = await req.json();
  if (!title?.trim()) {
    return NextResponse.json({ error: "title required" }, { status: 400 });
  }
  const id = newId();
  db.prepare(`INSERT INTO notebooks (id, title, emoji) VALUES (?, ?, ?)`).run(
    id,
    title.trim(),
    emoji || "📓"
  );
  return NextResponse.json({ id, title: title.trim() }, { status: 201 });
}
