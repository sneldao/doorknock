import { askObject } from "./llm";
import { auditBriefing, rejectionReport, repairBriefing, GATE_THRESHOLD } from "./gate";
import {
  buildGroundingPayload,
  groundingHeaders,
  newGroundingRef,
  onGateway,
  readGroundingVerdict,
} from "./grounding";
import { firecrawlEnabled, firecrawlSearch } from "./firecrawl";
import { freshnessForBriefing } from "./freshness";
import { runReceipt } from "./receipt";
import { dedupedHits, EXCERPT_CHARS, runSearchRounds, transcriptUrls } from "./tavily";
import {
  BriefRequestSchema,
  BriefingSchema,
  QueryPlanSchema,
  SynthesisSchema,
  type BriefRequest,
  type Briefing,
  type Development,
  type DevelopmentFreshness,
  type GateVerdict,
  type RunEvent,
  type SearchRound,
  type WebHit,
  type SourceMeta,
} from "./types";

const KIND_LABEL: Record<string, string> = {
  sales: "a sales call",
  partnership: "a partnership discussion",
  investor: "an investor meeting",
  bizdev: "a business development conversation",
  general: "a general meeting",
};

// Meeting-kind playbooks: how discussion points, open questions and the talk
// track should lean for each kind of meeting. Prompt-only — no new agents.
const KIND_PLAYBOOK: Record<string, string> = {
  sales:
    "Sales call: discussionPoints should probe budget, authority, need and timeline; openQuestions should surface the buying process and competing options; the talkTrack opens with the customer's most legible recent win.",
  partnership:
    "Partnership discussion: discussionPoints should probe strategic fit, joint value and each side's contribution; openQuestions should surface decision-makers, success metrics and what a pilot looks like; the talkTrack opens by naming why now is the moment to partner.",
  investor:
    "Investor meeting: discussionPoints should probe traction, moat and use of funds; openQuestions should surface valuation expectations, timeline and what could kill the deal; the talkTrack opens with the single strongest proof point.",
  bizdev:
    "Business development conversation: discussionPoints should probe shared customers, channels and commercial shape; openQuestions should surface who decides, what good looks like in 90 days, and blockers; the talkTrack opens with the overlap both sides already have.",
  general:
    "General meeting: discussionPoints should establish context and mutual interest; openQuestions should surface goals and next steps; the talkTrack opens with the most newsworthy recent development.",
};

const AGENTS = {
  scout: "SCOUT",
  clerk: "CLERK",
  scribe: "SCRIBE",
  auditor: "AUDITOR",
} as const;

function hitList(rounds: SearchRound[]): string {
  return rounds
    .flatMap((r) =>
      r.hits.map(
        (h) =>
          `- [${r.topic}${r.days ? ` · ≤${r.days}d` : ""}] ${h.title}\n  ${h.url}${h.published ? `\n  published: ${h.published}` : ""}\n  ${h.snippet.slice(0, EXCERPT_CHARS)}`,
      ),
    )
    .join("\n");
}

/** "2026-11-17T20:27" -> "17 November 2026, 20:27" for the prompt;
    unparseable values pass through unchanged. */
export function formatMeetingAt(meetingAt: string): string {
  const d = new Date(meetingAt);
  if (Number.isNaN(d.getTime())) return meetingAt;
  const months = ["January","February","March","April","May","June","July","August","September","October","November","December"];
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}, ${hh}:${mm}`;
}

export interface RunResult {
  request: BriefRequest;
  briefing: Briefing;
  uncertain: Development[];
  gate: GateVerdict;
  sources: string[];
  sourceMeta: SourceMeta[];
  /** Deterministic freshness band + recheck-by date per development. */
  freshness: DevelopmentFreshness[];
  /** SHA-256 tamper-evident receipt over the canonical finished run. */
  receipt: string;
  rounds: SearchRound[];
  context: string;
  today: string;
}

/** Collapse the sweep transcript to one row per URL for recency stamps. */
function buildSourceMeta(rounds: SearchRound[]): SourceMeta[] {
  const seen = new Set<string>();
  const meta: SourceMeta[] = [];
  for (const r of rounds) {
    for (const h of r.hits) {
      const key = h.url.trim().toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      meta.push({ url: h.url, title: h.title, ...(h.published ? { published: h.published } : {}) });
    }
  }
  return meta;
}

export async function runBriefing(
  raw: unknown,
  emit: (event: RunEvent) => void,
  onResult?: (result: RunResult) => void,
): Promise<void> {
  const parsed = BriefRequestSchema.safeParse(raw);
  if (!parsed.success) {
    emit({ type: "error", message: "Invalid brief request" });
    return;
  }
  const req: BriefRequest = parsed.data;
  const meetingLabel = KIND_LABEL[req.kind] ?? "a meeting";
  // Figures the operator supplied (subject, meeting time, notes) and today's
  // date are legitimate in the brief — the gate allows them verbatim.
  // both forms of the meeting time so either passes the figure rule
  const context = `${req.subject} ${req.meetingAt} ${formatMeetingAt(req.meetingAt)} ${req.notes} ${new Date().toISOString().slice(0, 10)}`;
  const today = new Date().toISOString().slice(0, 10);

  // ── 1. SCOUT plans the sweep ───────────────────────────────────────────────
  emit({ type: "stage", agent: AGENTS.scout, stage: "planning", note: `Deriving queries for ${meetingLabel}` });

  const plan = await askObject(
    QueryPlanSchema,
    [
      `Today's date is ${new Date().toISOString().slice(0, 10)}.`,
      `You are preparing research for ${meetingLabel} with "${req.subject}"${req.notes ? ` (context: ${req.notes})` : ""}, scheduled for ${formatMeetingAt(req.meetingAt)}.`,
      `Plan a web-search sweep covering the preceding 30 days: news, launches, hires, leadership changes, funding, partnerships, legal or regulatory developments — anything that would change what matters in this meeting.`,
      `Return 3-6 news queries, each a focused web-search phrase (not a question). Include the subject's name in each.`,
      `Also return exactly one evergreen "identityQuery" that establishes who or what the subject is (no recency intent).`,
    ].join("\n"),
  );

  const queries = [
    { query: plan.identityQuery, topic: "general" as const, days: null },
    ...plan.queries.map((q) => ({ query: q, topic: "news" as const, days: 30 })),
  ];

  // ── 2. SCOUT runs the Tavily sweep ─────────────────────────────────────────
  emit({ type: "stage", agent: AGENTS.scout, stage: "sweeping", note: `${queries.length} queries · Tavily · 30-day news window` });

  const rounds = await runSearchRounds(queries, (r) => {
    emit({ type: "search", query: r.query, topic: r.topic, days: r.days, hits: r.hits.length });
  });

  // Firecrawl (BuildBreak partner) — one additive web+news round when a
  // key is configured. Same sealed transcript, same auditor; a failure
  // here degrades to Tavily-only, never kills the sweep.
  if (firecrawlEnabled()) {
    const fcQuery = `${req.subject} news`;
    let fcHits: WebHit[] = [];
    try {
      fcHits = await firecrawlSearch(fcQuery, { limit: 5, days: 30 });
    } catch (err) {
      console.warn("firecrawl round failed:", err instanceof Error ? err.message : err);
    }
    const fcRound: SearchRound = { query: fcQuery, topic: "news", days: 30, hits: fcHits };
    rounds.push(fcRound);
    emit({ type: "search", query: `${fcQuery} (Firecrawl)`, topic: "news", days: 30, hits: fcHits.length });
  }

  const hits = dedupedHits(rounds);
  const urls = transcriptUrls(rounds);
  emit({ type: "sources", urls: [...urls] });

  if (hits.length === 0) {
    emit({ type: "error", message: "The sweep returned nothing — check the subject spelling or Tavily key." });
    return;
  }

  // Seal the transcript into the Scribe's requests for the gateway's
  // grounding-gate plugin (PS-04). The evidence rides inside the chat body
  // itself — transport hooks only run on inference routes — so every draft
  // call carries the same sealed set. Off the Bifrost path: skipped quietly.
  const groundingRef = onGateway() ? newGroundingRef() : null;
  const groundingPayload = groundingRef ? buildGroundingPayload(groundingRef, hits, context) : null;
  if (groundingPayload) {
    emit({
      type: "stage",
      agent: AGENTS.auditor,
      stage: "sealed",
      note: `transcript sealed into Scribe requests — grounding-gate ref ${groundingRef}`,
    });
  }

  // ── 3. CLERK clusters the transcript ───────────────────────────────────────
  emit({ type: "stage", agent: AGENTS.clerk, stage: "synthesising", note: `${hits.length} sources · clustering into developments` });

  const synthesis = await askObject(
    SynthesisSchema,
    [
      `Today's date is ${new Date().toISOString().slice(0, 10)}.`,
      `Research transcript for "${req.subject}", gathered for ${meetingLabel}:`,
      ``,
      hitList(rounds),
      ``,
      `Cluster these hits into distinct developments from the LAST 30 DAYS (launches, hires, funding, partnerships, notable news).`,
      `Rules:`,
      `- Every development MUST cite 1-6 sourceUrls copied EXACTLY from the transcript above. Never invent or modify a URL.`,
      `- Every development MUST carry evidenceQuote: one sentence copied WORD-FOR-WORD from the title or snippet of a cited source (max 320 chars). The auditor rejects any quote that is not verbatim in a cited excerpt — paraphrases fail.`,
      `- If a hit is relevant background but older than ~30 days, fold it into "context" instead — and never mark such an item happenedWithinWindow.`,
      `- Set happenedWithinWindow true only if the sources support that the development occurred in the last 30 days.`,
      `- "context" is one steady-state paragraph on the subject (who they are, what the company does) — no claims of recent change.`,
      `- Prefer fewer, well-supported developments over many weak ones.`,
    ].join("\n"),
  );

  // ── 4. SCRIBE drafts, AUDITOR gates ─────────────────────────────────────────
  const basePrompt = [
    `Today's date is ${new Date().toISOString().slice(0, 10)}.`,
    `You are writing a one-page pre-meeting briefing for ${meetingLabel} with "${req.subject}", scheduled for ${formatMeetingAt(req.meetingAt)}.${req.notes ? ` Operator context: ${req.notes}.` : ""}`,
    ``,
    `The research crew established these developments (each with verified source URLs):`,
    JSON.stringify(synthesis.developments, null, 2),
    ``,
    `Background: ${synthesis.context}`,
    ``,
    `Write the briefing. Rules:`,
    `- keyDevelopments: at most 6 — re-craft the developments above for the meeting at hand; copy each sourceUrls array EXACTLY as given — do not add, remove, or edit any URL.`,
    `- Copy each development's evidenceQuote EXACTLY as given — word-for-word from the cited excerpt. Never paraphrase a quote; the auditor rejects non-verbatim quotes.`,
    `- Only developments with happenedWithinWindow=true belong in keyDevelopments.`,
    `- masthead: a short field-tag for the top of the brief (e.g. "Partnership briefing — <subject>").`,
    `- headline: the single most meeting-relevant line, one sentence.`,
    `- situation: two-to-four sentences situating the reader.`,
    `- discussionPoints: 2-6 concrete talking points for the meeting.`,
    `- tldr: two-to-three sentences, 60-second read — the headline plus what changed and what to do about it.`,
    `- talkTrack: 2-5 short spoken lines — what to actually say in the first minute, in plain speech, each under ~25 words.`,
    `- ${KIND_PLAYBOOK[req.kind] ?? KIND_PLAYBOOK.general}`,
    `- Use no number, amount, percentage or date that is not in the developments, the background, or the meeting details above — the auditor rejects unsupported figures.`,
    `- Preserve the exact metric wording from the source — its noun, unit, period and qualifiers: if the source says orders, write orders, not sales; if it says weekly, do not write monthly.`,
    `- Name no person, company or product that is not in the developments, the background, or the meeting details above.`,
    `- Do not restate today's date or the meeting time in the brief — the reader knows them.`,
    `- livingLayout: order the interactive tools for this meeting. Include EvidenceRail and SourceLens; also choose either or both of QuestionDeck (unresolved questions) and AgendaPreview (timed agenda). Put the most useful first. Only use these component names, once each. Never put claims, instructions or URLs here.`,
    `- tablePlan (optional): only when two distinct retained developments invite a useful comparison, choose their zero-based keyDevelopments indexes left and right, a zero-based openQuestions index question that probes their difference, and the initial interactive tool: scope for feasibility, budget for cost or blocker for dependencies. Omit if the sources are not comparable. Do not assume the two accounts conflict.`,
    `- openQuestions: 2-6 questions the reader should ask or resolve before walking in.`,
  ].join("\n");

  let briefing: Briefing | null = null;
  let verdict: GateVerdict | null = null;
  let uncertain: Development[] = [];

  const maxAttempts = 2;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    emit({ type: "stage", agent: AGENTS.scribe, stage: "drafting", note: attempt === 1 ? "First draft" : "Redraft after auditor rejection" });
    briefing = await askObject(
      BriefingSchema,
      attempt === 1 ? basePrompt : `${basePrompt}\n\n${rejectionReport(verdict!)}`,
      {
        headers: groundingHeaders(groundingPayload ? groundingRef : null),
        providerOptions: groundingPayload ? { bifrost: { grounding: groundingPayload } } : undefined,
        onResponseHeaders: (h) => {
          const gv = readGroundingVerdict(h);
          if (gv) emit({ type: "gatewayGate", attempt, verdict: gv });
        },
      },
    );
    verdict = auditBriefing(briefing, rounds, context, today);
    emit({ type: "gate", attempt, verdict });
    if (verdict.pass) break;
  }

  if (verdict && briefing && !verdict.pass) {
    emit({ type: "stage", agent: AGENTS.auditor, stage: "repairing", note: "Stripping untraceable claims to the uncertain section" });
    const repaired = repairBriefing(briefing, rounds, context, today);
    briefing = repaired.briefing;
    uncertain = repaired.uncertain;
    verdict = { ...verdict, verdictLine: `REPAIRED — ${briefing.keyDevelopments.length} source-traced developments retained; ${uncertain.length} moved to uncertain` };
    if (briefing.keyDevelopments.length === 0) {
      emit({ type: "error", message: "No development could be source-traced — the sweep found nothing recent for this subject." });
      return;
    }
  }

  if (!briefing || !verdict) {
    emit({ type: "error", message: "The crew could not produce a brief." });
    return;
  }

  const briefingWithRepair: Briefing & { uncertain?: Development[]; gate?: GateVerdict } = {
    ...briefing,
    ...(uncertain.length ? { uncertain } : {}),
  };

  const sourceMeta = buildSourceMeta(rounds);
  const publishedByUrl = new Map(sourceMeta.map((m) => [m.url.trim().toLowerCase(), m.published]));
  const freshness = freshnessForBriefing(
    [...briefingWithRepair.keyDevelopments, ...uncertain],
    publishedByUrl,
    today,
  );
  const receipt = runReceipt({
    briefing: briefingWithRepair,
    uncertain,
    gate: verdict.verdictLine,
    sources: [...transcriptUrls(rounds)],
    sourceMeta,
    today,
  });

  onResult?.({
    request: req,
    briefing: briefingWithRepair as Briefing,
    uncertain,
    gate: verdict,
    sources: [...transcriptUrls(rounds)],
    sourceMeta,
    freshness,
    receipt,
    rounds,
    context,
    today,
  });

  emit({
    type: "done",
    briefing: briefingWithRepair as Briefing,
    uncertain,
    gate: verdict,
    sources: [...transcriptUrls(rounds)],
    sourceMeta,
    freshness,
    receipt,
  });
}

export { GATE_THRESHOLD };
