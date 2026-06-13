import Link from "next/link";
import Logo from "@/components/Logo";
import snapshot from "./results.json";

export const metadata = {
  title: "Evals — Banyan",
  description:
    "How Banyan's retrieval pipeline scores on HotpotQA across generator models — true accuracy, latency, and cost. Reproducible.",
};

interface Result {
  model: string;
  label: string;
  tier: string;
  questions: number;
  emPct: number;
  f1: number;
  trueAccPct: number;
  bothGoldPct: number;
  genCostUsd: number;
  totalCostUsd: number;
  latencyMs: { min: number; max: number; avg: number };
  ttftMs?: { min: number; max: number; avg: number };
  errorAnalysis: { exact: number; verbose_right: number; retrieval_miss: number; reasoning_miss: number };
}
interface Snapshot {
  benchmark: string;
  description?: string;
  questions?: number;
  retrieval?: string;
  judge?: string;
  ranAt?: string;
  results: Result[];
}

const data = snapshot as Snapshot;
const ms = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(2)}s` : `${n}ms`);
const usd = (n: number) => (n < 1 ? `$${n.toFixed(3)}` : `$${n.toFixed(2)}`);

function StatCell({ value, unit }: { value: string; unit?: string }) {
  return (
    <span className="tabular-nums text-ink">
      {value}
      {unit ? <span className="text-faint text-xs ml-0.5">{unit}</span> : null}
    </span>
  );
}

export default function EvalsPage() {
  const results = data.results ?? [];
  const best = results.reduce<Result | null>((b, r) => (!b || r.trueAccPct > b.trueAccPct ? r : b), null);

  return (
    <main className="min-h-screen px-6 sm:px-8 py-12">
      <div className="max-w-4xl mx-auto">
        <header className="flex items-center gap-3 mb-10">
          <Link href="/app" className="flex items-center gap-2 text-muted hover:text-ink text-sm transition">
            <span className="text-accent">
              <Logo className="w-5 h-5" />
            </span>
            <span>Banyan</span>
          </Link>
          <span className="text-faint">/</span>
          <span className="text-ink text-sm">Evals</span>
        </header>

        <h1 className="text-2xl sm:text-3xl font-semibold text-ink tracking-tight">
          How good is the retrieval, really?
        </h1>
        <p className="text-muted mt-3 max-w-2xl leading-relaxed">
          Most RAG products show a demo. We show the numbers. Below is Banyan&apos;s pipeline scored on{" "}
          <span className="text-ink">{data.benchmark}</span> — the standard hard multi-hop QA set, where every
          question hides 2 relevant paragraphs among 8 decoys and you have to find and combine both. Retrieval is
          held fixed; only the generator model changes. Run it yourself with the command at the bottom.
        </p>

        {results.length === 0 ? (
          <p className="mt-10 text-faint text-sm">Results pending — the sweep hasn&apos;t been recorded yet.</p>
        ) : (
          <>
            {/* Headline */}
            {best && (
              <div className="mt-8 inline-flex items-baseline gap-3 rounded-xl border border-edge bg-surface px-5 py-4">
                <span className="text-4xl font-semibold text-ink tabular-nums">{best.trueAccPct}%</span>
                <span className="text-muted text-sm">
                  true accuracy · best model (<span className="text-ink">{best.label}</span>) · {data.questions ?? best.questions} questions
                </span>
              </div>
            )}

            {/* Main table */}
            <div className="mt-8 overflow-x-auto rounded-xl border border-edge">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-edge text-left text-faint">
                    <th className="font-medium px-4 py-3">Generator</th>
                    <th className="font-medium px-4 py-3 text-right">True acc.</th>
                    <th className="font-medium px-4 py-3 text-right">EM</th>
                    <th className="font-medium px-4 py-3 text-right">F1</th>
                    <th className="font-medium px-4 py-3 text-right">TTFT*</th>
                    <th className="font-medium px-4 py-3 text-right">Full answer</th>
                    <th className="font-medium px-4 py-3 text-right">Cost / 100Q</th>
                  </tr>
                </thead>
                <tbody>
                  {results.map((r) => (
                    <tr key={r.model} className="border-b border-edge last:border-0">
                      <td className="px-4 py-3">
                        <span className="text-ink">{r.label}</span>
                        <span className="text-faint text-xs ml-2">{r.tier}</span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <StatCell value={`${r.trueAccPct}%`} />
                      </td>
                      <td className="px-4 py-3 text-right text-muted tabular-nums">{r.emPct}%</td>
                      <td className="px-4 py-3 text-right text-muted tabular-nums">{r.f1.toFixed(2)}</td>
                      <td className="px-4 py-3 text-right">
                        {r.ttftMs ? <StatCell value={ms(r.ttftMs.avg)} /> : <span className="text-faint">—</span>}
                      </td>
                      <td className="px-4 py-3 text-right text-muted tabular-nums">{ms(r.latencyMs.avg)}</td>
                      <td className="px-4 py-3 text-right text-muted tabular-nums">{usd(r.totalCostUsd)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-faint text-xs">
              *TTFT = time to first token — what a user actually waits before words start appearing, since the product
              streams. &ldquo;Full answer&rdquo; is the whole completion (what the benchmark must wait for to score).
            </p>

            {/* Error analysis */}
            <h2 className="mt-12 text-lg font-medium text-ink">Where the errors come from</h2>
            <p className="text-muted mt-2 text-sm max-w-2xl leading-relaxed">
              Every miss is one of three things: we retrieved both gold paragraphs but the model reasoned wrong
              (<span className="text-ink">reasoning</span>), we missed a gold paragraph (
              <span className="text-ink">retrieval</span>), or the answer was right but not an exact string match (
              <span className="text-ink">verbose</span>, an eval artifact the LLM-judge already credits).
            </p>
            <div className="mt-5 grid gap-3 sm:grid-cols-3">
              {results.map((r) => (
                <div key={r.model} className="rounded-xl border border-edge bg-surface p-4">
                  <div className="text-ink text-sm font-medium">{r.label}</div>
                  <dl className="mt-3 space-y-1.5 text-xs">
                    <div className="flex justify-between">
                      <dt className="text-faint">Exact</dt>
                      <dd className="text-muted tabular-nums">{r.errorAnalysis.exact}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-faint">Verbose-right</dt>
                      <dd className="text-muted tabular-nums">{r.errorAnalysis.verbose_right}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-faint">Reasoning miss</dt>
                      <dd className="text-muted tabular-nums">{r.errorAnalysis.reasoning_miss}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-faint">Retrieval miss</dt>
                      <dd className="text-muted tabular-nums">{r.errorAnalysis.retrieval_miss}</dd>
                    </div>
                  </dl>
                </div>
              ))}
            </div>

            {/* Methodology */}
            <h2 className="mt-12 text-lg font-medium text-ink">Methodology</h2>
            <dl className="mt-4 grid gap-x-8 gap-y-3 sm:grid-cols-2 text-sm">
              {[
                ["Dataset", data.benchmark],
                ["Questions", String(data.questions ?? best?.questions ?? "")],
                ["Retrieval (fixed)", data.retrieval ?? ""],
                ["Scoring", `Official EM / F1 + ${data.judge ?? "LLM-judge"} for true accuracy`],
                ["Latency", "Generator only, streamed (TTFT + full answer), sequential runs — no contention"],
                ["Cost", "Total per 100 questions — generator + LLM-judge"],
                ["Run date", data.ranAt ?? ""],
              ].map(([k, v]) => (
                <div key={k} className="flex flex-col gap-0.5">
                  <dt className="text-faint text-xs">{k}</dt>
                  <dd className="text-muted leading-snug">{v}</dd>
                </div>
              ))}
            </dl>

            {/* Reproduce */}
            <h2 className="mt-12 text-lg font-medium text-ink">Reproduce it</h2>
            <p className="text-muted mt-2 text-sm">Every number above comes from one endpoint:</p>
            <pre className="mt-3 overflow-x-auto rounded-xl border border-edge bg-bark px-4 py-3 text-xs text-muted">
              <code>GET /api/benchmark?model=claude-sonnet-4-6&amp;arm=multiHop&amp;judge=1&amp;judgeModel=deepseek/deepseek-chat&amp;n=50&amp;offset=0</code>
            </pre>
            <p className="text-faint mt-3 text-xs">
              Questions are authored by the HotpotQA team, not us — no leakage. The full sweep is{" "}
              <code className="text-muted">node scripts/run-evals.mjs</code>.
            </p>
          </>
        )}

        <footer className="mt-16 pt-6 border-t border-edge text-faint text-xs">
          Banyan — source-grounded research, with the receipts.
        </footer>
      </div>
    </main>
  );
}
