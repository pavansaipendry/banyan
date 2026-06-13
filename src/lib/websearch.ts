import * as cheerio from "cheerio";

export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
}

// DuckDuckGo's HTML endpoint needs no API key, keeping search free like
// embeddings and storage. Result links are redirect URLs carrying the real
// target in the `uddg` query param.
function resolveResultUrl(href: string): string | null {
  try {
    const url = new URL(href, "https://duckduckgo.com");
    const uddg = url.searchParams.get("uddg");
    if (uddg) return uddg;
    if (url.protocol === "http:" || url.protocol === "https:") return url.href;
    return null;
  } catch {
    return null;
  }
}

export async function searchWeb(query: string, limit = 8): Promise<SearchResult[]> {
  const res = await fetch(
    `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`,
    {
      headers: { "User-Agent": "Mozilla/5.0 (OpenNotebook research assistant)" },
      signal: AbortSignal.timeout(15000),
    }
  );
  if (!res.ok) throw new Error(`Search failed: ${res.status}`);
  const $ = cheerio.load(await res.text());

  const results: SearchResult[] = [];
  $(".result").each((_, el) => {
    if (results.length >= limit) return false;
    const anchor = $(el).find(".result__a").first();
    const url = resolveResultUrl(anchor.attr("href") ?? "");
    const title = anchor.text().trim();
    if (!url || !title) return;
    // Ad results redirect through DDG's ad subdomain rather than uddg
    if ($(el).hasClass("result--ad")) return;
    results.push({
      title,
      url,
      snippet: $(el).find(".result__snippet").text().trim(),
    });
  });
  return results;
}
