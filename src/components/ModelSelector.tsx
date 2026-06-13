"use client";

import { MODELS, MODEL_IDS, type ModelId } from "@/lib/pricing";

// Compact model picker. Frontier (Opus) → cheap (Haiku); cost shown so users
// know what they're spending on.
export default function ModelSelector({
  value,
  onChange,
  className = "",
}: {
  value: ModelId;
  onChange: (m: ModelId) => void;
  className?: string;
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value as ModelId)}
      title="Model — you're billed per token used"
      className={`bg-surface border border-edge rounded-lg px-2.5 py-2 text-xs text-muted outline-none focus:border-accent/40 cursor-pointer ${className}`}
    >
      {MODEL_IDS.map((id) => (
        <option key={id} value={id}>
          {MODELS[id].label} · {MODELS[id].tier}
        </option>
      ))}
    </select>
  );
}
