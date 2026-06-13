"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import Lenis from "lenis";
import Logo from "@/components/Logo";
import {
  IconSearch, IconLink, IconSparkle, IconHeadphones, IconKey, IconClock,
  IconLayers, IconChart, IconDownload,
} from "@/components/Icons";
import evals from "./evals/results.json";

// Headline accuracy per model, pulled live from the committed eval snapshot so
// the landing page can never drift from /evals.
const BENCH = (evals.results ?? []).map((r) => ({
  label: r.label,
  acc: r.trueAccPct,
  ttft: r.ttftMs?.avg,
}));

const FEATURES = [
  { Icon: IconLink, title: "Grounded, always cited", body: "Every answer is built only from your sources, with inline citations back to the exact passage. The model refuses to invent — if it isn't in your documents, it says so." },
  { Icon: IconLayers, title: "Use any model", body: "Claude, GPT, Gemini, Llama, DeepSeek, Grok — switch per question. Reach for a frontier model on the hard ones, a cheap one on the rest. Switching never re-indexes a thing." },
  { Icon: IconChart, title: "Engineered retrieval", body: "Hybrid vector + keyword search, reranked, with query rewriting and multi-hop self-ask. Not a toy RAG — and we publish the benchmarks to prove it." },
  { Icon: IconSearch, title: "Discover sources from the web", body: "NotebookLM can only read what you upload. Banyan searches the web, previews results, and ingests any of them with one click — provenance kept. No source cap, ever." },
  { Icon: Logo, title: "Ask across everything", body: "Query every notebook at once. Citations carry which notebook and source each fact came from, and link straight back." },
  { Icon: IconSparkle, title: "Studio outputs", body: "Turn a notebook into a study guide, FAQ, timeline, or briefing — synthesized across all your sources, grounded and cited." },
  { Icon: IconHeadphones, title: "Customizable Audio Overviews", body: "A two-host podcast of your sources, with selectable voices, tone, and length — the customization NotebookLM won't give you." },
  { Icon: IconDownload, title: "Export with citations intact", body: "One click to Markdown or JSON — chat, studio outputs, and audio transcripts included, citations preserved. Your research stays yours." },
  { Icon: IconKey, title: "A real REST API", body: "Create notebooks, ingest sources, query, and export — all from a documented API with key auth. No scraping required." },
];

const PRICING = [
  { name: "Haiku 4.5", tier: "Cheap", price: "$1 / $5", note: "per M tokens in / out" },
  { name: "Sonnet 4.6", tier: "Balanced", price: "$3 / $15", note: "per M tokens in / out" },
  { name: "Opus 4.8", tier: "Frontier", price: "$5 / $25", note: "per M tokens in / out" },
];

export default function Landing() {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const lenis = new Lenis({ lerp: 0.09 });
    let raf = 0;
    const loop = (t: number) => {
      lenis.raf(t);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    const els = rootRef.current?.querySelectorAll(".reveal") ?? [];
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) e.target.classList.add("in");
      },
      { threshold: 0.18 }
    );
    els.forEach((el) => io.observe(el));

    return () => {
      lenis.destroy();
      cancelAnimationFrame(raf);
      io.disconnect();
    };
  }, []);

  return (
    <div ref={rootRef} className="relative overflow-clip">
      {/* faint logo backdrop */}
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 grid place-items-center opacity-[0.025]"
      >
        <Logo className="w-[80vmin] h-[80vmin] text-accent" />
      </div>

      {/* nav */}
      <nav className="relative z-10 max-w-6xl mx-auto px-8 py-6 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <span className="grid place-items-center w-9 h-9 rounded-xl bg-surface border border-edge text-accent">
            <Logo className="w-5 h-5" />
          </span>
          <span className="font-semibold tracking-tight text-ink text-lg">Banyan</span>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/evals" className="text-sm text-muted hover:text-ink px-3 py-2 transition">
            Evals
          </Link>
          <Link href="/login" className="text-sm text-muted hover:text-ink px-3 py-2 transition">
            Sign in
          </Link>
          <Link
            href="/app"
            className="text-sm font-medium bg-accent text-canvas rounded-lg px-4 py-2 hover:bg-accent-bright transition"
          >
            Open app →
          </Link>
        </div>
      </nav>

      {/* hero */}
      <section className="relative z-10 max-w-5xl mx-auto px-8 pt-24 pb-28 text-center">
        <div className="reveal">
          <span className="inline-flex items-center gap-2 text-xs text-muted border border-edge rounded-full px-3 py-1 mb-8">
            <span className="w-1.5 h-1.5 rounded-full bg-accent2" /> Source-grounded research, powered by Claude
          </span>
          <h1 className="text-5xl sm:text-7xl font-semibold tracking-[-0.03em] text-ink leading-[1.02]">
            Research that grows
            <br />
            from your sources.
          </h1>
          <p className="text-muted text-lg mt-6 max-w-2xl mx-auto leading-relaxed">
            Banyan answers from <em>your</em> documents only — with citations you can trust.
            Many notebooks, one root system. Everything NotebookLM does, plus the things it won&apos;t.
          </p>
          <div className="flex items-center justify-center gap-3 mt-10">
            <Link
              href="/login"
              className="bg-accent text-canvas rounded-xl px-6 py-3 text-sm font-semibold hover:bg-accent-bright transition active:scale-[0.98]"
            >
              Get started — free
            </Link>
            <Link
              href="/evals"
              className="rounded-xl px-6 py-3 text-sm font-medium border border-edge2 bg-surface/60 text-ink hover:bg-surface2 transition"
            >
              See the benchmarks →
            </Link>
          </div>
          <p className="text-[11px] text-faint mt-4">
            Free to start · pay only for the model tokens you use
          </p>
        </div>
      </section>

      {/* features */}
      <section className="relative z-10 max-w-5xl mx-auto px-8 py-12 space-y-px">
        {FEATURES.map(({ Icon, title, body }, i) => (
          <div
            key={title}
            className="reveal group flex items-start gap-6 rounded-2xl border border-transparent hover:border-edge hover:bg-surface/40 px-6 py-8 transition"
            style={{ transitionDelay: `${(i % 3) * 40}ms` }}
          >
            <span className="grid place-items-center w-12 h-12 rounded-xl bg-surface border border-edge text-accent shrink-0">
              <Icon className="w-6 h-6" />
            </span>
            <div>
              <h3 className="text-xl font-medium text-ink tracking-tight">{title}</h3>
              <p className="text-muted mt-1.5 leading-relaxed max-w-2xl">{body}</p>
            </div>
            <span className="ml-auto text-faint text-2xl font-light hidden sm:block">
              {String(i + 1).padStart(2, "0")}
            </span>
          </div>
        ))}
      </section>

      {/* benchmarks */}
      <section className="relative z-10 max-w-5xl mx-auto px-8 py-24">
        <div className="reveal text-center mb-12">
          <span className="inline-flex items-center gap-2 text-xs text-muted border border-edge rounded-full px-3 py-1 mb-6">
            <IconChart className="w-3.5 h-3.5 text-accent" /> Measured, not claimed
          </span>
          <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight text-ink">
            Most tools show a demo.
            <br />
            We show the numbers.
          </h2>
          <p className="text-muted mt-4 max-w-2xl mx-auto leading-relaxed">
            Banyan&apos;s retrieval is benchmarked on <span className="text-ink">HotpotQA</span> — hard multi-hop
            questions with relevant passages buried among decoys — and graded by a neutral model so the scores
            can&apos;t flatter themselves.
          </p>
        </div>
        <div className="reveal grid sm:grid-cols-3 gap-4">
          {BENCH.map((b, i) => (
            <div
              key={b.label}
              className="rounded-2xl border border-edge bg-surface p-6 text-center"
              style={{ transitionDelay: `${i * 60}ms` }}
            >
              <div className="text-4xl font-semibold text-ink tabular-nums">{b.acc}%</div>
              <div className="text-xs text-faint mt-1">true accuracy</div>
              <div className="text-sm text-muted mt-4">{b.label}</div>
              {b.ttft ? <div className="text-[11px] text-faint mt-0.5">{b.ttft}ms to first token</div> : null}
            </div>
          ))}
        </div>
        <div className="reveal text-center mt-8">
          <Link href="/evals" className="text-sm text-muted hover:text-ink underline underline-offset-4 transition">
            See the full methodology, cost, and latency →
          </Link>
        </div>
      </section>

      {/* pricing */}
      <section className="relative z-10 max-w-5xl mx-auto px-8 py-24">
        <div className="reveal text-center mb-12">
          <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight text-ink">
            Pay only for what you use
          </h2>
          <p className="text-muted mt-3 max-w-xl mx-auto">
            The tools are free — ingestion, search, retrieval, and export cost nothing.
            You&apos;re billed only for the model tokens you spend. Pick a frontier model for the
            hardest questions, or a cheap one to save.
          </p>
        </div>
        <div className="grid sm:grid-cols-3 gap-4">
          {PRICING.map((p, i) => (
            <div
              key={p.name}
              className="reveal rounded-2xl border border-edge bg-surface p-6 hover:border-edge2 transition"
              style={{ transitionDelay: `${i * 60}ms` }}
            >
              <div className="flex items-center gap-2">
                <IconClock className="w-4 h-4 text-faint" />
                <span className="text-[10px] uppercase tracking-wider text-faint">{p.tier}</span>
              </div>
              <div className="text-xl font-medium text-ink mt-2">{p.name}</div>
              <div className="text-2xl font-semibold text-accent mt-4">{p.price}</div>
              <div className="text-[11px] text-faint mt-1">{p.note}</div>
            </div>
          ))}
        </div>
        <p className="reveal text-center text-xs text-faint mt-6">
          Claude shown. GPT, Gemini, Llama, DeepSeek, and Grok are available too via OpenRouter —
          billed at their real per-call cost.
        </p>
      </section>

      {/* final CTA */}
      <section className="relative z-10 max-w-3xl mx-auto px-8 py-28 text-center">
        <div className="reveal">
          <span className="grid place-items-center w-14 h-14 rounded-2xl bg-surface border border-edge text-accent mx-auto mb-6">
            <Logo className="w-8 h-8" />
          </span>
          <h2 className="text-3xl sm:text-5xl font-semibold tracking-tight text-ink leading-tight">
            Plant your sources.
            <br />
            Grow your answers.
          </h2>
          <div className="flex items-center justify-center gap-3 mt-9">
            <Link
              href="/login"
              className="bg-accent text-canvas rounded-xl px-6 py-3 text-sm font-semibold hover:bg-accent-bright transition active:scale-[0.98]"
            >
              Get started
            </Link>
            <Link
              href="/app"
              className="rounded-xl px-6 py-3 text-sm font-medium border border-edge2 text-ink hover:bg-surface2 transition"
            >
              Skip to the app →
            </Link>
          </div>
        </div>
      </section>

      <footer className="relative z-10 border-t border-edge">
        <div className="max-w-6xl mx-auto px-8 py-8 flex items-center justify-between text-xs text-faint">
          <div className="flex items-center gap-2">
            <Logo className="w-4 h-4 text-muted" />
            <span>Banyan</span>
          </div>
          <span>Source-grounded research · powered by Claude</span>
        </div>
      </footer>
    </div>
  );
}
