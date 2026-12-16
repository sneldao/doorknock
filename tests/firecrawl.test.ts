import { describe, expect, test } from "bun:test";
import { buildFirecrawlBody, firecrawlEnabled, mapFirecrawlResults } from "@/lib/firecrawl";

describe("mapFirecrawlResults", () => {
  test("maps web+news buckets to WebHits, news first, deduped by URL", () => {
    const hits = mapFirecrawlResults(
      {
        success: true,
        data: {
          web: [
            { title: "Web story", url: "https://x.example/web", description: "Web description." },
            { title: "Dup story", url: "https://x.example/news", description: "dup" },
          ],
          news: [
            {
              title: "News story",
              url: "https://x.example/news",
              description: "News description.",
              date: "2026-12-10",
            },
          ],
        },
      },
      30,
    );
    expect(hits.map((h) => h.title)).toEqual(["News story", "Web story"]);
    expect(hits[0].snippet).toBe("News description.");
    expect(hits[0].published).toBe("2026-12-10");
    expect(hits[0].days).toBe(30);
  });

  test("prefers markdown over description and reads metadata dates", () => {
    const hits = mapFirecrawlResults(
      {
        data: {
          web: [
            {
              title: "T",
              url: "https://x.example/t",
              description: "short",
              markdown: "full page markdown",
              metadata: { publishedTime: "2026-12-01T00:00:00Z" },
            },
          ],
        },
      },
      null,
    );
    expect(hits).toHaveLength(1);
    expect(hits[0].snippet).toBe("full page markdown");
    expect(hits[0].published).toBe("2026-12-01T00:00:00Z");
  });

  test("falls back to the news snippet field when no description/markdown", () => {
    const hits = mapFirecrawlResults(
      { data: { news: [{ title: "N", url: "https://x.example/n", snippet: "news snippet text" }] } },
      30,
    );
    expect(hits[0].snippet).toBe("news snippet text");
  });

  test("drops items without title or url; empty buckets are fine", () => {
    expect(mapFirecrawlResults({ data: { web: [{ url: "https://x.example/a" }, { title: "T" }] } }, 30)).toEqual([]);
    expect(mapFirecrawlResults({}, 30)).toEqual([]);
  });
});

describe("buildFirecrawlBody", () => {
  test("requests scraped markdown and the 30-day window", () => {
    const body = buildFirecrawlBody("Acme news", { limit: 5, days: 30 });
    expect(body.tbs).toBe("qdr:m");
    expect(body.sources).toEqual([{ type: "news" }, { type: "web" }]);
    expect(body.scrapeOptions).toEqual({
      formats: [{ type: "markdown" }],
      onlyMainContent: true,
    });
  });
});

describe("firecrawlEnabled", () => {
  test("is false without a key", () => {
    const prev = process.env.FIRECRAWL_API_KEY;
    delete process.env.FIRECRAWL_API_KEY;
    expect(firecrawlEnabled()).toBe(false);
    if (prev !== undefined) process.env.FIRECRAWL_API_KEY = prev;
  });
});
