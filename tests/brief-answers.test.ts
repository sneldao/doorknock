import { describe, expect, test } from "bun:test";
import { answerBrief, trustSummary, type BriefSnapshot } from "@/lib/brief-answers";
import { runReceipt } from "@/lib/receipt";
import { sampleBrief } from "@/lib/sample-brief";
import type { Briefing, Development } from "@/lib/types";

const d1: Development = {
  headline: "AWS expands Bedrock guardrails for enterprise customers",
  summary: "AWS added new Bedrock guardrail controls aimed at regulated enterprise deployments.",
  whyItMatters: "It gives the account a concrete compliance story to anchor the meeting on.",
  sourceUrls: ["https://a.example/aws-1", "https://b.example/aws-2", "https://unsealed.example/x"],
  happenedWithinWindow: true,
  evidenceQuote: "AWS added new Bedrock guardrail controls.",
};
const d2: Development = {
  headline: "Pilot program launches for beta customers",
  summary: "The vendor opened a two-week pilot program for beta customers last quarter.",
  whyItMatters: "A pilot is the natural next step for the account.",
  sourceUrls: ["https://c.example/pilot", "ftp://x.example/old"],
  happenedWithinWindow: false,
};
const u1: Development = {
  headline: "Rumored pricing change not confirmed",
  summary: "A blog suggested pricing may change, but no primary source confirms it.",
  whyItMatters: "Could affect negotiation posture if true.",
  sourceUrls: ["https://evil.example/uncited"],
  happenedWithinWindow: true,
};

const briefing: Briefing = {
  masthead: "Sales briefing — Acme",
  headline: "AWS guardrails and a live pilot set up a compliance-led conversation",
  situation:
    "Acme ships enterprise software. Recent AWS guardrail controls and an open pilot program give the meeting a compliance-led frame.",
  tldr: "Acme has new AWS guardrail controls and an open pilot program. Lead with compliance, propose the pilot.",
  talkTrack: ["Open with the AWS guardrail news.", "Mention the pilot timeline."],
  keyDevelopments: [d1, d2],
  discussionPoints: ["Anchor on the AWS guardrails launch.", "Propose a two-week pilot."],
  openQuestions: ["How does the pilot measure success?", "What timeline works for rollout?"],
};

const sources = [
  "https://a.example/aws-1",
  "https://b.example/aws-2",
  "https://c.example/pilot",
  "ftp://x.example/old",
];
const sourceMeta = [
  { url: "https://a.example/aws-1", title: "AWS post", published: "2026-11-20" },
  { url: "https://b.example/aws-2", title: "AWS follow-up", published: "2026-11-21" },
  { url: "https://c.example/pilot", title: "Pilot news", published: "2026-08-01" },
];
const gate = {
  pass: true,
  score: 1,
  findings: [],
  verdictLine: "PASS — 2/2 developments source-traced (grounding 100%)",
};
const today = "2026-11-30";

// Receipt over the clean fixture — pass this to simulate post-sealing edits.
const BASE_RECEIPT = runReceipt({
  briefing,
  uncertain: [u1],
  gate: gate.verdictLine,
  sources,
  sourceMeta,
  today,
});

function makeRun(overrides: Partial<BriefSnapshot> = {}): BriefSnapshot {
  const base = {
    briefing,
    uncertain: [u1],
    gate,
    sources,
    sourceMeta,
    freshness: [
      { headline: d1.headline, band: "fresh" as const, recheckBy: "2026-12-20", label: "fresh" },
      { headline: d2.headline, band: "stale" as const, recheckBy: "2026-09-01", label: "stale" },
      { headline: "ghost row from a dropped item", band: "fresh" as const, label: "fresh" },
    ],
    today,
  };
  const run = { ...base, ...overrides };
  if (!("receipt" in overrides)) {
    // Receipt sealed over the run as stored — tampering tests pass
    // BASE_RECEIPT explicitly to keep the stale seal.
    run.receipt = runReceipt({
      briefing: run.briefing,
      uncertain: run.uncertain,
      gate: run.gate.verdictLine,
      sources: run.sources,
      sourceMeta: run.sourceMeta,
      today: run.today,
    });
  }
  return run as BriefSnapshot;
}

const sealedSet = (run: BriefSnapshot) => new Set(run.sources);

describe("trustSummary", () => {
  test("clean run: match, counts, earliest recheck, retained-only freshness", () => {
    const t = trustSummary(makeRun());
    expect(t.receiptStatus).toBe("match");
    expect(t.auditPass).toBe(true);
    expect(t.sourceCount).toBe(4);
    // 3 sealed http(s) URLs cited by retained developments; the ftp link is
    // sealed but never handable out, and the unsealed URL is excluded.
    expect(t.citedSourceCount).toBe(3);
    expect(t.developmentCount).toBe(2);
    expect(t.uncertainCount).toBe(1);
    expect(t.freshnessBands).toEqual({ fresh: 1, aging: 0, stale: 1, undated: 0 });
    expect(t.recheckBy).toBe("2026-09-01");
    expect(t.warnings.join(" ")).toMatch(/uncertain/i);
  });

  test("missing receipt is reported, not invented", () => {
    const t = trustSummary(makeRun({ receipt: undefined }));
    expect(t.receiptStatus).toBe("unavailable");
    expect(t.warnings.join(" ")).toMatch(/receipt/i);
  });

  test("mutated contents mismatch the sealed receipt", () => {
    const tampered = { ...briefing, headline: "Edited after sealing" };
    const t = trustSummary(makeRun({ briefing: tampered, receipt: BASE_RECEIPT }));
    expect(t.receiptStatus).toBe("mismatch");
  });

  test("failed audit surfaces warnings including repair caveat", () => {
    const bad = {
      ...gate,
      pass: false,
      score: 0.5,
      findings: [{ kind: "unsourced" as const, detail: "no source", urls: [] }],
      verdictLine: "FAIL — 1/2 developments source-traced",
    };
    const t = trustSummary(makeRun({ gate: bad }));
    expect(t.auditPass).toBe(false);
    expect(t.findingCount).toBe(1);
    expect(t.warnings.join(" ")).toMatch(/did not pass/i);
  });
});

describe("answerBrief", () => {
  const run = makeRun();

  test("summary returns the stored 60-second read", () => {
    const a = answerBrief(run, "Give me the 60-second summary");
    expect(a.intent).toBe("summary");
    expect(a.items[0].text).toBe(briefing.tldr);
  });

  test("summary falls back to situation when no tldr", () => {
    const noTldr = { ...briefing, tldr: undefined };
    const a = answerBrief(makeRun({ briefing: noTldr }), "recap please");
    expect(a.items[0].text).toBe(briefing.situation);
    expect(a.title).toMatch(/situation/i);
  });

  test("opening returns the talk track", () => {
    const a = answerBrief(run, "What should I say first?");
    expect(a.intent).toBe("opening");
    expect(a.items.map((i) => i.text)).toEqual(briefing.talkTrack);
  });

  test("opening falls back to discussion points without a talk track", () => {
    const noTrack = { ...briefing, talkTrack: undefined };
    const a = answerBrief(makeRun({ briefing: noTrack }), "opening line?");
    expect(a.items.map((i) => i.text)).toEqual(briefing.discussionPoints);
    expect(a.items.every((i) => i.section === "discussion")).toBe(true);
    expect(a.title).toMatch(/discussion points/i);
  });

  test("questions filter by topic", () => {
    const a = answerBrief(run, "What should I ask about the pilot?");
    expect(a.intent).toBe("questions");
    expect(a.items.length).toBeGreaterThan(0);
    for (const i of a.items) expect(i.text.toLowerCase()).toContain("pilot");
  });

  test("risks returns uncertain items clearly marked, without citations", () => {
    const a = answerBrief(run, "What's uncertain or risky?");
    expect(a.intent).toBe("risks");
    expect(a.items).toHaveLength(1);
    expect(a.items[0].section).toBe("uncertain");
    expect(a.items[0].text).toMatch(/^Uncertain:/);
    expect(a.items[0].citations).toBeUndefined();
  });

  test("no flagged items is not reported as no risk", () => {
    const a = answerBrief(makeRun({ uncertain: [] }), "any risks?");
    expect(a.items).toEqual([]);
    expect(a.title).toMatch(/not a guarantee/i);
  });

  test("developments filter by topic word", () => {
    const a = answerBrief(run, "What changed at AWS?");
    expect(a.intent).toBe("developments");
    expect(a.items).toHaveLength(1);
    expect(a.items[0].text).toContain("AWS expands Bedrock");
  });

  test("unknown topic returns empty instead of dumping items", () => {
    const a = answerBrief(run, "What changed at Zebra Corp?");
    expect(a.items).toEqual([]);
    expect(a.title).toMatch(/zebra/i);
  });

  test("evidence for development 2 cites only sealed http(s) sources", () => {
    const a = answerBrief(run, "which sources support development 2?");
    expect(a.intent).toBe("evidence");
    expect(a.items).toHaveLength(1);
    const cites = a.items[0].citations!;
    expect(cites.map((c) => c.url)).toEqual(["https://c.example/pilot"]);
    for (const c of cites) {
      expect(c.url).toMatch(/^https?:/);
      expect(sealedSet(run).has(c.url)).toBe(true);
    }
    expect(cites[0].title).toBe("Pilot news");
    expect(cites[0].published).toBe("2026-08-01");
  });

  test("evidence never leaks unsealed, non-http or uncertain URLs", () => {
    const a = answerBrief(run, "show evidence for AWS");
    const all = a.items.flatMap((i) => i.citations ?? []).map((c) => c.url);
    expect(all).not.toContain("https://unsealed.example/x");
    expect(all).not.toContain("https://evil.example/uncited");
    expect(all).not.toContain("ftp://x.example/old");
  });

  test("out-of-range ordinal is reported, not clamped", () => {
    const a = answerBrief(run, "which sources support development 9?");
    expect(a.items).toEqual([]);
    expect(a.title).toMatch(/development 9/i);
  });

  test("audit/receipt questions report status", () => {
    const a = answerBrief(run, "did the audit pass and is the receipt valid?");
    expect(a.intent).toBe("evidence");
    expect(a.items[0].text).toMatch(/Receipt: match/);
    expect(a.items[0].text).toMatch(/PASS/);
  });

  test("mismatched receipt refuses content but still reports audit status", () => {
    const tampered = makeRun({
      briefing: { ...briefing, headline: "Edited after sealing" },
      receipt: BASE_RECEIPT,
    });
    const a = answerBrief(tampered, "what's the summary?");
    expect(a.items).toEqual([]);
    expect(a.title).toMatch(/receipt/i);
    const audit = answerBrief(tampered, "audit status?");
    expect(audit.items[0].text).toMatch(/Receipt: mismatch/);
    const ev = answerBrief(tampered, "evidence for development 1");
    expect(ev.items).toEqual([]);
    expect(ev.title).toMatch(/receipt/i);
  });

  test("unsupported intent answers nothing and says so", () => {
    const a = answerBrief(run, "what's the weather like?");
    expect(a.intent).toBe("unsupported");
    expect(a.items).toEqual([]);
    expect(a.title.length).toBeGreaterThan(10);
  });

  test("phrasing variants resolve without filler-word topics", () => {
    expect(answerBrief(run, "show me the sources").intent).toBe("evidence");
    expect(answerBrief(run, "show me the evidence behind this").items.length).toBeGreaterThan(0);
    expect(answerBrief(run, "what evidence do we have?").items.length).toBeGreaterThan(0);
    expect(answerBrief(run, "what are the open questions?").items.length).toBeGreaterThan(0);
    // "least certain" is a risk question — returns the flagged item, not developments
    const least = answerBrief(run, "Which developments are least certain?");
    expect(least.intent).toBe("risks");
    expect(least.items).toHaveLength(1);
    expect(least.items[0].section).toBe("uncertain");
    expect(answerBrief(run, "any uncertainties?").items).toHaveLength(1);
    expect(answerBrief(run, "what are the main risks?").items).toHaveLength(1);
    expect(answerBrief(run, "what should I say first?").intent).toBe("opening");
    expect(answerBrief(run, "give me an opener").items.length).toBeGreaterThan(0);
    const link = answerBrief(run, "send me the link");
    expect(link.items.length).toBeGreaterThan(0);
    expect(link.items.some((i) => i.citations && i.citations.length > 0)).toBe(true);
    expect(answerBrief(run, "worried about anything?").items).toHaveLength(1);
    expect(answerBrief(run, "lead with what?").intent).toBe("opening");
    expect(answerBrief(run, "talktrack?").intent).toBe("opening");
    expect(answerBrief(run, "send me the link").intent).toBe("evidence");
    expect(answerBrief(run, "any caveats or concerns?").intent).toBe("risks");
    expect(answerBrief(run, "what could go wrong?").intent).toBe("risks");
    expect(answerBrief(run, "worried about anything?").intent).toBe("risks");
    expect(answerBrief(run, "opening lines").intent).toBe("opening");
    expect(answerBrief(run, "how should I open?").intent).toBe("opening");
    expect(answerBrief(run, "what should I ask them?").intent).toBe("questions");
    expect(answerBrief(run, "what’s new?").intent).toBe("developments"); // curly apostrophe
  });

  test("items without sealed http(s) citations are not evidence", () => {
    const weak = { ...briefing, keyDevelopments: [{ ...d1, sourceUrls: ["https://gone.example/x"] }] };
    const a = answerBrief(makeRun({ briefing: weak }), "show me the evidence");
    expect(a.items).toEqual([]);
    expect(a.title).toMatch(/no sealed evidence/i);
  });

  test("uncited quotes are never emitted", () => {
    const weak = {
      ...briefing,
      keyDevelopments: [{ ...d1, sourceUrls: ["https://gone.example/x"], evidenceQuote: "Quoted claim." }],
    };
    const a = answerBrief(makeRun({ briefing: weak }), "what changed?");
    expect(a.items[0].quote).toBeUndefined();
  });

  test("refusal title never echoes the untrusted verdict", () => {
    const tampered = makeRun({
      briefing: { ...briefing, headline: "Edited after sealing" },
      receipt: BASE_RECEIPT,
    });
    const a = answerBrief(tampered, "summary");
    expect(a.title).not.toContain("PASS");
  });
});

describe("sampleBrief (tracked artifact)", () => {
  test("genuine AWS question hits stored developments with sealed citations", () => {
    const a = answerBrief(sampleBrief, "What changed at AWS?");
    expect(a.intent).toBe("developments");
    expect(a.items.length).toBeGreaterThanOrEqual(2);
    for (const i of a.items) {
      for (const c of i.citations ?? []) {
        expect(c.url).toMatch(/^https?:/);
        expect(sampleBrief.sources).toContain(c.url);
      }
    }
  });

  test("no receipt is invented for the artifact", () => {
    expect(trustSummary(sampleBrief).receiptStatus).toBe("unavailable");
    expect(trustSummary(sampleBrief).freshnessBands.fresh + trustSummary(sampleBrief).freshnessBands.aging +
      trustSummary(sampleBrief).freshnessBands.stale + trustSummary(sampleBrief).freshnessBands.undated)
      .toBe(sampleBrief.briefing.keyDevelopments.length);
  });
});
