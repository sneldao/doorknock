import resultJson from "../../artifacts/hacksgiving/result.json";
import type { BriefSnapshot } from "./brief-answers";
import { freshnessForBriefing } from "./freshness";
import type { Briefing, Development, GateVerdict, SourceMeta } from "./types";

// Sample brief for first-run UX — adapted from the tracked Hacksgiving
// artifact (metadata.json generatedAt 2026-11-30). Server-only by usage:
// UI marks it archived separately; no storage writes, no invented receipt.

const done = resultJson as unknown as {
  briefing: Briefing;
  uncertain: Development[];
  gate: GateVerdict;
  sources: string[];
  sourceMeta: SourceMeta[];
};

const TODAY = "2026-11-30";

// SourceMeta keeps its original case; only the lookup keys are normalized.
const sourceMeta: SourceMeta[] = done.sourceMeta;
const publishedByUrl = new Map(
  sourceMeta.map((m) => [m.url.trim().toLowerCase(), m.published]),
);

export const sampleBrief: BriefSnapshot = {
  briefing: done.briefing,
  uncertain: done.uncertain,
  gate: done.gate,
  sources: done.sources,
  sourceMeta,
  freshness: freshnessForBriefing(done.briefing.keyDevelopments, publishedByUrl, TODAY),
  today: TODAY,
};
