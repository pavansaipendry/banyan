import { NextResponse } from "next/server";
import db, { newId } from "@/lib/db";
import { ingestSource } from "@/lib/ingest";
import { retrieve, retrieveLegacy, retrieveNoRewrite } from "@/lib/retrieval";

export const runtime = "nodejs";
export const maxDuration = 600;

// Stress test. One big (~10k word) jumbled multi-topic document with planted
// facts (each tagged by a unique proper-noun marker that never appears in the
// filler). Questions probe real corner cases: clean, typos/misspellings,
// abbreviation<->expansion (ML <-> machine learning), and paraphrase. We check
// whether any retrieved chunk CONTAINS the marker (chunk-level, chunking-proof)
// and report Recall@1/3/5 + MRR per category, old (vector-only) vs new
// (hybrid BM25+vector -> RRF -> cross-encoder rerank).

interface Fact {
  marker: string; // unique token present only in this fact's paragraph
  para: string;
  questions: { cat: string; q: string }[];
}

const FACTS: Fact[] = [
  {
    marker: "Zephyrine",
    para: "The Zephyrine Accord was signed in the year 1923 by twelve coastal nations to regulate the trade of rare minerals and to standardise maritime tariffs across the southern sea routes.",
    questions: [
      { cat: "clean", q: "When was the Zephyrine Accord signed?" },
      { cat: "typo", q: "When was the Zephyrene Acord signd?" },
      { cat: "paraphrase", q: "Which early treaty had twelve coastal nations agree to standardise maritime tariffs?" },
    ],
  },
  {
    marker: "Halcyon",
    para: "Machine learning (ML) powers the Halcyon recommendation engine, which processes about 4.2 million user events every single day and retrains its ranking model once per week.",
    questions: [
      { cat: "clean", q: "How many user events does the Halcyon recommendation engine process each day?" },
      { cat: "abbrev", q: "What does the Halcyon recommendation engine use ML for?" },
      { cat: "expansion", q: "What machine learning runs the Halcyon engine?" },
      { cat: "typo", q: "How many evnts does the Halcion enjine proccess daily?" },
      { cat: "typo_hard", q: "how many evnts duz the Helcyon enjin proces evry day" },
    ],
  },
  {
    marker: "Brindlewood",
    para: "The Brindlewood Reactor operates at a steady core temperature of 870 degrees Celsius and supplies roughly 1,150 megawatts of power to the eastern grid during peak demand.",
    questions: [
      { cat: "clean", q: "At what core temperature does the Brindlewood Reactor operate?" },
      { cat: "typo", q: "What is the temprature of the Brindelwood Reacter core?" },
      { cat: "typo_hard", q: "wat is teh tempratur of teh Brindlwud reaktor core" },
      { cat: "paraphrase", q: "How much power does the eastern reactor supply to the grid at peak?" },
    ],
  },
  {
    marker: "Velora",
    para: "The gross domestic product (GDP) of the island nation of Velora grew by 7.3 percent in 2019, driven mainly by exports of refined cobalt and a booming tourism sector.",
    questions: [
      { cat: "clean", q: "By how much did Velora's economy grow in 2019?" },
      { cat: "abbrev", q: "What was Velora's GDP growth?" },
      { cat: "expansion", q: "What was the gross domestic product growth of Velora?" },
    ],
  },
  {
    marker: "AlphaWeave",
    para: "Researchers reported that the protein-folding system AlphaWeave, built on deep artificial intelligence, cut the average compute cost of a folding run by 38 percent compared with earlier pipelines.",
    questions: [
      { cat: "clean", q: "By how much did AlphaWeave reduce compute cost?" },
      { cat: "abbrev", q: "What AI system reduced protein folding compute cost?" },
      { cat: "expansion", q: "Which artificial intelligence system lowered the cost of folding runs?" },
      { cat: "typo", q: "How much did AlfaWeave reduse compute cost?" },
    ],
  },
  {
    marker: "Cinderfell",
    para: "The Cinderfell Bridge spans exactly 2,400 metres across the Vesper River gorge and was, at the time of its opening, the longest single-span suspension bridge on the continent.",
    questions: [
      { cat: "clean", q: "How long is the Cinderfell Bridge?" },
      { cat: "typo", q: "How long is the Cindrefell Bridg across the river?" },
      { cat: "typo_hard", q: "how long is teh Sinderfel suspention brij" },
      { cat: "paraphrase", q: "What is the length of the long suspension bridge over the Vesper gorge?" },
    ],
  },
  {
    marker: "Quillon",
    para: "Dr. Quillon first isolated the enzyme catalase-9 in the autumn of 2011, a discovery that later enabled cheaper industrial bleaching and won a national science medal.",
    questions: [
      { cat: "clean", q: "In what year did Dr. Quillon isolate catalase-9?" },
      { cat: "typo", q: "When did Dr Quilon isolate the enzime catalase nine?" },
      { cat: "paraphrase", q: "Who discovered the enzyme that enabled cheaper industrial bleaching?" },
    ],
  },
];

// ── filler: many short sentences across diverse topics (no marker tokens) ──
const POOL = [
  "Rainfall in temperate regions tends to peak during the transition between seasons.",
  "Medieval scribes often copied manuscripts by candlelight in cold stone rooms.",
  "A balanced diet usually includes a mix of proteins, carbohydrates, and fats.",
  "The harbour town grew wealthy from the spice trade over several centuries.",
  "Volcanic soil is famously fertile and supports dense agriculture in many valleys.",
  "Orchestras tune to a reference pitch before a performance begins.",
  "Long-distance runners train by alternating hard efforts with recovery days.",
  "Glassblowing requires careful control of temperature and steady breath.",
  "The river delta forms a maze of channels before reaching the open sea.",
  "Ancient astronomers tracked the motion of planets without telescopes.",
  "A good loaf of bread depends on hydration, time, and the strength of the flour.",
  "Migratory birds navigate using the stars, the sun, and magnetic fields.",
  "Old libraries smell of paper, dust, and slowly ageing leather bindings.",
  "Coral reefs host a remarkable diversity of marine life in shallow waters.",
  "Carpenters measure twice and cut once to avoid wasting good timber.",
  "The mountain pass is often closed by snow for several months each winter.",
  "Tea ceremonies emphasise patience, presentation, and quiet attention.",
  "Printing presses transformed how quickly ideas could spread across cities.",
  "A well-kept garden rotates crops to keep the soil healthy year after year.",
  "Lighthouses once guided ships home with patterns of flashing light.",
  "Beekeepers watch the seasons closely to know when to harvest honey.",
  "The desert cools quickly at night because dry air holds little heat.",
  "Cathedral builders used flying buttresses to support tall stone walls.",
  "Fishermen read the tides and the weather before setting out at dawn.",
  "Watchmakers assemble tiny gears under bright magnifying lamps.",
  "The valley fog usually burns off by mid-morning in late summer.",
  "Folk songs were passed down by memory long before they were written.",
  "Potters centre the clay on the wheel before opening up the form.",
  "Trade winds carried sailing ships reliably across the wide ocean.",
  "A city's oldest streets often follow the paths of former rivers.",
];

function buildDocument(): string {
  // deterministic shuffle so the test is reproducible
  let seed = 1337;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);

  const paras: string[] = [];
  // ~10k words of filler: each paragraph ~5 sentences (~70 words). ~145 paragraphs.
  for (let i = 0; i < 145; i++) {
    const s: string[] = [];
    for (let j = 0; j < 5; j++) s.push(POOL[Math.floor(rnd() * POOL.length)]);
    paras.push(s.join(" "));
  }
  // splice the planted facts evenly through the document
  FACTS.forEach((f, i) => paras.splice(Math.floor(((i + 1) / (FACTS.length + 1)) * paras.length), 0, f.para));
  return paras.join("\n\n");
}

function rankOfMarker(chunks: { text: string }[], marker: string): number {
  const m = marker.toLowerCase();
  for (let i = 0; i < chunks.length; i++) if (chunks[i].text.toLowerCase().includes(m)) return i + 1;
  return 0;
}

export async function GET() {
  const nbId = newId();
  db.prepare(`INSERT INTO notebooks (id, title) VALUES (?, ?)`).run(nbId, "__eval__");
  try {
    const text = buildDocument();
    const wordCount = text.split(/\s+/).length;
    const { chunkCount } = await ingestSource({ notebookId: nbId, title: "jumble", type: "text", text });

    // three arms: vector-only · hybrid+rerank · hybrid+rerank+rewrite
    const byCat: Record<string, { vec: number[]; hyb: number[]; full: number[] }> = {};
    const failures: { cat: string; q: string; engine: string }[] = [];

    for (const f of FACTS) {
      for (const { cat, q } of f.questions) {
        (byCat[cat] ??= { vec: [], hyb: [], full: [] });
        const vec = rankOfMarker(await retrieveLegacy(nbId, q, 5), f.marker);
        const hyb = rankOfMarker(await retrieveNoRewrite(nbId, q, 5), f.marker);
        const full = rankOfMarker(await retrieve(nbId, q, 5), f.marker);
        byCat[cat].vec.push(vec);
        byCat[cat].hyb.push(hyb);
        byCat[cat].full.push(full);
        if (vec === 0) failures.push({ cat, q, engine: "vectorOnly" });
        if (hyb === 0) failures.push({ cat, q, engine: "hybridRerank" });
        if (full === 0) failures.push({ cat, q, engine: "hybridRerankRewrite" });
      }
    }

    const summarize = (ranks: number[]) => {
      const n = ranks.length;
      const r = (k: number) => Math.round((ranks.filter((x) => x > 0 && x <= k).length / n) * 100);
      const mrr = ranks.reduce((s, x) => s + (x > 0 ? 1 / x : 0), 0) / n;
      return { "r@1": r(1), "r@3": r(3), "r@5": r(5), mrr: Math.round(mrr * 100) / 100 };
    };

    const cats = Object.keys(byCat);
    const all = (k: "vec" | "hyb" | "full") => cats.flatMap((c) => byCat[c][k]);

    return NextResponse.json({
      doc: { words: wordCount, chunks: chunkCount },
      overall: {
        vectorOnly: summarize(all("vec")),
        hybridRerank: summarize(all("hyb")),
        hybridRerankRewrite: summarize(all("full")),
      },
      byCategory: Object.fromEntries(
        cats.map((c) => [
          c,
          {
            vectorOnly: summarize(byCat[c].vec),
            hybridRerank: summarize(byCat[c].hyb),
            hybridRerankRewrite: summarize(byCat[c].full),
          },
        ])
      ),
      failures,
    });
  } finally {
    db.prepare(`DELETE FROM chunks WHERE notebook_id = ?`).run(nbId);
    db.prepare(`DELETE FROM sources WHERE notebook_id = ?`).run(nbId);
    db.prepare(`DELETE FROM notebooks WHERE id = ?`).run(nbId);
  }
}
