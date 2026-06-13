import crypto from "crypto";
import { cookies } from "next/headers";
import db, { newId } from "@/lib/db";

// ── Banyan auth (Phase 1a) ──────────────────────────────────────────────────
// Real accounts with cookie sessions, self-contained on the current SQLite
// stack. Designed to be portable: when we migrate to Postgres/Supabase for
// realtime collaboration, only the storage calls below change — callers use
// getCurrentUser()/createSession() and don't care where rows live.
//
// The auth tables are created HERE (idempotently) rather than in db.ts so this
// stays additive and doesn't touch the core schema another session may edit.

export const SESSION_COOKIE = "banyan_session";
const SESSION_TTL_DAYS = 30;
export const SESSION_MAX_AGE = SESSION_TTL_DAYS * 24 * 60 * 60; // seconds

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,      -- scrypt: <saltHex>:<hashHex>
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,  -- sha256 of the token; the raw token lives only in the cookie
  created_at TEXT DEFAULT (datetime('now')),
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token_hash);
`);

export interface User {
  id: string;
  email: string;
  name: string;
  created_at: string;
}

export class AuthError extends Error {}

const sha256 = (s: string) => crypto.createHash("sha256").update(s).digest("hex");

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const derived = crypto.scryptSync(password, salt, 64);
  return `${salt.toString("hex")}:${derived.toString("hex")}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const [saltHex, hashHex] = stored.split(":");
  if (!saltHex || !hashHex) return false;
  const derived = crypto.scryptSync(password, Buffer.from(saltHex, "hex"), 64);
  const expected = Buffer.from(hashHex, "hex");
  return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
}

export function createUser(name: string, email: string, password: string): User {
  const e = email.trim().toLowerCase();
  if (!e || !e.includes("@")) throw new AuthError("a valid email is required");
  if (!password || password.length < 8) {
    throw new AuthError("password must be at least 8 characters");
  }
  const exists = db.prepare(`SELECT 1 FROM users WHERE email = ?`).get(e);
  if (exists) throw new AuthError("an account with this email already exists");
  const id = newId();
  db.prepare(
    `INSERT INTO users (id, email, name, password_hash) VALUES (?, ?, ?, ?)`
  ).run(id, e, name.trim() || e.split("@")[0], hashPassword(password));
  return db
    .prepare(`SELECT id, email, name, created_at FROM users WHERE id = ?`)
    .get(id) as User;
}

export function authenticate(email: string, password: string): User {
  const e = email.trim().toLowerCase();
  const row = db.prepare(`SELECT * FROM users WHERE email = ?`).get(e) as
    | (User & { password_hash: string })
    | undefined;
  if (!row || !verifyPassword(password, row.password_hash)) {
    throw new AuthError("invalid email or password");
  }
  return { id: row.id, email: row.email, name: row.name, created_at: row.created_at };
}

// Creates a session and returns the RAW token to put in the cookie.
export function createSession(userId: string): string {
  const token = crypto.randomBytes(32).toString("hex");
  const expires = new Date(Date.now() + SESSION_TTL_DAYS * 86_400_000).toISOString();
  db.prepare(
    `INSERT INTO sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)`
  ).run(newId(), userId, sha256(token), expires);
  return token;
}

export function destroySession(token: string): void {
  db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).run(sha256(token));
}

export function userForToken(token: string | undefined | null): User | null {
  if (!token) return null;
  const row = db
    .prepare(
      `SELECT u.id, u.email, u.name, u.created_at
         FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ? AND s.expires_at > datetime('now')`
    )
    .get(sha256(token)) as User | undefined;
  return row ?? null;
}

// Server-side helper for route handlers and server components.
export async function getCurrentUser(): Promise<User | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return userForToken(token);
}
