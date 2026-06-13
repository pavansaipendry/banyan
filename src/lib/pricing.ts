// Model catalog + pricing. Pure data (no server deps) so it's safe to import
// on the client too. Prices are USD per 1,000,000 tokens.
export const MODELS = {
  "claude-opus-4-8": { label: "Opus 4.8", tier: "Frontier", blurb: "Most capable", inPrice: 5, outPrice: 25, thinking: true },
  "claude-sonnet-4-6": { label: "Sonnet 4.6", tier: "Balanced", blurb: "Speed + smarts", inPrice: 3, outPrice: 15, thinking: true },
  "claude-haiku-4-5": { label: "Haiku 4.5", tier: "Cheap", blurb: "Fast & cheap", inPrice: 1, outPrice: 5, thinking: false },
} as const;

// Adaptive thinking is supported on Opus/Sonnet but not Haiku — passing it to
// Haiku returns a 400. Returns the param to spread, or {} to omit it.
export function thinkingFor(model: ModelId): { thinking: { type: "adaptive" } } | Record<string, never> {
  return MODELS[model].thinking ? { thinking: { type: "adaptive" } } : {};
}

export type ModelId = keyof typeof MODELS;
export const MODEL_IDS = Object.keys(MODELS) as ModelId[];
export const DEFAULT_MODEL: ModelId =
  (process.env.ANTHROPIC_MODEL as ModelId) in MODELS
    ? (process.env.ANTHROPIC_MODEL as ModelId)
    : "claude-opus-4-8";

export const isModel = (m: unknown): m is ModelId =>
  typeof m === "string" && m in MODELS;

// Validate a requested model, falling back to the default.
export const resolveModel = (m: unknown): ModelId => (isModel(m) ? m : DEFAULT_MODEL);

export function costUsd(model: ModelId, inputTokens: number, outputTokens: number): number {
  const p = MODELS[model];
  return (inputTokens / 1e6) * p.inPrice + (outputTokens / 1e6) * p.outPrice;
}
