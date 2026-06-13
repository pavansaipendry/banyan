"use client";

import { MODELS, modelsByProvider, type ModelId } from "@/lib/pricing";

// Compact model picker, grouped by provider. You're billed per token used.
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
      title="Model — billed per token used"
      className={`bg-surface border border-edge rounded-lg px-2.5 py-2 text-xs text-muted outline-none focus:border-accent/40 cursor-pointer max-w-[11rem] ${className}`}
    >
      {modelsByProvider().map((g) => (
        <optgroup key={g.provider} label={g.provider}>
          {g.ids.map((id) => (
            <option key={id} value={id}>
              {MODELS[id].label} · {MODELS[id].tier}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}
