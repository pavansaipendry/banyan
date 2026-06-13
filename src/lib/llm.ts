import OpenAI from "openai";
import type {
  ChatCompletionCreateParamsStreaming,
  ChatCompletionCreateParamsNonStreaming,
  ChatCompletionMessageParam,
} from "openai/resources/chat/completions";
import { anthropic } from "./claude";
import { MODELS, isAnthropic, thinkingFor, type ModelId } from "./pricing";

// Provider-agnostic LLM layer. Claude models run on the native Anthropic SDK
// when no OpenRouter key is set (keeps adaptive thinking + zero extra setup);
// everything else — and Claude too, once OPENROUTER_API_KEY is present — routes
// through OpenRouter's OpenAI-compatible API. OpenRouter returns the real cost
// per call, so billing is exact for those models.

export interface LlmMessage { role: "user" | "assistant"; content: string }
export interface LlmUsage { inputTokens: number; outputTokens: number; costUsd?: number }
interface GenOpts { model: ModelId; system: string; messages: LlmMessage[]; maxTokens?: number }

let _openrouter: OpenAI | null = null;
function openrouter(): OpenAI {
  if (!process.env.OPENROUTER_API_KEY) {
    throw new Error(
      "OPENROUTER_API_KEY is not set — add it to .env.local to use non-Claude models."
    );
  }
  _openrouter ??= new OpenAI({
    baseURL: "https://openrouter.ai/api/v1",
    apiKey: process.env.OPENROUTER_API_KEY,
    defaultHeaders: { "HTTP-Referer": "https://banyan.app", "X-Title": "Banyan" },
  });
  return _openrouter;
}

// Claude → always native Anthropic SDK (keeps adaptive thinking + native cost,
// and keeps Anthropic billing separate from OpenRouter). Non-Claude → always
// OpenRouter. So adding an OpenRouter key unlocks other providers without
// silently re-routing (or re-billing) the Claude models.
function viaOpenRouter(model: ModelId): boolean {
  return !isAnthropic(model);
}

function orMessages(system: string, messages: LlmMessage[]): ChatCompletionMessageParam[] {
  return [{ role: "system", content: system }, ...messages];
}

// Extract token + (OpenRouter) cost from an OpenAI-shaped usage object.
function orUsage(u: { prompt_tokens?: number; completion_tokens?: number; cost?: number } | undefined): LlmUsage {
  return { inputTokens: u?.prompt_tokens ?? 0, outputTokens: u?.completion_tokens ?? 0, costUsd: u?.cost };
}

// ── Non-streaming (studio, audio, query) ────────────────────────────
export async function llmGenerate(opts: GenOpts): Promise<{ text: string; usage: LlmUsage }> {
  const { model, system, messages, maxTokens = 4096 } = opts;

  if (viaOpenRouter(model)) {
    const params: ChatCompletionCreateParamsNonStreaming & { usage?: { include: boolean } } = {
      model: MODELS[model].openrouter,
      max_tokens: maxTokens,
      messages: orMessages(system, messages),
      usage: { include: true }, // OpenRouter: include real cost
    };
    const res = await openrouter().chat.completions.create(params);
    return { text: res.choices[0]?.message?.content ?? "", usage: orUsage(res.usage) };
  }

  const res = await anthropic.messages.create({
    model,
    max_tokens: maxTokens,
    ...thinkingFor(model),
    system,
    messages,
  });
  return {
    text: res.content.filter((b) => b.type === "text").map((b) => b.text).join(""),
    usage: { inputTokens: res.usage.input_tokens, outputTokens: res.usage.output_tokens },
  };
}

// ── Streaming (chat, ask) ───────────────────────────────────────────
export interface LlmStream {
  stream: AsyncIterable<string>;
  getUsage: () => LlmUsage; // valid once the stream is fully consumed
}

export function llmStream(opts: GenOpts): LlmStream {
  const { model, system, messages, maxTokens = 4096 } = opts;
  let captured: LlmUsage = { inputTokens: 0, outputTokens: 0 };

  async function* gen(): AsyncGenerator<string> {
    if (viaOpenRouter(model)) {
      const params: ChatCompletionCreateParamsStreaming & { usage?: { include: boolean } } = {
        model: MODELS[model].openrouter,
        max_tokens: maxTokens,
        stream: true,
        stream_options: { include_usage: true },
        messages: orMessages(system, messages),
        usage: { include: true },
      };
      const s = await openrouter().chat.completions.create(params);
      for await (const chunk of s) {
        const delta = chunk.choices[0]?.delta?.content;
        if (delta) yield delta;
        if (chunk.usage) captured = orUsage(chunk.usage);
      }
    } else {
      const cs = anthropic.messages.stream({
        model,
        max_tokens: maxTokens,
        ...thinkingFor(model),
        system,
        messages,
      });
      for await (const event of cs) {
        if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
          yield event.delta.text;
        }
      }
      const final = await cs.finalMessage();
      captured = { inputTokens: final.usage.input_tokens, outputTokens: final.usage.output_tokens };
    }
  }

  return { stream: gen(), getUsage: () => captured };
}
