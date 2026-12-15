import type { Development, DevelopmentFreshness } from "./types";

// Freshness stamps + best-before ("recheck by") dates — inherited from the
// Global AI Hackathon Tavily winners (LumaSuri's best-before dates,
// Terkini's freshness scores). Deterministic, display-only: bands come from
// the newest *cited* source's published date, never from model output.
// recheckBy = newest cited source + 30 days (one sweep window): a brief
// older than that should be re-run, not trusted from memory.

export const RECHECK_DAYS = 30;
const DAY_MS = 86_400_000;

function parseDay(s: string | undefined): number | null {
  if (!s) return null;
  const t = Date.parse(s);
  return Number.isNaN(t) ? null : t;
}

function isoDay(t: number): string {
  return new Date(t).toISOString().slice(0, 10);
}

function ageText(ageDays: number): string {
  if (ageDays <= 0) return "today";
  if (ageDays === 1) return "yesterday";
  return `${ageDays}d ago`;
}

/** Freshness for one development from its cited sources' published dates.
 *  `publishedByUrl` keys are lower-cased, trimmed URLs (see SourceMeta). */
export function freshnessForDevelopment(
  d: Pick<Development, "headline" | "sourceUrls">,
  publishedByUrl: ReadonlyMap<string, string | undefined>,
  today: string,
): DevelopmentFreshness {
  const now = parseDay(today) ?? Date.now();
  const times = d.sourceUrls
    .map((u) => parseDay(publishedByUrl.get(u.trim().toLowerCase())))
    .filter((t): t is number => t !== null);
  if (times.length === 0) {
    return { headline: d.headline, band: "undated", label: "undated source" };
  }
  const newest = Math.max(...times);
  const ageDays = Math.max(0, Math.floor((now - newest) / DAY_MS));
  const band = ageDays <= 7 ? "fresh" : ageDays <= 30 ? "aging" : "stale";
  const recheckBy = isoDay(newest + RECHECK_DAYS * DAY_MS);
  return {
    headline: d.headline,
    band,
    newestPublished: isoDay(newest),
    ageDays,
    recheckBy,
    label: `${band} · ${ageText(ageDays)} · recheck by ${recheckBy}`,
  };
}

export function freshnessForBriefing(
  devs: Pick<Development, "headline" | "sourceUrls">[],
  publishedByUrl: ReadonlyMap<string, string | undefined>,
  today: string,
): DevelopmentFreshness[] {
  return devs.map((d) => freshnessForDevelopment(d, publishedByUrl, today));
}
