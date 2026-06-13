// Local cross-encoder reranker — the single biggest RAG accuracy lever
// (Anthropic measured up to −67% retrieval failures with reranking). Runs on
// CPU like our embeddings: no API key, no extra cost. Model (~90MB) downloads
// once. Degrades gracefully to the input order if anything fails.
import { AutoTokenizer, AutoModelForSequenceClassification } from "@huggingface/transformers";

const MODEL = "Xenova/ms-marco-MiniLM-L-6-v2";

type Tokenizer = Awaited<ReturnType<typeof AutoTokenizer.from_pretrained>>;
type Model = Awaited<ReturnType<typeof AutoModelForSequenceClassification.from_pretrained>>;
let loaded: Promise<{ tk: Tokenizer; md: Model }> | null = null;

function load() {
  if (!loaded) {
    loaded = (async () => ({
      tk: await AutoTokenizer.from_pretrained(MODEL),
      md: await AutoModelForSequenceClassification.from_pretrained(MODEL, { dtype: "fp32" }),
    }))();
  }
  return loaded;
}

export interface Rankable { id: string; text: string }

// Re-score (query, passage) pairs with the cross-encoder and return the top-K
// in descending relevance. On any failure, returns the first K unchanged.
export async function rerank<T extends Rankable>(
  query: string,
  items: T[],
  topK: number
): Promise<T[]> {
  if (items.length <= 1) return items.slice(0, topK);
  try {
    const { tk, md } = await load();
    const inputs = tk(
      items.map(() => query),
      { text_pair: items.map((i) => i.text), padding: true, truncation: true }
    );
    const output = await md(inputs);
    const raw = output.logits.tolist() as number[] | number[][];
    const scores = raw.map((r) => (Array.isArray(r) ? r[0] : r));
    return items
      .map((it, i) => ({ it, s: scores[i] ?? -Infinity }))
      .sort((a, b) => b.s - a.s)
      .slice(0, topK)
      .map((x) => x.it);
  } catch (err) {
    console.error("[rerank] falling back to fusion order:", err);
    return items.slice(0, topK);
  }
}
