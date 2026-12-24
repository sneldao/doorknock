// transcript.js model tests — node --test. No host, no DOM.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseTranscript,
  renderSegments,
  chunkSegments,
  buildExtractionPrompt,
  parseExtraction,
  verifyExtraction,
  mergeExtractions,
  unverifiedCount,
  extractionToCandidates,
  estimateTokens,
  ExtractionError,
} from "../bundle/transcript.js";

// ── transcript parsing ─────────────────────────────────────────────────

test("parseTranscript: speaker-labeled lines", () => {
  const t = parseTranscript("Alice: We should ship Friday.\nBob: I agree, let's do it.");
  assert.equal(t.format, "labeled");
  assert.equal(t.segments.length, 2);
  assert.equal(t.segments[0].speaker, "Alice");
  assert.match(t.segments[0].text, /ship Friday/);
});

test("parseTranscript: timestamped labels", () => {
  const t = parseTranscript("[00:12:03] Alice: Let's decide.\n[00:12:40] Bob: Agreed.");
  assert.equal(t.segments[0].time, "00:12:03");
  assert.equal(t.segments[0].speaker, "Alice");
  assert.equal(t.segments[1].time, "00:12:40");
});

test("parseTranscript: WEBVTT cues", () => {
  const vtt = "WEBVTT\n\n00:00:01.000 --> 00:00:04.000\nAlice: Hello there.\n\n00:00:05.000 --> 00:00:08.000\nBob: Hi Alice.";
  const t = parseTranscript(vtt);
  assert.ok(t.segments.length >= 2, `segments: ${t.segments.length}`);
  assert.equal(t.segments[0].time, "00:00:01");
  assert.match(t.segments[0].text, /Hello there/);
});

test("parseTranscript: zoom timestamp-only lines", () => {
  const t = parseTranscript("00:01:02\nAlice: First point.\n00:01:30\nBob: Second point.");
  assert.equal(t.segments[0].time, "00:01:02");
});

test("parseTranscript: plain unlabeled text falls back to paragraphs", () => {
  const t = parseTranscript("We discussed the roadmap.\n\nThen we talked about pricing.");
  assert.equal(t.format, "plain");
  assert.equal(t.segments.length, 2);
  assert.equal(t.segments[0].speaker, null);
});

test("parseTranscript: empty input", () => {
  const t = parseTranscript("");
  assert.equal(t.segments.length, 0);
  assert.equal(t.wordCount, 0);
});

test("parseTranscript: multi-line utterances accumulate", () => {
  const t = parseTranscript("Alice: First line\ncontinuation of same thought\nBob: reply");
  assert.equal(t.segments.length, 2);
  assert.match(t.segments[0].text, /continuation/);
});

test("renderSegments preserves speaker labels", () => {
  const t = parseTranscript("Alice: one\nBob: two");
  const out = renderSegments(t.segments);
  assert.match(out, /Alice: one/);
  assert.match(out, /Bob: two/);
});

// ── chunking ───────────────────────────────────────────────────────────

test("chunkSegments: short transcript is one chunk", () => {
  const segs = [{ speaker: "A", time: null, text: "a few words here" }];
  assert.equal(chunkSegments(segs, 4500).length, 1);
});

test("chunkSegments: long transcript chunks at segment boundaries with overlap", () => {
  const word = "word ".repeat(100); // 100 words per segment
  const segs = Array.from({ length: 100 }, (_, i) => ({ speaker: "A", time: null, text: `${i} ${word}` }));
  const chunks = chunkSegments(segs, 1000, 100);
  assert.ok(chunks.length >= 10, `chunks: ${chunks.length}`);
  // no segment is split: every chunk is a subset of whole segments
  for (const c of chunks) for (const s of c) assert.ok(s.text.endsWith("word ") || s.text.includes("word"));
  // overlap: consecutive chunks share at least one segment index
  const idx = (c) => c.map((s) => parseInt(s.text, 10));
  for (let i = 1; i < chunks.length; i += 1) {
    const prev = new Set(idx(chunks[i - 1]));
    assert.ok(idx(chunks[i]).some((n) => prev.has(n)), `chunk ${i} has no overlap with previous`);
  }
  // union covers everything
  const all = new Set(chunks.flatMap(idx));
  assert.equal(all.size, 100);
});

// ── extraction prompt + parser ─────────────────────────────────────────

test("buildExtractionPrompt carries the epistemic rules", () => {
  const p = buildExtractionPrompt("Alice: text");
  for (const bit of ["VERBATIM", "never infer", "null", "proposed", "STRICT JSON"]) {
    assert.ok(p.toLowerCase().includes(bit.toLowerCase()), `prompt missing: ${bit}`);
  }
});

test("parseExtraction: well-formed reply", () => {
  const reply = JSON.stringify({
    summary: "They agreed to a pilot.",
    decisions: [{ text: "Pilot approved", status: "decided", evidence: "let's do the pilot" }],
    actions: [{ text: "Send terms", owner: "Alice", due: "2027-01-15", evidence: "I'll send the terms" }],
    questions: [{ text: "Pricing unclear", evidence: "what would it cost" }],
    keyPoints: [{ text: "Budget is $50k", evidence: "budget is fifty thousand" }],
  });
  const out = parseExtraction(reply);
  assert.equal(out.decisions.length, 1);
  assert.equal(out.decisions[0].status, "decided");
  assert.equal(out.actions[0].owner, "Alice");
  assert.equal(out.actions[0].due, "2027-01-15");
});

test("parseExtraction: items without evidence are dropped at parse — rule 1 enforced", () => {
  const reply = JSON.stringify({
    decisions: [
      { text: "Has evidence", status: "decided", evidence: "some words" },
      { text: "No evidence", status: "decided", evidence: "" },
    ],
  });
  const out = parseExtraction(reply);
  assert.equal(out.decisions.length, 1);
  assert.equal(out.decisions[0].text, "Has evidence");
});

test("parseExtraction: malformed dates become null, never invented", () => {
  const reply = JSON.stringify({
    actions: [{ text: "X", owner: null, due: "next Tuesday", evidence: "ev" }],
  });
  const out = parseExtraction(reply);
  assert.equal(out.actions[0].due, null);
});

test("parseExtraction: garbled or missing status degrades to proposed — never overclaims", () => {
  const garbled = JSON.stringify({ decisions: [{ text: "X", status: "maybe", evidence: "ev" }] });
  assert.equal(parseExtraction(garbled).decisions[0].status, "proposed");
  const missing = JSON.stringify({ decisions: [{ text: "X", evidence: "ev" }] });
  assert.equal(parseExtraction(missing).decisions[0].status, "proposed");
  const explicit = JSON.stringify({ decisions: [{ text: "X", status: "decided", evidence: "ev" }] });
  assert.equal(parseExtraction(explicit).decisions[0].status, "decided");
});

test("parseExtraction: markdown fences and prose around JSON are salvaged", () => {
  const reply = "Here is the extraction:\n```json\n{\"summary\":\"s\",\"decisions\":[]}\n```\nDone.";
  const out = parseExtraction(reply);
  assert.equal(out.summary, "s");
});

test("parseExtraction: garbage throws ExtractionError", () => {
  assert.throws(() => parseExtraction("no json here at all"), ExtractionError);
  assert.throws(() => parseExtraction(""), ExtractionError);
  assert.throws(() => parseExtraction("{not valid json"), ExtractionError);
});

// ── mechanical verification ────────────────────────────────────────────

test("verifyExtraction: verbatim evidence passes", () => {
  const transcript = "Alice: I will send the term sheet by Friday. Bob: Great.";
  const ext = {
    actions: [{ text: "Send term sheet", owner: "Alice", due: null, evidence: "I will send the term sheet by Friday" }],
  };
  const out = verifyExtraction(ext, transcript);
  assert.equal(out.actions[0].verified, true);
});

test("verifyExtraction: fabricated evidence is caught — the hallucination detector", () => {
  const transcript = "Alice: We discussed the roadmap briefly.";
  const ext = {
    decisions: [{ text: "Approved $2M budget", status: "decided", evidence: "the two million dollar budget is approved" }],
  };
  const out = verifyExtraction(ext, transcript);
  assert.equal(out.decisions[0].verified, false);
});

test("verifyExtraction: whitespace-tolerant but nothing fuzzier", () => {
  const transcript = "Alice:   the   pilot\nis approved";
  const ext = { decisions: [{ text: "X", evidence: "the pilot is approved" }] };
  assert.equal(verifyExtraction(ext, transcript).decisions[0].verified, true);
  const ext2 = { decisions: [{ text: "X", evidence: "the pilot was approved" }] };
  assert.equal(verifyExtraction(ext2, transcript).decisions[0].verified, false);
});

test("unverifiedCount tallies across sections", () => {
  const ext = {
    decisions: [{ verified: false }, { verified: true }],
    actions: [{ verified: false }],
    questions: [],
    keyPoints: [{ verified: true }],
  };
  assert.equal(unverifiedCount(ext), 2);
});

// ── merge ──────────────────────────────────────────────────────────────

test("mergeExtractions dedupes overlap duplicates", () => {
  const a = { summary: "Part one.", decisions: [{ text: "Pilot approved", evidence: "e1", verified: true }], actions: [], questions: [], keyPoints: [] };
  const b = { summary: "Part two.", decisions: [{ text: "Pilot approved", evidence: "e1", verified: true }], actions: [], questions: [], keyPoints: [] };
  const out = mergeExtractions([a, b]);
  assert.equal(out.decisions.length, 1);
  assert.match(out.summary, /Part one/);
  assert.match(out.summary, /Part two/);
});

test("mergeExtractions: unverified dominates", () => {
  const a = { decisions: [{ text: "X", evidence: "e", verified: true }] };
  const b = { decisions: [{ text: "X", evidence: "e", verified: false }] };
  assert.equal(mergeExtractions([a, b]).decisions[0].verified, false);
});

// ── candidates ─────────────────────────────────────────────────────────

test("extractionToCandidates carries provenance on every item", () => {
  const ext = {
    decisions: [{ text: "Decided X", status: "decided", evidence: "we agree on x", verified: true }],
    actions: [{ text: "Do Y", owner: "Bob", due: "2027-01-01", evidence: "bob will do y", verified: false }],
    questions: [{ text: "Open Z?", evidence: "what about z", verified: true }],
    keyPoints: [{ text: "Budget $50k", evidence: "fifty thousand", verified: true }],
  };
  const c = extractionToCandidates(ext);
  assert.equal(c.decisions[0].origin.kind, "transcript");
  assert.equal(c.decisions[0].origin.quote, "we agree on x");
  assert.equal(c.actions[0].origin.verified, false); // provenance preserves the flag
  assert.equal(c.actions[0].done, false);
  assert.equal(c.questions[0].done, false);
});

test("estimateTokens is sane", () => {
  assert.equal(estimateTokens(""), 0);
  const words = Array.from({ length: 750 }, () => "w").join(" ");
  assert.equal(estimateTokens(words), 1000);
});

test("merge dedups reworded duplicates by evidence overlap", () => {
  const a = {
    summary: "", decisions: [], questions: [],
    actions: [{ text: "Draft the clarifying questions by Wednesday", owner: "Raj", due: null, evidence: "I will have the clarifying questions drafted by Wednesday and circulate them before anything goes out" }],
    keyPoints: [],
  };
  const b = {
    summary: "", decisions: [], questions: [],
    actions: [{ text: "Raj drafts clarifying questions for circulation", owner: "Raj Patel", due: null, evidence: "have the clarifying questions drafted by Wednesday and circulate them before anything goes out" }],
    keyPoints: [],
  };
  const merged = mergeExtractions([a, b]);
  assert.equal(merged.actions.length, 1, "same evidence span = same action, reworded or not");
});

test("merge keeps genuinely distinct items that share few evidence words", () => {
  const a = {
    summary: "", decisions: [], questions: [],
    actions: [{ text: "Draft the job description by Friday", owner: "Maria", due: null, evidence: "I will draft the job description this week and have it to you by Friday" }],
    keyPoints: [],
  };
  const b = {
    summary: "", decisions: [], questions: [],
    actions: [{ text: "Call the Aldercroft ops lead", owner: "Maria", due: null, evidence: "I will call their ops lead myself this afternoon and walk them through what happened" }],
    keyPoints: [],
  };
  const merged = mergeExtractions([a, b]);
  assert.equal(merged.actions.length, 2, "different evidence spans survive");
});

test("merge never dedups across kinds even with shared evidence", () => {
  const ev = "we agreed I will send the proposal by Friday and that settles the pricing question";
  const part = {
    summary: "", questions: [], keyPoints: [],
    decisions: [{ text: "Pricing settled", status: "decided", evidence: ev }],
    actions: [{ text: "Send the proposal", owner: null, due: null, evidence: ev }],
  };
  const merged = mergeExtractions([part]);
  assert.equal(merged.decisions.length, 1);
  assert.equal(merged.actions.length, 1);
});
