// Local embeddings via transformers.js — zero API cost.
// Model (~25MB) downloads on first use and is cached on disk.
import { pipeline, FeatureExtractionPipeline } from "@huggingface/transformers";

let extractor: Promise<FeatureExtractionPipeline> | null = null;

function getExtractor() {
  if (!extractor) {
    extractor = pipeline("feature-extraction", "Xenova/all-MiniLM-L6-v2", {
      dtype: "fp32",
    });
  }
  return extractor;
}

export async function embed(texts: string[]): Promise<Float32Array[]> {
  const pipe = await getExtractor();
  const out: Float32Array[] = [];
  // batch to keep memory bounded
  for (let i = 0; i < texts.length; i += 16) {
    const batch = texts.slice(i, i + 16);
    const result = await pipe(batch, { pooling: "mean", normalize: true });
    const [rows, dims] = result.dims as [number, number];
    const data = result.data as Float32Array;
    for (let r = 0; r < rows; r++) {
      out.push(data.slice(r * dims, (r + 1) * dims));
    }
  }
  return out;
}

export function cosine(a: Float32Array, b: Float32Array): number {
  // vectors are normalized, so dot product == cosine similarity
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += a[i] * b[i];
  return dot;
}

export const toBuffer = (v: Float32Array) => Buffer.from(v.buffer, v.byteOffset, v.byteLength);
export const fromBuffer = (b: Buffer) =>
  new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4);
