import type { WebHit } from "./types";

// Firecrawl — additive second sweep source (BuildBreak partner). One
// web+news search per brief joins the SAME sealed transcript Tavily
// builds: hits become ordinary WebHits, so the deterministic auditor,
// quote lock and freshness stamps treat them identically. Enabled only
// when FIRECRAWL_API_KEY is set; failures degrade to Tavily-only.

const FIRECRAWL_ENDPOINT = "https://api.firecrawl.dev/v2/search";

export function firecrawlEnabled(): boolean {
  return !!process.env.FIRECRAWL_API_KEY?.trim();
}

interface FirecrawlItem {
  title?: string;
  url?: string;
  description?: string;
  snippet?: string;
  markdown?: string;
  date?: string;
  publishedDate?: string;
  metadata?: { publishedTime?: string; publishedDate?: string };
}

interface FirecrawlResponse {
  success?: boolean;
  data?: { web?: FirecrawlItem[]; news?: FirecrawlItem[] };
}

/** Pure mapper (tested): web+news buckets → WebHits, deduped by URL. */
export function mapFirecrawlResults(json: FirecrawlResponse, days: number | null): WebHit[] {
  const items = [...(json.data?.news ?? []), ...(json.data?.web ?? [])];
  const seen = new Set<string>();
  const hits: WebHit[] = [];
  for (const item of items) {
    if (!item.title || !item.url || seen.has(item.url)) continue;
    seen.add(item.url);
    hits.push({
      title: item.title,
      url: item.url,
      snippet: (item.markdown ?? item.description ?? item.snippet ?? "").slice(0, 500),
      published: item.date ?? item.publishedDate ?? item.metadata?.publishedTime ?? item.metadata?.publishedDate,
      days,
    });
  }
  return hits;
}

/** Request body for one sweep round (pure, tested). Scraping brings
 *  full-page markdown back in the same call — the mapper prefers it over
 *  the search snippet, so evidence quotes audit against page text. */
export function buildFirecrawlBody(
  query: string,
  opts: { limit: number; days: number | null },
): Record<string, unknown> {
  const body: Record<string, unknown> = {
    query,
    limit: opts.limit,
    sources: [{ type: "news" }, { type: "web" }],
    scrapeOptions: { formats: [{ type: "markdown" }], onlyMainContent: true },
  };
  // qdr:m ≈ last month — mirrors the Tavily 30-day news window.
  if (opts.days) body.tbs = "qdr:m";
  return body;
}

export async function firecrawlSearch(
  query: string,
  opts: { limit: number; days: number | null },
): Promise<WebHit[]> {
  const apiKey = process.env.FIRECRAWL_API_KEY?.trim();
  if (!apiKey) throw new Error("Firecrawl is not configured — set FIRECRAWL_API_KEY");

  const body = buildFirecrawlBody(query, opts);

  const res = await fetch(FIRECRAWL_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`firecrawl search ${res.status}${detail ? ` — ${detail.slice(0, 160)}` : ""}`);
  }
  const json = (await res.json()) as FirecrawlResponse;
  return mapFirecrawlResults(json, opts.days);
}
