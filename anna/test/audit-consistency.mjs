// Deterministic audit-consistency replay — Anna v0.2.0 review, acceptance
// criteria 01 and 02:
//
//   01 / Replay a seeded brief containing an explicitly rejected financial
//        claim; confirm it is omitted or clearly qualified wherever it appears.
//   02 / Check headline, 60-sec, discussion points, open questions, copy as
//        text, copy talk track and the reopened brief — the caveat must
//        survive copying and reopening.
//
// The seeded run reproduces the reviewer's Monzo scenario end to end through
// the real pipeline: the £500m / £7.5b financing figures exist in one swept
// hit, but the development making the financing claim cites a source that
// does not carry them — so the auditor rejects it, repair demotes it to
// Uncertain, and no trusted surface may repeat the figures unqualified.
//
// Run with: node --test test/audit-consistency.mjs

import { test } from "node:test";
import assert from "node:assert/strict";

import { runBriefing } from "../bundle/brief.js";
import { saveBrief, readLastBrief } from "../bundle/recovery.js";
import { briefAsText, briefAsTalkTrack } from "../bundle/copy.js";
import { consistencyScrub } from "../bundle/gate.js";
import { fakeAnna } from "./fake-anna.js";

const day = (offset) => new Date(Date.now() - offset * 86_400_000).toISOString().slice(0, 10);

const HIT_SAVINGS = {
  title: "Monzo rolls out new savings feature",
  url: "https://news.example.com/monzo-savings",
  snippet: "Monzo launched a new savings feature for UK customers, the company said on Monday.",
  published: day(4),
};
const HIT_ROUNDUP = {
  title: "European fintech funding roundup",
  url: "https://news.example.com/fintech-roundup",
  snippet:
    "Investor interest in European fintech continues. Reports suggest Monzo is exploring a new funding round of up to £500 million at a valuation of up to £7.5 billion, though no confirmation has been issued.",
  published: day(6),
};

const PLAN_JSON = JSON.stringify({
  queries: ["Monzo news", "Monzo funding round", "Monzo product launch"],
  identityQuery: "Monzo",
});

// The model's draft: the financing claim cites the savings source, which
// carries neither figure — exactly the failure the reviewer reproduced.
const DRAFT = {
  masthead: "General briefing — Monzo",
  headline:
    "Monzo is exploring a new funding round of up to £500 million at a valuation of up to £7.5 billion to fuel its European expansion.",
  situation:
    "Monzo continues to expand its UK product suite. The company is reportedly seeking up to £500 million in new financing.",
  keyDevelopments: [
    {
      headline: "Monzo rolls out new savings feature",
      summary: "Monzo launched a new savings feature for UK customers.",
      whyItMatters: "Product expansion shapes the partnership conversation.",
      sourceUrls: [HIT_SAVINGS.url],
      happenedWithinWindow: true,
    },
    {
      headline: "Monzo explores major new financing",
      summary: "Monzo is exploring a new funding round of up to £500 million at a valuation of up to £7.5 billion.",
      whyItMatters: "A raise of this size changes the company's negotiating position.",
      sourceUrls: [HIT_SAVINGS.url],
      happenedWithinWindow: true,
    },
  ],
  discussionPoints: [
    "Ask how the new savings feature is landing with customers.",
    "The £500 million raise signals aggressive expansion plans — probe timing and use of funds.",
  ],
  openQuestions: [
    "What does the savings rollout mean for the roadmap?",
    "How close is the £7.5 billion valuation round to closing?",
  ],
};

const REQ = { subject: "Monzo", meetingAt: "2026-11-30T13:00", kind: "general", notes: "" };

function wiredAnna() {
  return fakeAnna({
    search: (args) => ({
      results: args.query.toLowerCase().includes("funding") ? [HIT_ROUNDUP, HIT_SAVINGS] : [HIT_SAVINGS],
    }),
    llm: (req) => {
      const text = req.messages[0].content.text;
      const isPlan = text.includes('"queries"');
      return {
        content: { type: "text", text: JSON.stringify(isPlan ? JSON.parse(PLAN_JSON) : DRAFT) },
        stopReason: "endTurn",
      };
    },
  });
}

async function seededRun() {
  const anna = wiredAnna();
  const events = [];
  const result = await runBriefing(anna, REQ, (e) => events.push(e));
  return { anna, result, events };
}

const REJECTED = ["500", "7.5"];

function assertProseClean(briefing, label) {
  const prose = [
    briefing.headline,
    briefing.situation,
    ...briefing.discussionPoints,
    ...briefing.openQuestions,
  ].join("\n");
  for (const s of REJECTED) {
    assert.ok(!prose.includes(s), `${label}: prose surface still carries “${s}”:\n${prose}`);
  }
}

test("01 — repair demotes the rejected financing development and strips it from every prose surface", async () => {
  const { result } = await seededRun();

  assert.equal(result.uncertain.length, 1, "the financing claim must land in Uncertain");
  assert.ok(result.uncertain[0].headline.includes("financing"));
  assert.equal(result.briefing.keyDevelopments.length, 1, "the savings development is retained");
  assert.match(result.verdict.verdictLine, /^REPAIRED — /);

  // headline / situation / discussion points / open questions — the fields
  // the 60-second opening and the talk track are built from.
  assertProseClean(result.briefing, "repaired brief");

  // the demoted claim is preserved — flagged — in Uncertain, not erased
  assert.ok(result.uncertain[0].summary.includes("500"), "Uncertain keeps the original claim visible");
});

test("02 — Copy talk track carries no unqualified rejected figure, and the caveat survives copying", async () => {
  const { result } = await seededRun();
  const record = { ...result, request: REQ };
  const talk = briefAsTalkTrack(record);

  const body = talk.split("UNCERTAIN")[0];
  for (const s of REJECTED) {
    assert.ok(!body.includes(s), `talk track body still carries “${s}” unqualified:\n${talk}`);
  }
  assert.match(talk, /^Audit: REPAIRED — /m, "the audit verdict travels with the copy");
  assert.ok(
    talk.includes("UNCERTAIN — treat with caution (could not be source-traced)"),
    "the Uncertain label travels with the copy",
  );
  assert.ok(
    talk.split("UNCERTAIN")[1]?.includes("500"),
    "the rejected claim appears only inside the labelled Uncertain section",
  );
});

test("02 — Copy as text carries the audit frame at the top and the labelled Uncertain section", async () => {
  const { result } = await seededRun();
  const record = { ...result, request: REQ };
  const text = briefAsText(record);

  assert.match(text.split("\n").slice(0, 4).join("\n"), /Audit: REPAIRED — /, "audit frame opens the document");
  const trustedPart = text.split("UNCERTAIN")[0];
  // the opening lines (before the Uncertain section) must not restate the
  // figures outside the strictly factual source list — check the narrative
  // region up to the developments list.
  const opening = trustedPart.split("KEY DEVELOPMENTS")[0];
  for (const s of REJECTED) {
    assert.ok(!opening.includes(s), `full-copy opening still carries “${s}”:\n${opening}`);
  }
  assert.ok(text.includes("UNCERTAIN — treat with caution (could not be source-traced)"));
});

test("02 — the caveat survives save and reopen (Last Brief reads the same audited record)", async () => {
  const { anna, result } = await seededRun();
  const record = { ...result, request: REQ, ts: Date.now() };
  await saveBrief(anna, record);

  const reopened = await readLastBrief(anna);
  assert.ok(reopened, "a saved brief exists");
  assertProseClean(reopened.briefing, "reopened brief");
  assert.equal(reopened.uncertain.length, 1, "Uncertain survives reopening");
  assert.match(reopened.verdict.verdictLine, /^REPAIRED — /, "the audit verdict survives reopening");

  // copies taken from the reopened record are identical to copies from the
  // live record — nothing regenerates or rewrites content on reopen.
  assert.equal(briefAsTalkTrack(reopened), briefAsTalkTrack(record));
  assert.equal(briefAsText(reopened), briefAsText(record));
});

test("contrast — a fully source-traced brief keeps its figures in every surface", async () => {
  const goodDraft = {
    ...DRAFT,
    headline: "Monzo rolls out new savings feature for UK customers",
    situation: "Monzo continues to expand its UK product suite.",
    keyDevelopments: [
      {
        headline: "Monzo explores major new financing",
        summary: "Monzo is exploring a new funding round of up to £500 million at a valuation of up to £7.5 billion.",
        whyItMatters: "A raise of this size changes the company's negotiating position.",
        sourceUrls: [HIT_ROUNDUP.url], // cited correctly — the excerpt carries both figures
        happenedWithinWindow: true,
      },
    ],
    discussionPoints: [
      "The £500 million raise signals aggressive expansion plans — probe timing.",
      "Ask how the savings feature is landing with customers.",
    ],
    openQuestions: [
      "How close is the £7.5 billion valuation round to closing?",
      "What does the savings rollout mean for the roadmap?",
    ],
  };
  const anna = fakeAnna({
    search: () => ({ results: [HIT_ROUNDUP, HIT_SAVINGS] }),
    llm: (req) => {
      const text = req.messages[0].content.text;
      const isPlan = text.includes('"queries"');
      return {
        content: { type: "text", text: JSON.stringify(isPlan ? JSON.parse(PLAN_JSON) : goodDraft) },
        stopReason: "endTurn",
      };
    },
  });
  const result = await runBriefing(anna, REQ, () => {});
  assert.equal(result.uncertain.length, 0, "nothing is demoted when the citation is honest");
  const talk = briefAsTalkTrack({ ...result, request: REQ });
  assert.ok(talk.includes("500"), "traceable figures stay in the talk track");
  assert.ok(!talk.includes("UNCERTAIN —"), "no Uncertain section when nothing was rejected");
});

// ── the legacy-record reopen trap ───────────────────────────────────────
// The reviewer's environment still holds the v0.2.0 Monzo brief in storage,
// and storage persists across version upgrades. Reopening it inside the
// fixed version must not reproduce the original finding: the render choke
// point scrubs any record that predates the v2 schema stamp.

function legacyRecord() {
  // exactly what v0.2.0 persisted: the rejected claim demoted to Uncertain
  // yet repeated unqualified across every prose surface — no version stamp.
  return {
    ts: Date.now(),
    request: REQ,
    verdict: { pass: false, score: 0.67, verdictLine: "REPAIRED — 1 source-traced developments retained; 1 moved to uncertain" },
    sources: [HIT_SAVINGS.url, HIT_ROUNDUP.url],
    briefing: {
      masthead: "General briefing — Monzo",
      headline:
        "Monzo is exploring a new funding round of up to £500 million at a valuation of up to £7.5 billion to fuel its European expansion.",
      situation:
        "Monzo continues to expand its UK product suite. The company is reportedly seeking up to £500 million in new financing.",
      keyDevelopments: [
        {
          headline: "Monzo rolls out new savings feature",
          summary: "Monzo launched a new savings feature for UK customers.",
          whyItMatters: "Product expansion shapes the partnership conversation.",
          sourceUrls: [HIT_SAVINGS.url],
          happenedWithinWindow: true,
        },
      ],
      discussionPoints: [
        "Ask how the new savings feature is landing with customers.",
        "The £500 million raise signals aggressive expansion plans — probe timing and use of funds.",
      ],
      openQuestions: [
        "What does the savings rollout mean for the roadmap?",
        "How close is the £7.5 billion valuation round to closing?",
      ],
    },
    uncertain: [
      {
        headline: "Monzo explores major new financing",
        summary: "Monzo is exploring a new funding round of up to £500 million at a valuation of up to £7.5 billion.",
        whyItMatters: "A raise of this size changes the company's negotiating position.",
        sourceUrls: [HIT_SAVINGS.url],
        happenedWithinWindow: true,
      },
    ],
  };
}

test("02 — a pre-fix (v0.2.0) record reopens consistently: the scrub strips the rejected claim from trusted prose", () => {
  const scrubbed = consistencyScrub(legacyRecord());

  assertProseClean(scrubbed.briefing, "scrubbed legacy brief");
  assert.equal(scrubbed.briefing.headline, "Monzo rolls out new savings feature",
    "the fallback headline is the retained development, not the uncleaned original");
  assert.ok(scrubbed.briefing.discussionPoints.some((p) => p.includes("savings feature")),
    "clean discussion points survive");
  assert.equal(scrubbed.uncertain.length, 1, "the Uncertain section is preserved, not erased");
  assert.ok(scrubbed.uncertain[0].summary.includes("500"), "the demoted claim stays visible inside Uncertain");

  // copies built from the scrubbed record carry the caveat and no unqualified figure
  const talk = briefAsTalkTrack(scrubbed);
  const body = talk.split("UNCERTAIN")[0];
  for (const s of REJECTED) {
    assert.ok(!body.includes(s), `legacy-copy talk track body still carries “${s}”`);
  }
  assert.ok(talk.includes("UNCERTAIN — treat with caution (could not be source-traced)"));

  // the stored record is never mutated — scrubbing is render-time only
  const legacy = legacyRecord();
  consistencyScrub(legacy);
  assert.ok(legacy.briefing.headline.includes("500"), "storage content is untouched by the scrub");
});

test("02 — the scrub never strips a figure shared with a retained development", () => {
  const record = legacyRecord();
  // the savings development legitimately carries the same figure: now the
  // figure is corroborated inside trusted content and must survive.
  record.briefing.keyDevelopments[0].summary =
    "Monzo launched a new savings feature for UK customers alongside its £500 million financing plans.";
  const scrubbed = consistencyScrub(record);
  assert.ok(
    scrubbed.briefing.discussionPoints.some((p) => p.includes("500")),
    "a figure evidenced in trusted content is conserved, not scrubbed",
  );
});

test("02 — a record with no Uncertain items passes through the scrub untouched", () => {
  const record = legacyRecord();
  record.uncertain = [];
  assert.equal(consistencyScrub(record), record, "nothing tainted — same object, zero cost");
});
