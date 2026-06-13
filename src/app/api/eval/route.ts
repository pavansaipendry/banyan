import { NextResponse } from "next/server";
import db, { newId } from "@/lib/db";
import { ingestSource } from "@/lib/ingest";
import { retrieve, retrieveLegacy } from "@/lib/retrieval";

export const runtime = "nodejs";
export const maxDuration = 300;

// Self-contained retrieval eval: seed a known corpus with distractors, ask
// questions with a known correct source, and compare the OLD pipeline
// (vector-only) vs the NEW one (hybrid BM25+vector → RRF → cross-encoder
// rerank). Proves the upgrade on real embeddings, then cleans up after itself.

// Hard case: near-identical templated records. Dense embeddings blur these
// together (high mutual similarity), so the exact name/number is where
// keyword (BM25) + reranking earn their keep.
// Exact alphanumeric codes inside near-identical descriptions — the case
// dense embeddings are documented to miss (rare tokens) and BM25 nails.
const CODES = [
  "NX-4417", "NX-7731", "NX-2289", "NX-9905", "NX-1043",
  "NX-6612", "NX-3370", "NX-8854", "NX-5026", "NX-7198",
];
const LEAD = [6, 11, 4, 14, 8, 5, 12, 9, 7, 10];

const CORPUS = CODES.map((code, i) => ({
  title: code,
  text: `Industrial stainless-steel valve assembly, part number ${code}. Rated for high-pressure service. Manufacturing lead time is ${LEAD[i]} weeks with a minimum order quantity of 50 units. Ships from the regional warehouse.`,
}));

const QUESTIONS = CODES.map((code, i) => ({
  q: `What is the lead time in weeks for part ${code}? (${LEAD[i]})`.replace(/ \(\d+\)$/, ""),
  expect: code,
}));

export async function GET() {
  const nbId = newId();
  db.prepare(`INSERT INTO notebooks (id, title) VALUES (?, ?)`).run(nbId, "__eval__");
  const titleToSource = new Map<string, string>();
  try {
    for (const doc of CORPUS) {
      const { sourceId } = await ingestSource({
        notebookId: nbId,
        title: doc.title,
        type: "text",
        text: doc.text,
      });
      titleToSource.set(doc.title, sourceId);
    }

    const hitAt = (ids: string[], expectId: string, k: number) =>
      ids.slice(0, k).includes(expectId) ? 1 : 0;

    const acc = {
      legacy: { r1: 0, r3: 0 },
      hybrid: { r1: 0, r3: 0 },
    };
    const rows: unknown[] = [];

    for (const { q, expect } of QUESTIONS) {
      const expectId = titleToSource.get(expect)!;
      const legacy = (await retrieveLegacy(nbId, q, 5)).map((r) => r.sourceId);
      const hybrid = (await retrieve(nbId, q, 5)).map((r) => r.sourceId);
      acc.legacy.r1 += hitAt(legacy, expectId, 1);
      acc.legacy.r3 += hitAt(legacy, expectId, 3);
      acc.hybrid.r1 += hitAt(hybrid, expectId, 1);
      acc.hybrid.r3 += hitAt(hybrid, expectId, 3);
      rows.push({
        q,
        expect,
        legacy_rank: legacy.indexOf(expectId) + 1 || null,
        hybrid_rank: hybrid.indexOf(expectId) + 1 || null,
      });
    }

    const n = QUESTIONS.length;
    const pct = (x: number) => Math.round((x / n) * 100);
    return NextResponse.json({
      questions: n,
      vectorOnly: { "recall@1": pct(acc.legacy.r1), "recall@3": pct(acc.legacy.r3) },
      hybridRerank: { "recall@1": pct(acc.hybrid.r1), "recall@3": pct(acc.hybrid.r3) },
      perQuestion: rows,
    });
  } finally {
    db.prepare(`DELETE FROM chunks WHERE notebook_id = ?`).run(nbId);
    db.prepare(`DELETE FROM sources WHERE notebook_id = ?`).run(nbId);
    db.prepare(`DELETE FROM notebooks WHERE id = ?`).run(nbId);
  }
}
