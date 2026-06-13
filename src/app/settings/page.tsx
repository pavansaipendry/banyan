"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Logo from "@/components/Logo";
import ModelSelector from "@/components/ModelSelector";
import { getModel, setStoredModel } from "@/lib/clientModel";
import { MODELS, type ModelId } from "@/lib/pricing";

interface Row {
  model?: string;
  feature?: string;
  input_tokens: number;
  output_tokens: number;
  cost_usd: number;
  calls: number;
}
interface RecentRow {
  model: string;
  feature: string;
  input_tokens: number;
  output_tokens: number;
  cost_usd: number;
  created_at: string;
  notebook_title: string | null;
}
interface Summary {
  totals: { input_tokens: number; output_tokens: number; cost_usd: number; calls: number };
  byModel: Row[];
  byFeature: Row[];
  recent: RecentRow[];
}

const fmt = (n: number) => n.toLocaleString();
const usd = (n: number) => (n < 0.01 && n > 0 ? `$${n.toFixed(4)}` : `$${n.toFixed(2)}`);
const tokens = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : `${n}`);

export default function SettingsPage() {
  const [data, setData] = useState<Summary | null>(null);
  const [model, setModel] = useState<ModelId>("claude-opus-4-8");

  useEffect(() => {
    setModel(getModel());
    fetch("/api/usage").then((r) => r.json()).then(setData);
  }, []);

  function changeModel(m: ModelId) {
    setModel(m);
    setStoredModel(m);
  }

  return (
    <main className="min-h-screen px-8 py-12">
      <div className="max-w-3xl mx-auto">
        <header className="flex items-center gap-3 mb-10">
          <Link
            href="/app"
            className="flex items-center gap-2 text-muted hover:text-ink text-sm transition"
          >
            <span className="text-accent">
              <Logo className="w-5 h-5" />
            </span>
            Banyan
          </Link>
          <span className="text-edge2">/</span>
          <h1 className="font-medium text-ink">Settings</h1>
        </header>

        {/* Model */}
        <section className="mb-10">
          <h2 className="text-sm font-medium text-ink mb-1">Model</h2>
          <p className="text-xs text-faint mb-3">
            You&apos;re billed per token for the model you use — the tools themselves are free.
            Pick a frontier model for the best answers, or a cheaper one to save.
          </p>
          <div className="grid sm:grid-cols-3 gap-3">
            {(Object.keys(MODELS) as ModelId[]).map((id) => (
              <button
                key={id}
                onClick={() => changeModel(id)}
                className={`text-left rounded-xl p-4 border transition ${
                  model === id
                    ? "border-accent/50 bg-surface2"
                    : "border-edge bg-surface hover:border-edge2"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-ink">{MODELS[id].label}</span>
                  {model === id && <span className="text-[10px] text-accent">● Active</span>}
                </div>
                <div className="text-[11px] text-muted mt-0.5">{MODELS[id].tier} · {MODELS[id].blurb}</div>
                <div className="text-[10px] text-faint mt-2">
                  ${MODELS[id].inPrice}/M in · ${MODELS[id].outPrice}/M out
                </div>
              </button>
            ))}
          </div>
        </section>

        {/* Usage */}
        <section>
          <h2 className="text-sm font-medium text-ink mb-3">Usage &amp; cost</h2>
          {!data ? (
            <p className="text-xs text-faint">Loading…</p>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
                <Stat label="Total cost" value={usd(data.totals.cost_usd)} accent />
                <Stat label="Input tokens" value={tokens(data.totals.input_tokens)} />
                <Stat label="Output tokens" value={tokens(data.totals.output_tokens)} />
                <Stat label="Model calls" value={fmt(data.totals.calls)} />
              </div>

              <div className="grid sm:grid-cols-2 gap-6">
                <Breakdown title="By model" rows={data.byModel} keyField="model" />
                <Breakdown title="By feature" rows={data.byFeature} keyField="feature" />
              </div>

              <h3 className="text-xs uppercase tracking-wider text-faint mt-8 mb-2">Recent</h3>
              <div className="rounded-xl border border-edge overflow-hidden">
                {data.recent.length === 0 && (
                  <p className="text-xs text-faint px-3 py-4">No usage yet. Ask a question to start.</p>
                )}
                {data.recent.map((r, i) => (
                  <div
                    key={i}
                    className="flex items-center gap-3 px-3 py-2 text-xs border-b border-edge last:border-0"
                  >
                    <span className="text-ink capitalize w-16 shrink-0">{r.feature}</span>
                    <span className="text-faint w-24 shrink-0">
                      {MODELS[r.model as ModelId]?.label ?? r.model}
                    </span>
                    <span className="text-muted truncate flex-1">
                      {r.notebook_title ?? "—"}
                    </span>
                    <span className="text-faint shrink-0">
                      {tokens(r.input_tokens)}↓ {tokens(r.output_tokens)}↑
                    </span>
                    <span className="text-ink shrink-0 w-16 text-right">{usd(r.cost_usd)}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
      </div>
    </main>
  );
}

function Stat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="rounded-xl border border-edge bg-surface p-4">
      <div className="text-[10px] uppercase tracking-wider text-faint">{label}</div>
      <div className={`text-xl font-semibold mt-1 ${accent ? "text-accent" : "text-ink"}`}>{value}</div>
    </div>
  );
}

function Breakdown({ title, rows, keyField }: { title: string; rows: Row[]; keyField: "model" | "feature" }) {
  return (
    <div>
      <h3 className="text-xs uppercase tracking-wider text-faint mb-2">{title}</h3>
      <div className="rounded-xl border border-edge overflow-hidden">
        {rows.length === 0 && <p className="text-xs text-faint px-3 py-3">—</p>}
        {rows.map((r) => {
          const k = r[keyField] as string;
          const name = keyField === "model" ? (MODELS[k as ModelId]?.label ?? k) : k;
          return (
            <div
              key={k}
              className="flex items-center gap-2 px-3 py-2 text-xs border-b border-edge last:border-0"
            >
              <span className="text-ink capitalize flex-1">{name}</span>
              <span className="text-faint">{tokens(r.input_tokens + r.output_tokens)} tok</span>
              <span className="text-ink w-16 text-right">{usd(r.cost_usd)}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
