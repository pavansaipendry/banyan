import { NextResponse } from "next/server";
import db, { newId } from "@/lib/db";
import { ingestSource } from "@/lib/ingest";
import { retrieve, retrieveLegacy } from "@/lib/retrieval";

export const runtime = "nodejs";
export const maxDuration = 300;

// "JEE exam" RAG eval. A corpus of JEE-style study notes (physics, chemistry,
// maths) with deliberately CONFUSABLE entries — three kinematics equations,
// lens vs mirror formula, pendulum vs spring period, similar constants — then
// exam questions whose answer lives in one specific note. We measure RETRIEVAL
// only (deterministic; the layer hybrid+rerank changes): Recall@1/3/5 + MRR,
// old (vector-only) vs new (hybrid BM25+vector → RRF → cross-encoder rerank).

const CORPUS: { title: string; text: string }[] = [
  { title: "kinematics-1", text: "First equation of motion: v = u + a t. It relates final velocity v to initial velocity u, acceleration a, and time t. Use it when displacement is not involved." },
  { title: "kinematics-2", text: "Second equation of motion: s = u t + half a t squared. It gives the displacement s in terms of initial velocity u, acceleration a and time t." },
  { title: "kinematics-3", text: "Third equation of motion: v squared = u squared + 2 a s. It relates final velocity to initial velocity, acceleration a and displacement s, with no time term." },
  { title: "newton-second", text: "Newton's second law: force equals mass times acceleration, F = m a. The acceleration of a body is directly proportional to the net force and inversely proportional to its mass." },
  { title: "gravitation-g", text: "Acceleration due to gravity on Earth's surface is approximately 9.8 metres per second squared. The universal gravitational constant G is about 6.674 times ten to the minus eleven." },
  { title: "escape-velocity", text: "The escape velocity from the Earth's surface is about 11.2 kilometres per second. It is the minimum speed needed to break free of Earth's gravity without further propulsion." },
  { title: "shm-pendulum", text: "Time period of a simple pendulum: T = 2 pi times the square root of L over g, where L is the length and g is the acceleration due to gravity. It is independent of mass." },
  { title: "shm-spring", text: "Time period of a mass-spring system: T = 2 pi times the square root of m over k, where m is the mass and k is the spring constant. It is independent of amplitude." },
  { title: "thermo-first-law", text: "First law of thermodynamics: change in internal energy equals heat supplied minus work done by the gas, delta U = Q minus W. It is a statement of conservation of energy." },
  { title: "thermo-cp-cv", text: "For an ideal gas, the difference of molar heat capacities is Cp minus Cv = R, the universal gas constant. The ratio Cp over Cv is called gamma, the adiabatic index." },
  { title: "optics-lens", text: "The thin lens formula is 1 over f = 1 over v minus 1 over u, where f is focal length, v is image distance and u is object distance, using the sign convention." },
  { title: "optics-mirror", text: "The mirror formula is 1 over f = 1 over v plus 1 over u, where f is the focal length, v the image distance and u the object distance for a spherical mirror." },
  { title: "optics-water", text: "The refractive index of water is about 1.33 and that of ordinary glass is about 1.5. Refractive index is the ratio of the speed of light in vacuum to that in the medium." },
  { title: "electro-coulomb", text: "Coulomb's law constant k is about 9 times ten to the ninth newton metre squared per coulomb squared. The force between two charges is k q1 q2 over r squared." },
  { title: "chem-avogadro", text: "Avogadro's number is 6.022 times ten to the twenty third. It is the number of particles in one mole of a substance." },
  { title: "chem-gas-constant", text: "The universal gas constant R is 8.314 joules per mole per kelvin. The ideal gas equation is P V = n R T." },
  { title: "chem-electronegativity", text: "Fluorine is the most electronegative element, with a Pauling electronegativity of about 3.98. Electronegativity generally increases across a period and decreases down a group." },
  { title: "chem-ph", text: "The pH of a solution is defined as minus the logarithm to base ten of the hydrogen ion concentration, pH = minus log of H plus. A neutral solution at 25 degrees has pH 7." },
  { title: "chem-carbon", text: "The atomic number of carbon is 6 and its most common isotope is carbon-12. Carbon forms four covalent bonds and is the basis of organic chemistry." },
  { title: "maths-quadratic", text: "The roots of a quadratic a x squared plus b x plus c = 0 are given by x = minus b plus or minus the square root of b squared minus 4 a c, all over 2 a." },
  { title: "maths-derivative-sin", text: "The derivative of sin x with respect to x is cos x. The derivative of cos x is minus sin x." },
  { title: "maths-integral-1x", text: "The integral of 1 over x with respect to x is the natural logarithm of the absolute value of x, plus a constant of integration." },
  { title: "maths-sum-n", text: "The sum of the first n natural numbers is n times n plus one, divided by 2. The sum of their squares is n times n plus one times 2 n plus one over 6." },
  { title: "maths-identity", text: "The Pythagorean trigonometric identity states that sin squared theta plus cos squared theta equals 1, for any angle theta." },
];

const QUESTIONS: { q: string; expect: string }[] = [
  { q: "Which equation of motion relates final velocity, initial velocity, acceleration and displacement with no time term?", expect: "kinematics-3" },
  { q: "What is the equation for displacement in terms of time, with half a t squared?", expect: "kinematics-2" },
  { q: "What is the time period of a mass attached to a spring?", expect: "shm-spring" },
  { q: "What is the time period of a simple pendulum of length L?", expect: "shm-pendulum" },
  { q: "What is the mirror formula for a spherical mirror?", expect: "optics-mirror" },
  { q: "What is the thin lens formula?", expect: "optics-lens" },
  { q: "What is the difference between Cp and Cv for an ideal gas?", expect: "thermo-cp-cv" },
  { q: "State the first law of thermodynamics relating internal energy, heat and work.", expect: "thermo-first-law" },
  { q: "What is the escape velocity from the Earth's surface?", expect: "escape-velocity" },
  { q: "What is the value of acceleration due to gravity on Earth?", expect: "gravitation-g" },
  { q: "Which element has the highest electronegativity?", expect: "chem-electronegativity" },
  { q: "What is the value of Avogadro's number?", expect: "chem-avogadro" },
  { q: "What is the value of the universal gas constant R in joules per mole per kelvin?", expect: "chem-gas-constant" },
  { q: "How is the pH of a solution defined?", expect: "chem-ph" },
  { q: "What is the refractive index of water?", expect: "optics-water" },
  { q: "What is the quadratic formula for the roots of a x squared plus b x plus c?", expect: "maths-quadratic" },
  { q: "What is the derivative of sin x?", expect: "maths-derivative-sin" },
  { q: "What is the integral of one over x?", expect: "maths-integral-1x" },
  { q: "What is the formula for the sum of the first n natural numbers?", expect: "maths-sum-n" },
  { q: "State the Pythagorean trigonometric identity.", expect: "maths-identity" },
  { q: "What is Coulomb's law constant k?", expect: "electro-coulomb" },
  { q: "What is the atomic number of carbon?", expect: "chem-carbon" },
];

function metrics(ranks: number[]) {
  const n = ranks.length;
  const recall = (k: number) => Math.round((ranks.filter((r) => r > 0 && r <= k).length / n) * 100);
  const mrr = ranks.reduce((s, r) => s + (r > 0 ? 1 / r : 0), 0) / n;
  return { "recall@1": recall(1), "recall@3": recall(3), "recall@5": recall(5), mrr: Math.round(mrr * 1000) / 1000 };
}

export async function GET() {
  const nbId = newId();
  db.prepare(`INSERT INTO notebooks (id, title) VALUES (?, ?)`).run(nbId, "__eval__");
  const sourceOf = new Map<string, string>();
  try {
    for (const doc of CORPUS) {
      const { sourceId } = await ingestSource({ notebookId: nbId, title: doc.title, type: "text", text: doc.text });
      sourceOf.set(doc.title, sourceId);
    }

    const legacyRanks: number[] = [];
    const hybridRanks: number[] = [];
    const per: unknown[] = [];

    for (const { q, expect } of QUESTIONS) {
      const want = sourceOf.get(expect)!;
      const lr = (await retrieveLegacy(nbId, q, 5)).map((r) => r.sourceId).indexOf(want) + 1;
      const hr = (await retrieve(nbId, q, 5)).map((r) => r.sourceId).indexOf(want) + 1;
      legacyRanks.push(lr);
      hybridRanks.push(hr);
      per.push({ q: q.slice(0, 64), expect, old_rank: lr || null, new_rank: hr || null });
    }

    return NextResponse.json({
      exam: "JEE-style study notes",
      passages: CORPUS.length,
      questions: QUESTIONS.length,
      vectorOnly: metrics(legacyRanks),
      hybridRerank: metrics(hybridRanks),
      improvements: per.filter((p) => {
        const r = p as { old_rank: number | null; new_rank: number | null };
        return (r.new_rank ?? 99) < (r.old_rank ?? 99);
      }),
      regressions: per.filter((p) => {
        const r = p as { old_rank: number | null; new_rank: number | null };
        return (r.new_rank ?? 99) > (r.old_rank ?? 99);
      }),
    });
  } finally {
    db.prepare(`DELETE FROM chunks WHERE notebook_id = ?`).run(nbId);
    db.prepare(`DELETE FROM sources WHERE notebook_id = ?`).run(nbId);
    db.prepare(`DELETE FROM notebooks WHERE id = ?`).run(nbId);
  }
}
