// Node tests for bundle/meeting.js — no DOM, no host, no paid calls.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  createMeeting,
  nextMeeting,
  playbook,
  checkEvidence,
  askMeeting,
  formatMeeting,
  validMeeting,
  MEETING_KINDS,
} from "../bundle/meeting.js";
import { annaMeetingStore, browserMeetingStore } from "../bundle/meeting-store.js";
import { estimateResearch, preferredPricing, worstCasePricing, estimatePricing } from "../bundle/research-cost.js";

const day = (offset) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);

const base = () =>
  createMeeting({
    subject: "Stripe partnership",
    meetingAt: "2026-12-20T10:00",
    kind: "partnership",
    duration: 30,
    people: "Priya (BD)",
    objective: "Agree a pilot scope.",
    opening: "Thanks for the time.",
    agenda: [{ text: "Context", minutes: 10 }, { text: "Next steps", minutes: 20 }],
    questions: [
      { text: "Who owns the pilot?", done: false },
      { text: "Done question", done: true },
      { text: "", done: false },
    ],
    decisions: "Pilot starts January.",
    notes: "They seemed keen.",
    actions: [
      { text: "Send pilot draft", owner: "Me", due: "2026-12-22", done: false },
      { text: "Intro to eng", owner: "Priya", due: "", done: true },
    ],
    evidence: [
      {
        claim: "Stripe processes $1T annually",
        url: "https://stripe.com/news",
        excerpt: "Stripe now processes more than $1T in annual volume.",
        quote: "more than $1T",
        published: day(-2),
      },
      {
        claim: "Adyen grew 25%",
        url: "https://adyen.com/results",
        excerpt: "Adyen reported 25% growth.",
        quote: "not in excerpt",
        published: day(-50),
      },
    ],
  });

describe("createMeeting / nextMeeting", () => {
  test("createMeeting gives a v1 doc with a unique id and defaults", () => {
    const a = createMeeting();
    const b = createMeeting();
    assert.equal(a.v, 1);
    assert.ok(a.id && a.id !== b.id);
    assert.equal(a.duration, 30);
    assert.deepEqual(a.agenda, []);
    assert.ok(validMeeting(a));
  });

  test("nextMeeting carries identity and only unresolved work — no aliasing", () => {
    const doc = base();
    const next = nextMeeting(doc);
    assert.notEqual(next.id, doc.id);
    assert.equal(next.subject, "Stripe partnership");
    assert.equal(next.people, "Priya (BD)");
    assert.equal(next.kind, "partnership");
    assert.equal(next.meetingAt, "");
    // only unresolved, non-empty items carry
    assert.deepEqual(next.questions.map((q) => q.text), ["Who owns the pilot?"]);
    assert.deepEqual(next.actions.map((a) => a.text), ["Send pilot draft"]);
    assert.deepEqual(next.evidence, []);
    assert.equal(next.decisions, "");
    // carried items are copies, not references
    next.questions[0].text = "changed";
    next.actions[0].owner = "changed";
    assert.equal(doc.questions[0].text, "Who owns the pilot?");
    assert.equal(doc.actions[0].owner, "Me");
  });
});

describe("playbook", () => {
  test("five distinct kinds, agenda sums exactly to the requested budget", () => {
    for (const kind of MEETING_KINDS) {
      const p = playbook(kind, 45);
      const total = p.agenda.reduce((s, a) => s + a.minutes, 0);
      assert.equal(total, 45, `${kind} agenda should sum to 45`);
      assert.ok(p.agenda.length >= 4);
      assert.ok(p.questions.length >= 2);
      assert.ok(p.opening.length > 0);
      assert.ok(p.agenda.every((a) => a.minutes >= 1));
    }
    const all = new Set(MEETING_KINDS.map((k) => playbook(k, 30).opening));
    assert.equal(all.size, 5, "each kind has a distinct opening");
  });

  test("every duration 5..480 fits exactly with >=1 minute per item", () => {
    for (const kind of MEETING_KINDS) {
      for (let d = 5; d <= 480; d += 1) {
        const p = playbook(kind, d);
        assert.equal(p.agenda.reduce((n, a) => n + a.minutes, 0), d, `${kind}/${d}`);
        assert.ok(p.agenda.every((a) => Number.isInteger(a.minutes) && a.minutes >= 1), `${kind}/${d} item below 1 min`);
      }
    }
  });
});

describe("checkEvidence", () => {
  const today = "2026-12-16";
  const row = (over = {}) => ({ claim: "X grew 25%", url: "https://a.com/1", excerpt: "X grew 25% this year.", quote: "", published: "2026-12-14", ...over });

  test("missing fields, unsafe URLs, quote and figure mismatches", () => {
    const rows = [
      row({ claim: "" }),
      row({ url: "javascript:alert(1)" }),
      row({ url: "https://user:pw@a.com/x" }),
      row({ url: "/relative/path" }),
      row({ quote: "not present" }),
      row({ claim: "X grew 30%" }), // figure 30% not in excerpt's 25%
      row({ excerpt: "" }),
    ];
    const checks = checkEvidence(rows, today);
    assert.match(checks[0].issues.join(), /missing claim/);
    assert.match(checks[1].issues.join(), /unsafe/);
    assert.match(checks[2].issues.join(), /unsafe/);
    assert.match(checks[3].issues.join(), /unsafe/);
    assert.match(checks[4].issues.join(), /verbatim/);
    assert.match(checks[5].issues.join(), /figure.*30%/i);
    assert.match(checks[6].issues.join(), /missing excerpt/);
  });

  test("whitespace-insensitive but case-sensitive quote matching", () => {
    const ok = checkEvidence([row({ quote: "grew  25%" })], today); // extra space collapses
    assert.equal(ok[0].issues.length, 0);
    const bad = checkEvidence([row({ quote: "GREW 25%" })], today);
    assert.match(bad[0].issues.join(), /verbatim/);
  });

  test("duplicate detection normalizes host case and hash, not path case", () => {
    const checks = checkEvidence(
      [
        row({ url: "https://A.com/Path#frag" }),
        row({ url: "https://a.com/Path" }),
        row({ url: "https://a.com/path" }), // different path case — not a duplicate
      ],
      today,
    );
    assert.equal(checks[0].duplicate, false);
    assert.equal(checks[1].duplicate, true);
    assert.equal(checks[2].duplicate, false);
  });

  test("freshness bands and future dates", () => {
    const checks = checkEvidence(
      [
        row({ published: "2026-12-15" }),
        row({ published: "2026-12-01" }),
        row({ published: "2026-10-01" }),
        row({ published: "" }),
        row({ published: "2027-01-01" }),
        row({ published: "garbage" }),
      ],
      today,
    );
    assert.deepEqual(checks.map((c) => c.freshness), ["fresh", "aging", "stale", "undated", "future", "undated"]);
    assert.match(checks[4].issues.join(), /future/);
    assert.match(checks[5].issues.join(), /unreadable/);
  });
});

describe("askMeeting", () => {
  const doc = base();

  test("playbook intents answer from this meeting only", () => {
    assert.match(askMeeting(doc, "What should I ask?"), /Who owns the pilot\?/);
    assert.match(askMeeting(doc, "What should I say first?"), /Thanks for the time/);
    assert.match(askMeeting(doc, "What is the objective?"), /Agree a pilot scope/);
    assert.match(askMeeting(doc, "What did we decide?"), /Pilot starts January/);
    const outstanding = askMeeting(doc, "What is outstanding?");
    assert.match(outstanding, /Send pilot draft/);
    assert.match(outstanding, /owner: Me/);
    assert.match(outstanding, /due: 2026-12-22/);
    assert.doesNotMatch(outstanding, /Intro to eng/); // done actions don't appear
  });

  test("Show evidence N returns that row's own URL — no misattribution", () => {
    const two = askMeeting(doc, "Show evidence 2");
    assert.match(two, /Adyen grew 25%/);
    assert.match(two, /adyen\.com/);
    assert.doesNotMatch(two, /stripe\.com/);
    assert.match(two, /Needs review/i); // quote mismatch is labelled
    const missing = askMeeting(doc, "Show evidence 9");
    assert.match(missing, /No evidence item 9/);
  });

  test("sources needing review flags quote mismatch, figures and future dates", () => {
    const flagged = askMeeting(doc, "Which sources need review?");
    assert.match(flagged, /Adyen grew 25%/);
    assert.match(flagged, /verbatim/);
    const futureDoc = base();
    const future = new Date(Date.now() + 400 * 86400000).toISOString().slice(0, 10);
    const recent = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10);
    futureDoc.evidence[0].published = future;
    futureDoc.evidence[1].published = recent;
    assert.match(askMeeting(futureDoc, "Which sources need review?"), /future/);
  });

  test("topic questions find matching evidence or refuse honestly", () => {
    const hit = askMeeting(doc, "What changed at Stripe?");
    assert.match(hit, /Stripe processes \$1T/);
    assert.match(hit, /stripe\.com/);
    const miss = askMeeting(doc, "What changed at Klarna?");
    assert.match(miss, /Nothing stored/i);
    assert.match(miss, /user-supplied/);
  });

  test("unsupported questions are refused, not guessed", () => {
    assert.match(askMeeting(doc, "Tell me a joke"), /only answer from this meeting/i);
  });
});

describe("formatMeeting", () => {
  const doc = base();

  test("text carries objective, agenda budget, statuses, evidence warnings, decisions, actions", () => {
    const t = formatMeeting(doc, "text");
    assert.match(t, /Stripe partnership/);
    assert.match(t, /Objective: Agree a pilot scope/);
    assert.match(t, /Agenda \(30\/30 min\)/);
    assert.match(t, /\[ \] Who owns the pilot\?/);
    assert.match(t, /\[x\] Done question/);
    assert.match(t, /NEEDS REVIEW:.*verbatim/);
    assert.match(t, /stale/);
    assert.match(t, /user-supplied, not verified/i);
    assert.match(t, /Decisions\nPilot starts January/);
    assert.match(t, /Send pilot draft — owner: Me — due: 2026-12-22/);
    assert.match(t, /2 source\(s\), 1 needing review, 1 stale or future-dated/);
  });

  test("markdown escapes untrusted content and emits no active links", () => {
    const evil = base();
    evil.subject = "x](https://evil.example) [click";
    evil.evidence[0].claim = "*not bold* `code`\n<b>second line</b> & <script>alert(1)</script>";
    const md = formatMeeting(evil, "markdown");
    assert.doesNotMatch(md, /\]\(https?:\/\//, "no rendered markdown links");
    assert.ok(md.includes("x\\]\\(https://evil\\.example\\)"), `subject escaped, got: ${md.split("\n")[0]}`);
    assert.ok(md.includes("\\*not bold\\*"));
    assert.ok(!md.includes("<script>"), "raw HTML never reaches markdown output");
    assert.ok(md.includes("&lt;script&gt;"), "markup is escaped, not stripped");
    assert.match(md, /NEEDS REVIEW/, "multiline claim does not swallow the warning");
    assert.match(md, /# x/);
    assert.ok(md.includes("Source: https://stripe\\.com"), "URL shown escaped, not linked");
  });

  test("followup contains only decisions and open actions", () => {
    const f = formatMeeting(doc, "followup");
    assert.match(f, /Subject: Follow-up — Stripe partnership/);
    assert.match(f, /Pilot starts January/);
    assert.match(f, /Send pilot draft — owner: Me — due: 2026-12-22/);
    assert.doesNotMatch(f, /Intro to eng/); // done action excluded
    assert.doesNotMatch(f, /They seemed keen/); // notes not in follow-up
    assert.match(f, /Nothing is sent automatically/);
  });
});

describe("validMeeting", () => {
  test("accepts a real doc, rejects bad storage shapes", () => {
    assert.ok(validMeeting(base()));
    assert.ok(!validMeeting(null));
    assert.ok(!validMeeting("nope"));
    assert.ok(!validMeeting({ ...base(), id: "" }));
    assert.ok(!validMeeting({ ...base(), agenda: [{ text: "x" }] }));
    assert.ok(!validMeeting({ ...base(), questions: [{ text: "x", done: "yes" }] }));
    assert.ok(!validMeeting({ ...base(), evidence: [{ claim: "a" }] }));
    assert.ok(!validMeeting({ ...base(), actions: [{ text: "a", done: false }] }));
    assert.ok(!validMeeting({ ...base(), duration: "30" }));
  });
});

// ── meeting-store: anna bucket + browser localStorage adapters ──────────

function fakeHostStorage(seed = {}) {
  const map = new Map(Object.entries(seed));
  return {
    map,
    storage: {
      get: async ({ key }) => ({ value: map.get(key) ?? null, exists: map.has(key) }),
      set: async ({ key, value }) => { map.set(key, value); return { etag: "e" }; },
      list: async ({ prefix }) => ({ items: [...map.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), next_cursor: null }),
      delete: async ({ key }) => { map.delete(key); return {}; },
    },
  };
}

test("annaMeetingStore: round-trip, scoped list, delete only own key", async () => {
  const host = fakeHostStorage({ "briefs/1": { ts: 1 }, "meetings/legacy-junk": "not-a-meeting" });
  const store = annaMeetingStore(host);
  const doc = createMeeting({ subject: "Acme" });
  await store.save(doc);
  const list = await store.list();
  assert.equal(list.length, 1);
  assert.equal(list[0].id, doc.id);
  assert.equal(list[0].subject, "Acme");
  // malformed foreign record skipped, briefs/ untouched by scoping
  assert.ok(host.map.has("briefs/1"));
  await store.remove(doc.id);
  assert.equal((await store.list()).length, 0);
  assert.ok(host.map.has("briefs/1"), "delete stayed inside meetings/");
});

test("annaMeetingStore: malformed stored record is skipped, not destroyed", async () => {
  const good = createMeeting({ subject: "Keep me" });
  const host = fakeHostStorage({ [`meetings/${good.id}`]: good, "meetings/bad": { nope: true } });
  const store = annaMeetingStore(host);
  const list = await store.list();
  assert.equal(list.length, 1);
  assert.ok(host.map.has("meetings/bad"), "malformed key left in place");
  // a malformed key is not writable by reopening — save uses doc.id only
  await store.save(good);
  assert.deepEqual(host.map.get("meetings/bad"), { nope: true });
});

test("browserMeetingStore: localStorage round-trip via injected storage", async () => {
  const map = new Map();
  const mem = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    key: (i) => [...map.keys()][i],
    get length() { return map.size; },
  };
  const store = browserMeetingStore(() => mem);
  const doc = createMeeting({ subject: "Browser" });
  await store.save(doc);
  assert.equal((await store.list())[0].subject, "Browser");
  await store.remove(doc.id);
  assert.equal((await store.list()).length, 0);
});

test("browserMeetingStore: blocked storage throws on use, not at mount", async () => {
  const store = browserMeetingStore(() => { throw new DOMException("denied", "SecurityError"); });
  await assert.rejects(store.list(), /denied/);
});

// ── research-cost: CU estimate, labelled assumptions, fails closed ──────

test("estimateResearch: fresh vs resume pricing", () => {
  const pricing = { unit: "per_million_tokens", inputCU: 0.5, outputCU: 2 };
  const fresh = estimateResearch(pricing, false);
  const resume = estimateResearch(pricing, true);
  // search 4*13.8 = 55.2 CU dominates; resume skips the searches
  assert.ok(fresh.cu > resume.cu);
  assert.equal(fresh.cu, Math.ceil(55.2 + (37000 * 0.5 + 57216 * 2) / 1e6));
  assert.equal(resume.cu, Math.ceil((36000 * 0.5 + 56192 * 2) / 1e6));
  assert.equal(fresh.searches, 4);
  assert.equal(resume.searches, 0);
  assert.ok(fresh.disclaimer.includes("Energy conversion unconfirmed"));
});

test("preferredPricing picks the user-preferred model, null without one", () => {
  const catalog = { models: [
    { isUserPreferred: false, pricing: { unit: "per_million_tokens", inputCU: 1, outputCU: 1 } },
    { isUserPreferred: true, pricing: { unit: "per_million_tokens", inputCU: 12, outputCU: 60 } },
  ] };
  assert.ok(estimateResearch(preferredPricing(catalog)).cu > 0);
  assert.equal(preferredPricing({ models: [{ isUserPreferred: false, pricing: {} }] }), null);
  assert.equal(preferredPricing({ models: [] }), null);
  assert.equal(preferredPricing(null), null);
});

test("estimateResearch: unknown or malformed pricing fails closed", () => {
  assert.equal(estimateResearch(null, false), null);
  assert.equal(estimateResearch({ unit: "per_million_tokens", inputCU: -1, outputCU: 2 }, false), null);
  assert.equal(estimateResearch({ unit: "flat", inputCU: 1, outputCU: 1 }, false), null);
  assert.equal(estimateResearch({ unit: "per_million_tokens", inputCU: Infinity, outputCU: 1 }, false), null);
});

test("worstCasePricing composes the highest rates across the catalog", () => {
  const catalog = { models: [
    { pricing: { unit: "per_million_tokens", inputCU: 1, outputCU: 5 } },
    { pricing: { unit: "per_million_tokens", inputCU: 12, outputCU: 2 } },
    { pricing: { unit: "flat", inputCU: 99, outputCU: 99 } }, // invalid — ignored
    { pricing: null },
  ] };
  const worst = worstCasePricing(catalog);
  assert.equal(worst.inputCU, 12);
  assert.equal(worst.outputCU, 5);
  assert.equal(worstCasePricing({ models: [] }), null);
  assert.equal(worstCasePricing({ models: [{ pricing: {} }] }), null);
  assert.equal(worstCasePricing(null), null);
});

test("estimatePricing falls back to worst-case when no model is user-preferred", () => {
  // the BYOK case observed on the live host: catalog fully priced but no
  // entry flagged isUserPreferred — the user's model sits outside the catalog
  const byokCatalog = { models: [
    { isUserPreferred: false, pricing: { unit: "per_million_tokens", inputCU: 1, outputCU: 1 } },
    { isUserPreferred: false, pricing: { unit: "per_million_tokens", inputCU: 12, outputCU: 60 } },
  ] };
  const picked = estimatePricing(byokCatalog);
  assert.equal(picked.basis, "worst-case");
  assert.equal(picked.pricing.inputCU, 12);
  assert.equal(picked.pricing.outputCU, 60);
  // preferred still wins when present
  const withPreferred = { models: [
    { isUserPreferred: true, pricing: { unit: "per_million_tokens", inputCU: 2, outputCU: 8 } },
    { isUserPreferred: false, pricing: { unit: "per_million_tokens", inputCU: 12, outputCU: 60 } },
  ] };
  const pref = estimatePricing(withPreferred);
  assert.equal(pref.basis, "preferred");
  assert.equal(pref.pricing.inputCU, 2);
  // nothing priced → null (fails closed)
  assert.equal(estimatePricing({ models: [{ pricing: {} }] }), null);
  assert.equal(estimatePricing(null), null);
});
