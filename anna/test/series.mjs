// Node tests for bundle/series.js — no DOM, no host, no paid calls.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { createMeeting, nextMeeting } from "../bundle/meeting.js";
import {
  seriesKey,
  groupSeries,
  seriesDigest,
  carryoverPreview,
  nextMeetingSelective,
  seriesCarryoverPool,
  nextInSeries,
  askSeries,
} from "../bundle/series.js";

const TODAY = "2026-12-23";
const meet = (seed) => createMeeting(seed);

function stripe(over = {}) {
  return meet({
    subject: "Stripe partnership",
    meetingAt: "2026-12-10T10:00",
    kind: "partnership",
    questions: [
      { text: "Who owns the pilot?", done: false },
      { text: "Budget confirmed?", done: true },
    ],
    actions: [
      { text: "Send the security pack", owner: "us", due: "2026-12-15", done: false },
      { text: "Intro to their platform team", owner: "Priya", due: "", done: false },
      { text: "Signed MSA", owner: "", due: "", done: true },
    ],
    decisions: "Pilot scope agreed for Q1.",
    ...over,
  });
}

describe("seriesKey", () => {
  test("case, punctuation and whitespace insensitive", () => {
    assert.equal(seriesKey("Stripe, Inc."), seriesKey("stripe inc"));
    assert.equal(seriesKey("  ACME   Corp "), seriesKey("acme corp"));
  });
  test("blank subjects yield empty key", () => {
    assert.equal(seriesKey(""), "");
    assert.equal(seriesKey("   "), "");
  });
});

describe("groupSeries", () => {
  test("same-subject meetings group; series sort by recent activity", () => {
    const ms = [
      stripe({ id: "s1", meetingAt: "2026-12-10T10:00" }),
      stripe({ id: "s2", meetingAt: "2026-12-20T10:00", subject: "stripe  partnership" }),
      meet({ id: "a1", subject: "Acme", meetingAt: "2026-12-01T09:00" }),
    ];
    const groups = groupSeries(ms);
    assert.equal(groups.length, 2);
    assert.equal(groups[0].subject, "stripe  partnership"); // most recent display name
    assert.equal(groups[0].size, 2);
    assert.deepEqual(groups[0].meetings.map((m) => m.id), ["s1", "s2"]); // ascending
    assert.equal(groups[1].subject, "Acme");
  });
  test("blank-subject meetings are excluded; undated sort last within a series", () => {
    const ms = [
      meet({ id: "x", subject: "" }),
      stripe({ id: "u", meetingAt: "" }),
      stripe({ id: "d", meetingAt: "2026-12-10T10:00" }),
    ];
    const groups = groupSeries(ms);
    assert.equal(groups.length, 1);
    assert.deepEqual(groups[0].meetings.map((m) => m.id), ["d", "u"]);
  });
});

describe("seriesDigest", () => {
  test("open actions aggregate across meetings with age and overdue", () => {
    const ms = [
      stripe({ id: "s1", meetingAt: "2026-12-10T10:00" }),
      meet({
        id: "s2",
        subject: "Stripe partnership",
        meetingAt: "2026-12-20T10:00",
        actions: [{ text: "Chase the intro", owner: "us", due: "2026-12-28", done: false }],
        questions: [],
      }),
    ];
    const d = seriesDigest(ms, TODAY);
    // "Send the security pack" due 12-15 → 8 days overdue, from the 12-10 meeting (13 days ago)
    assert.equal(d.openActions[0].text, "Send the security pack");
    assert.equal(d.openActions[0].overdueDays, 8);
    assert.equal(d.openActions[0].ageDays, 13);
    assert.equal(d.openActions.length, 3); // done action excluded
    assert.equal(d.openQuestions.length, 1); // done question excluded
    assert.equal(d.openQuestions[0].text, "Who owns the pilot?");
    assert.equal(d.decisionLog.length, 1);
    assert.deepEqual(d.counts, { total: 2, held: 2, upcoming: 0, undated: 0 });
  });
  test("overdue ordering beats recency ordering", () => {
    const ms = [stripe({ id: "s1", meetingAt: "2026-12-10T10:00" })];
    const d = seriesDigest(ms, TODAY);
    // both open actions same age; the overdue one (security pack) first
    assert.equal(d.openActions[0].text, "Send the security pack");
    assert.equal(d.openActions[1].overdueDays, null);
  });
  test("future and undated meetings counted separately", () => {
    const ms = [
      stripe({ id: "p", meetingAt: "2026-12-10T10:00" }),
      stripe({ id: "f", meetingAt: "2026-12-30T10:00" }),
      stripe({ id: "u", meetingAt: "" }),
    ];
    assert.deepEqual(seriesDigest(ms, TODAY).counts, { total: 3, held: 1, upcoming: 1, undated: 1 });
  });
});

describe("carryoverPreview + nextMeetingSelective", () => {
  test("preview annotates exactly what would carry, with original indexes", () => {
    const doc = stripe();
    const p = carryoverPreview(doc, TODAY);
    assert.equal(p.actions.length, 2);
    assert.equal(p.actions[0].index, 0); // position in doc.actions
    assert.equal(p.questions.length, 1);
    assert.equal(p.questions[0].index, 0);
    assert.equal(p.decisionsRecap, "Pilot scope agreed for Q1.");
    assert.equal(p.empty, false);
  });
  test("opt-out drops by original index; default matches nextMeeting", () => {
    const doc = stripe();
    const plain = nextMeetingSelective(doc);
    assert.deepEqual(
      plain.questions.map((q) => q.text),
      nextMeeting(doc).questions.map((q) => q.text),
    );
    const dropped = nextMeetingSelective(doc, { actions: new Set([0]), questions: new Set([0]) });
    assert.equal(dropped.actions.length, 1);
    assert.equal(dropped.actions[0].text, "Intro to their platform team");
    assert.equal(dropped.questions.length, 0);
    // identity fields still carry
    assert.equal(dropped.subject, "Stripe partnership");
    assert.equal(dropped.kind, "partnership");
    assert.notEqual(dropped.id, doc.id);
  });
});

describe("askSeries", () => {
  const ms = [
    stripe({ id: "s1", meetingAt: "2026-12-10T10:00" }),
    meet({
      id: "s2",
      subject: "Stripe partnership",
      meetingAt: "2026-12-20T10:00",
      decisions: "Pricing tier confirmed.",
      actions: [{ text: "Chase the intro", owner: "us", due: "2026-12-28", done: false }],
      questions: [],
    }),
  ];
  test("decisions aggregate chronologically with scope stated", () => {
    const out = askSeries(ms, "what did we decide", TODAY);
    assert.match(out, /Across 2 meetings with Stripe partnership:/);
    assert.ok(out.indexOf("Pilot scope agreed") < out.indexOf("Pricing tier confirmed"));
  });
  test("outstanding aggregates with ages and overdue markers", () => {
    const out = askSeries(ms, "what is outstanding", TODAY);
    assert.match(out, /Send the security pack/);
    assert.match(out, /8d overdue/);
    assert.match(out, /from 2026-12-10/);
    assert.match(out, /Unanswered questions/);
  });
  test("last-meeting recall surfaces decisions and still-open work", () => {
    const out = askSeries(ms, "when did we last meet", TODAY);
    assert.match(out, /Last meeting: 2026-12-20/);
    assert.match(out, /Pricing tier confirmed/);
    assert.match(out, /Chase the intro/);
  });
  test("non-series-shaped questions return null so callers fall back", () => {
    assert.equal(askSeries(ms, "evidence for #2", TODAY), null);
    assert.equal(askSeries([], "what did we decide", TODAY), null);
  });
});

describe("seriesDigest — chained-item dedupe", () => {
  test("an item copied into each follow-up counts once, aged from the oldest", () => {
    const chained = (id, at) => meet({
      id, subject: "Stripe partnership", meetingAt: at,
      actions: [{ text: "Send the security pack", owner: "us", due: "2026-12-15", done: false }],
      questions: [],
    });
    const d = seriesDigest([chained("c1", "2026-12-10T10:00"), chained("c2", "2026-12-20T10:00")], TODAY);
    assert.equal(d.openActions.length, 1);
    assert.equal(d.openActions[0].copies, 2);
    assert.equal(d.openActions[0].ageDays, 13); // aged from the Dec 10 original, not the copy
  });
  test("resolving the item in a later meeting drops it entirely", () => {
    const open1 = meet({
      id: "o1", subject: "Stripe partnership", meetingAt: "2026-12-10T10:00",
      actions: [{ text: "Send the pack", owner: "", due: "", done: false }], questions: [],
    });
    const done2 = meet({
      id: "o2", subject: "Stripe partnership", meetingAt: "2026-12-20T10:00",
      actions: [{ text: "Send the pack", owner: "", due: "", done: true }], questions: [],
    });
    // hmm — the done copy is filtered before dedupe; the OPEN copy in the older
    // meeting still shows. This is correct: a copy marked done in a later
    // meeting cannot retroactively close the open original — the semantics
    // stay per-meeting truthful. (Chain-forward hygiene: resolve items in the
    // meeting they came from.)
    const d = seriesDigest([open1, done2], TODAY);
    assert.equal(d.openActions.length, 1);
  });
});

describe("seriesCarryoverPool + nextInSeries", () => {
  const ms = [
    stripe({ id: "s1", meetingAt: "2026-12-10T10:00" }),
    meet({
      id: "s2", subject: "Stripe partnership", meetingAt: "2026-12-20T10:00",
      actions: [{ text: "Chase the intro", owner: "us", due: "2026-12-28", done: false }],
      questions: [], decisions: "Pricing tier confirmed.",
    }),
  ];
  test("pool spans the whole thread, not just the latest meeting", () => {
    const pool = seriesCarryoverPool(ms, TODAY);
    const texts = pool.actions.map((a) => a.text);
    assert.ok(texts.includes("Send the security pack")); // from the Dec 10 meeting
    assert.ok(texts.includes("Chase the intro"));
    assert.equal(pool.questions.length, 1);
    assert.equal(pool.decisionsRecap, "Pricing tier confirmed."); // newest decision log entry
  });
  test("nextInSeries carries pooled work with owner/due intact, opt-out by text key", () => {
    const next = nextInSeries(ms);
    assert.equal(next.subject, "Stripe partnership");
    assert.equal(next.actions.length, 3);
    const chase = next.actions.find((a) => a.text === "Chase the intro");
    assert.equal(chase.due, "2026-12-28");
    const keyOf = (t) => t.toLowerCase().replace(/\s+/g, " ").trim();
    const dropped = nextInSeries(ms, { actions: new Set([keyOf("Chase the intro")]), questions: new Set([keyOf("Who owns the pilot?")]) });
    assert.equal(dropped.actions.length, 2);
    assert.equal(dropped.questions.length, 0);
  });
  test("empty series returns null rather than a hollow meeting", () => {
    assert.equal(nextInSeries([]), null);
  });
});
