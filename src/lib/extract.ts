import * as cheerio from "cheerio";

export async function extractPdf(buf: Buffer): Promise<{ text: string }> {
  const { PDFParse } = await import("pdf-parse");
  const parser = new PDFParse({ data: new Uint8Array(buf) });
  try {
    const result = await parser.getText();
    return { text: result.text };
  } finally {
    await parser.destroy();
  }
}

export async function extractUrl(url: string): Promise<{ text: string; title: string }> {
  const res = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0 (OpenNotebook research assistant)" },
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`Fetch failed: ${res.status}`);
  const html = await res.text();
  const $ = cheerio.load(html);
  $("script, style, nav, footer, header, aside, noscript, svg, form").remove();
  const title = $("title").first().text().trim() || url;
  const main = $("main, article, [role=main]").first();
  const root = main.length ? main : $("body");
  const text = root
    .text()
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n\s*/g, "\n\n")
    .trim();
  return { text, title };
}
