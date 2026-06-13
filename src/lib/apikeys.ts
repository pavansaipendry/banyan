import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import db, { newId } from "./db";

export interface ApiKeyRow {
  id: string;
  name: string;
  prefix: string;
  created_at: string;
  last_used_at: string | null;
}

const hash = (key: string) => crypto.createHash("sha256").update(key).digest("hex");

// Returns the plaintext key exactly once, at creation time.
export function createApiKey(name: string): { key: string; record: ApiKeyRow } {
  const key = `bny_${crypto.randomBytes(24).toString("hex")}`;
  const id = newId();
  db.prepare(
    `INSERT INTO api_keys (id, name, prefix, key_hash) VALUES (?, ?, ?, ?)`
  ).run(id, name, key.slice(0, 12), hash(key));
  const record = db
    .prepare(`SELECT id, name, prefix, created_at, last_used_at FROM api_keys WHERE id = ?`)
    .get(id) as ApiKeyRow;
  return { key, record };
}

export function listApiKeys(): ApiKeyRow[] {
  return db
    .prepare(
      `SELECT id, name, prefix, created_at, last_used_at FROM api_keys ORDER BY created_at DESC`
    )
    .all() as ApiKeyRow[];
}

export function revokeApiKey(id: string): boolean {
  return db.prepare(`DELETE FROM api_keys WHERE id = ?`).run(id).changes > 0;
}

// Auth gate for /api/v1 routes. Returns null when authorized, otherwise a 401 response.
export function requireApiKey(req: NextRequest): NextResponse | null {
  const auth = req.headers.get("authorization") ?? "";
  const key = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!key) {
    return NextResponse.json(
      { error: "missing API key — pass `Authorization: Bearer bny_…`" },
      { status: 401 }
    );
  }
  const row = db
    .prepare(`SELECT id FROM api_keys WHERE key_hash = ?`)
    .get(hash(key)) as { id: string } | undefined;
  if (!row) return NextResponse.json({ error: "invalid API key" }, { status: 401 });
  db.prepare(`UPDATE api_keys SET last_used_at = datetime('now') WHERE id = ?`).run(row.id);
  return null;
}
