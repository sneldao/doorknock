import { z } from "zod";

// ── Input ──────────────────────────────────────────────────────────────────

export const MeetingKind = z.enum([
  "sales",
  "partnership",
  "investor",
  "bizdev",
  "general",
]);
export type MeetingKind = z.infer<typeof MeetingKind>;

export const BriefRequestSchema = z.object({
  subject: z.string().trim().min(2).max(120),
  meetingAt: z.string().trim().min(4).max(120), // ISO-ish, sent as-is to the model
  kind: MeetingKind.default("general"),
  notes: z.string().trim().max(600).optional().default(""),
});
export type BriefRequest = z.infer<typeof BriefRequestSchema>;

// ── Tavily layer ───────────────────────────────────────────────────────────

export interface WebHit {
  title: string;
  url: string;
  snippet: string;
  published?: string; // raw published_date from Tavily, best-effort
  days: number | null; // recency window used for this query (null = evergreen)
}

export interface SearchRound {
  query: string;
  topic: "news" | "general";
  days: number | null;
  hits: WebHit[];
}

// ── Crew steps (LLM, schema'd) ─────────────────────────────────────────────

export const QueryPlanSchema = z.object({
  queries: z
    .array(z.string().trim().min(6).max(140))
    .min(3)
    .max(6),
  identityQuery: z.string().trim().min(6).max(140),
});
export type QueryPlan = z.infer<typeof QueryPlanSchema>;

export const DevelopmentSchema = z.object({
  headline: z.string().trim().min(8).max(200),
  summary: z.string().trim().min(20).max(900),
  whyItMatters: z.string().trim().min(10).max(400),
  sourceUrls: z.array(z.string().trim().min(8).max(400)).min(1).max(6),
  happenedWithinWindow: z.boolean(),
  // Verbatim evidence lock (Terkini pattern): when present, this exact
  // sentence must appear in a cited excerpt or the development fails audit.
  // Optional so older artifacts and hand-built fixtures keep parsing.
  evidenceQuote: z.string().trim().min(8).max(320).optional(),
});
export type Development = z.infer<typeof DevelopmentSchema>;

export const SynthesisSchema = z.object({
  developments: z.array(DevelopmentSchema).min(1).max(8),
  context: z
    .string()
    .trim()
    .min(20)
    .max(700)
    .describe("Steady-state background on the subject, no claims of recent change"),
});
export type Synthesis = z.infer<typeof SynthesisSchema>;

export const BriefingSchema = z.object({
  masthead: z.string().trim().min(6).max(140),
  headline: z.string().trim().min(8).max(160),
  situation: z.string().trim().min(30).max(900),
  keyDevelopments: z.array(DevelopmentSchema).min(1).transform((a) => a.slice(0, 6)),
  discussionPoints: z.array(z.string().trim().min(10).max(280)).min(2).transform((a) => a.slice(0, 6)),
  openQuestions: z.array(z.string().trim().min(10).max(280)).min(2).transform((a) => a.slice(0, 6)),
  // 60-second read: two-to-three sentences a reader can absorb on the way in.
  // Optional so older artifacts and hand-built fixtures keep parsing.
  tldr: z.string().trim().min(20).max(500).optional(),
  // What to actually say first: 2-5 short spoken lines for the door.
  talkTrack: z.array(z.string().trim().min(10).max(280)).min(2).max(5).optional(),
  // Advisory layout from the same research pass; content stays in audited fields.
  livingLayout: z.array(z.enum(["EvidenceRail", "SourceLens", "QuestionDeck", "AgendaPreview"])).max(4).optional().catch(undefined),
  // Advisory comparison plan from the same research pass — indexes only.
  tablePlan: z
    .object({
      left: z.number().int().min(0).max(5),
      right: z.number().int().min(0).max(5),
      question: z.number().int().min(0).max(5),
      tool: z.enum(["scope", "budget", "blocker"]),
    })
    .optional()
    .catch(undefined),
});
export type Briefing = z.infer<typeof BriefingSchema>;

// ── Freshness (display-only, deterministic) ─────────────────────────────────
// Computed in code from cited sources' published dates — never model output.
// recheckBy = newest cited source + 30 days (one sweep window).

export type FreshnessBand = "fresh" | "aging" | "stale" | "undated";

export interface DevelopmentFreshness {
  headline: string;
  band: FreshnessBand;
  newestPublished?: string; // YYYY-MM-DD of the newest cited source
  ageDays?: number;
  recheckBy?: string; // YYYY-MM-DD — re-run the sweep after this date
  label: string;
}

// ── Source recency (display-only) ────────────────────────────────────────────

export interface SourceMeta {
  url: string;
  title: string;
  published?: string; // raw published_date from Tavily, best-effort
}

// ── Gate (deterministic) ────────────────────────────────────────────────────

export interface GateFinding {
  kind:
    | "unsourced"
    | "unknown_source"
    | "outside_window"
    | "no_developments"
    | "unsupported_figure"
    | "unsupported_name"
    | "misattributed_name"
    | "unsupported_quote"
    | "stale_source";
  /** Briefing field the finding applies to (set for per-field findings). */
  field?: string;
  detail: string;
  urls: string[];
}

export interface GateVerdict {
  pass: boolean;
  score: number; // sourced developments / total developments
  findings: GateFinding[];
  verdictLine: string;
}

// ── Gateway gate (Bifrost plugin, PS-04) ──────────────────────────────────

export interface GroundingVerdict {
  pass: boolean;
  verdict: string; // PASS | REJECT | NO_EVIDENCE | SKIP
  reason?: string;
  citedUrls?: number;
}

// ── Kane CLI verification ─────────────────────────────────────────────────

export interface KaneVerdict {
  status: "passed" | "failed" | "error";
  summary: string;
  oneLiner?: string;
  durationSec: number;
  credits?: number;
  testUrl?: string;
  sessionDir?: string;
  reason?: string;
  /** Result of judging the run's sealed evidence pack against
   *  kane/policy.yaml — Kane certifying its own evidence, not just
   *  pass/fail. Absent when no pack sealed or judging failed. */
  policy?: {
    id: string;
    result: "pass" | "fail" | "errored";
    failedGates: string[];
    warnings: string[];
  };
}

/** The Kane browser-verification record persisted on a finished run.
 *  Written by /api/verify when a verdict lands — the original run carries
 *  its failure, a repaired re-filing carries the pass. sessionDir is
 *  deliberately excluded: it is a host-local path, not evidence. */
export interface StoredKane {
  status: "passed" | "failed" | "error";
  summary: string;
  oneLiner?: string;
  durationSec: number;
  credits?: number;
  testUrl?: string;
  /** Repairs the verify loop needed before this verdict — present only on
   *  the terminal record of a repaired run. */
  repairs?: number;
  policy?: {
    id: string;
    result: "pass" | "fail" | "errored";
    failedGates: string[];
    warnings: string[];
  };
  verifiedAt: number;
}

// ── Live run events (SSE) ─────────────────────────────────────────────────

export type RunEvent =
  | { type: "stage"; agent: string; stage: string; note?: string }
  | { type: "search"; query: string; topic: "news" | "general"; days: number | null; hits: number }
  | { type: "sources"; urls: string[] }
  | { type: "gate"; attempt: number; verdict: GateVerdict }
  | { type: "gatewayGate"; attempt: number; verdict: GroundingVerdict }
  | {
      type: "done";
      runId?: string;
      /** Server wants the client to auto-start Kane verification. */
      autoVerify?: boolean;
      /** Kane is usable for this run (never for private briefs — Kane has
       *  no owner login). */
      canVerify?: boolean;
      /** Trust snapshot computed over the sealed run. */
      trust?: ReturnType<typeof import("./brief-answers").trustSummary>;
      briefing: Briefing;
      uncertain: Development[];
      gate: GateVerdict;
      sources: string[];
      /** Per-source title + published date for recency stamps. */
      sourceMeta: SourceMeta[];
      /** Per-development freshness band + recheck-by date (deterministic). */
      freshness?: DevelopmentFreshness[];
      /** SHA-256 over the canonical finished run (tamper-evident receipt). */
      receipt?: string;
    }
  | { type: "kane"; attempt: number; verdict: KaneVerdict }
  | { type: "verifyDone"; runId: string; verdict: KaneVerdict; repairs: number }
  | { type: "error"; message: string };
