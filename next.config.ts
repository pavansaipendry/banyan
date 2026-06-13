import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: [
    "better-sqlite3",
    "@huggingface/transformers",
    "pdf-parse",
    "onnxruntime-node",
  ],
};

export default nextConfig;
