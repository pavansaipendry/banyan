// Model catalog. Pure data (no server deps) so it's safe to import on the
// client too. Prices are USD per 1,000,000 tokens.
//
// Anthropic models can run natively (ANTHROPIC_API_KEY) or via OpenRouter.
// Everything else routes through OpenRouter (OPENROUTER_API_KEY) — and
// OpenRouter returns the *real* cost per call, so the prices below are only
// used for display + the native-Claude path. Non-Anthropic prices are
// approximate starting values (flagged `approx`); confirm at openrouter.ai/models.

export interface ModelInfo {
  label: string;
  provider: string;
  tier: string;
  blurb?: string;
  inPrice: number;
  outPrice: number;
  openrouter: string; // OpenRouter model slug
  thinking?: boolean; // adaptive thinking (Anthropic native path only)
  approx?: boolean;   // price is an estimate
}

const _models = {
  // ── Anthropic (native or OpenRouter) ──────────────────────────────
  "claude-opus-4-8": { label: "Opus 4.8", provider: "Anthropic", tier: "Frontier", blurb: "Most capable", inPrice: 5, outPrice: 25, openrouter: "anthropic/claude-opus-4-8", thinking: true },
  "claude-sonnet-4-6": { label: "Sonnet 4.6", provider: "Anthropic", tier: "Balanced", blurb: "Speed + smarts", inPrice: 3, outPrice: 15, openrouter: "anthropic/claude-sonnet-4-6", thinking: true },
  "claude-haiku-4-5": { label: "Haiku 4.5", provider: "Anthropic", tier: "Cheap", blurb: "Fast & cheap", inPrice: 1, outPrice: 5, openrouter: "anthropic/claude-haiku-4-5", thinking: false },
  // ── OpenAI (via OpenRouter) ───────────────────────────────────────
  "openai/gpt-5.1": { label: "GPT-5.1", provider: "OpenAI", tier: "Frontier", inPrice: 2, outPrice: 10, openrouter: "openai/gpt-5.1", approx: true },
  "openai/gpt-5.1-mini": { label: "GPT-5.1 mini", provider: "OpenAI", tier: "Cheap", inPrice: 0.4, outPrice: 1.6, openrouter: "openai/gpt-5.1-mini", approx: true },
  // ── Google (via OpenRouter) ───────────────────────────────────────
  "google/gemini-2.5-pro": { label: "Gemini 2.5 Pro", provider: "Google", tier: "Frontier", inPrice: 1.25, outPrice: 10, openrouter: "google/gemini-2.5-pro", approx: true },
  "google/gemini-2.5-flash": { label: "Gemini 2.5 Flash", provider: "Google", tier: "Cheap", inPrice: 0.3, outPrice: 2.5, openrouter: "google/gemini-2.5-flash", approx: true },
  // ── Open / others (via OpenRouter) ────────────────────────────────
  "meta-llama/llama-3.3-70b-instruct": { label: "Llama 3.3 70B", provider: "Meta", tier: "Cheap", inPrice: 0.4, outPrice: 0.4, openrouter: "meta-llama/llama-3.3-70b-instruct", approx: true },
  "deepseek/deepseek-chat": { label: "DeepSeek V3", provider: "DeepSeek", tier: "Cheap", inPrice: 0.3, outPrice: 1.2, openrouter: "deepseek/deepseek-chat", approx: true },
  "mistralai/mistral-large": { label: "Mistral Large", provider: "Mistral", tier: "Balanced", inPrice: 2, outPrice: 6, openrouter: "mistralai/mistral-large", approx: true },
  "x-ai/grok-3": { label: "Grok 3", provider: "xAI", tier: "Frontier", inPrice: 3, outPrice: 15, openrouter: "x-ai/grok-3", approx: true },
} satisfies Record<string, ModelInfo>;

export type ModelId = keyof typeof _models;
export const MODELS: Record<ModelId, ModelInfo> = _models;
export const MODEL_IDS = Object.keys(MODELS) as ModelId[];
export const DEFAULT_MODEL: ModelId = "claude-opus-4-8";

export const isModel = (m: unknown): m is ModelId =>
  typeof m === "string" && m in MODELS;

export const resolveModel = (m: unknown): ModelId => (isModel(m) ? m : DEFAULT_MODEL);

export const isAnthropic = (m: ModelId): boolean => MODELS[m].provider === "Anthropic";

// Adaptive thinking is Anthropic-native only and Haiku doesn't support it.
export function thinkingFor(model: ModelId): { thinking: { type: "adaptive" } } | Record<string, never> {
  return MODELS[model].thinking ? { thinking: { type: "adaptive" } } : {};
}

export function costUsd(model: ModelId, inputTokens: number, outputTokens: number): number {
  const p = MODELS[model];
  return (inputTokens / 1e6) * p.inPrice + (outputTokens / 1e6) * p.outPrice;
}

// Models grouped by provider, for the picker.
export function modelsByProvider(): { provider: string; ids: ModelId[] }[] {
  const order = ["Anthropic", "OpenAI", "Google", "Meta", "DeepSeek", "Mistral", "xAI"];
  const groups = new Map<string, ModelId[]>();
  for (const id of MODEL_IDS) {
    const p = MODELS[id].provider;
    if (!groups.has(p)) groups.set(p, []);
    groups.get(p)!.push(id);
  }
  return [...groups.entries()]
    .sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]))
    .map(([provider, ids]) => ({ provider, ids }));
}
