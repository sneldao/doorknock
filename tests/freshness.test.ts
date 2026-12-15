import { describe, expect, test } from "bun:test";
import { freshnessForBriefing, freshnessForDevelopment } from "@/lib/freshness";
import { runReceipt } from "@/lib/receipt";

const TODAY = "2026-11-20";
const pub = (entries: [string, string][]) =>
  new Map(entries.map(([u, p]) => [u.trim().toLowerCase(), p] as const));

describe("freshnessForDevelopment", () => {
  test("fresh band within 7 days, recheck-by = newest + 30d", () => {
    const f = freshnessForDevelopment(
      { headline: "H", sourceUrls: ["https://x.example/a"] },
      pub([["https://x.example/a", "2026-11-17"]]),
      TODAY,
    );
    expect(f.band).toBe("fresh");
    expect(f.ageDays).toBe(3);
    expect(f.newestPublished).toBe("2026-11-17");
    expect(f.recheckBy).toBe("2026-12-17");
    expect(f.label).toContain("recheck by 2026-12-17");
  });

  test("aging band 8-30 days", () => {
    const f = freshnessForDevelopment(
      { headline: "H", sourceUrls: ["https://x.example/a"] },
      pub([["https://x.example/a", "2026-11-01"]]),
      TODAY,
    );
    expect(f.band).toBe("aging");
    expect(f.ageDays).toBe(19);
  });

  test("stale band beyond 30 days uses the newest cited source", () => {
    const f = freshnessForDevelopment(
      { headline: "H", sourceUrls: ["https://x.example/old", "https://x.example/newer"] },
      pub([
        ["https://x.example/old", "2026-08-01"],
        ["https://x.example/newer", "2026-10-05"],
      ]),
      TODAY,
    );
    expect(f.band).toBe("stale");
    expect(f.newestPublished).toBe("2026-10-05");
    expect(f.ageDays).toBe(46);
  });

  test("undated when no cited source carries a parseable date", () => {
    const f = freshnessForDevelopment(
      { headline: "H", sourceUrls: ["https://x.example/a"] },
      pub([["https://x.example/a", "not a date"]]),
      TODAY,
    );
    expect(f.band).toBe("undated");
    expect(f.recheckBy).toBeUndefined();
    expect(f.label).toBe("undated source");
  });

  test("future-dated sources clamp to fresh/today", () => {
    const f = freshnessForDevelopment(
      { headline: "H", sourceUrls: ["https://x.example/a"] },
      pub([["https://x.example/a", "2026-11-25"]]),
      TODAY,
    );
    expect(f.band).toBe("fresh");
    expect(f.ageDays).toBe(0);
  });

  test("freshnessForBriefing maps every development", () => {
    const out = freshnessForBriefing(
      [
        { headline: "A", sourceUrls: ["https://x.example/a"] },
        { headline: "B", sourceUrls: ["https://x.example/b"] },
      ],
      pub([
        ["https://x.example/a", "2026-11-19"],
        ["https://x.example/b", "2026-09-01"],
      ]),
      TODAY,
    );
    expect(out.map((f) => f.band)).toEqual(["fresh", "stale"]);
  });
});

describe("runReceipt", () => {
  test("is deterministic and key-order independent (canonical JSON)", () => {
    const a = runReceipt({ briefing: { headline: "H", n: 1 }, sources: ["u1", "u2"] });
    const b = runReceipt({ sources: ["u1", "u2"], briefing: { n: 1, headline: "H" } });
    expect(a).toBe(b);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
  });

  test("changes when any sealed field changes", () => {
    const a = runReceipt({ briefing: { headline: "H" }, gate: "PASS" });
    const b = runReceipt({ briefing: { headline: "H2" }, gate: "PASS" });
    expect(a).not.toBe(b);
  });
});
