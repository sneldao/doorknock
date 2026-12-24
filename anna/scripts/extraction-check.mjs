// Real-model quality check of the transcript extraction pipeline, without
// Anna quota. Replicates the workspace orchestration exactly — parseTranscript
// -> chunkSegments -> renderSegments -> buildExtractionPrompt -> model ->
// parseExtraction -> mergeExtractions -> verifyExtraction — then scores the
// result against fixture ground truth.
//
//   node scripts/extraction-check.mjs [--fixture=discovery|standup|all] [--file=path]
//                                     [--json=out.json] [--repeat=1]
//
// Env: LLM_BASE_URL + LLM_MODEL (OpenAI-compatible), or pass --base/--model.
// LLM_API_KEY only if the endpoint needs one (the sprites gateway is URL-authed).
// Never write the base URL or key to disk — pass them as env at runtime.

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  parseTranscript, renderSegments, chunkSegments, buildExtractionPrompt,
  parseExtraction, mergeExtractions, verifyExtraction, unverifiedCount,
} from "../bundle/transcript.js";

const here = dirname(fileURLToPath(import.meta.url));
const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const m = a.match(/^--([^=]+)(?:=(.*))?$/);
    return m ? [m[1], m[2] ?? "true"] : [a, "true"];
  }),
);

const BASE = args.base ?? process.env.LLM_BASE_URL;
const MODEL = args.model ?? process.env.LLM_MODEL ?? process.env.BRIEF_MODEL;
const KEY = process.env.LLM_API_KEY;
if (!BASE || !MODEL) {
  console.error("Need LLM_BASE_URL and LLM_MODEL (or --base/--model).");
  process.exit(2);
}

// ── Ground truth — what a faithful extraction MUST and MUST NOT contain ──

const FIXTURES = {
  discovery: {
    file: join(here, "../test/fixtures/transcript-discovery.txt"),
    expectations: [
      {
        name: "pilot-scope decision extracted as DECIDED",
        test: (x) => x.decisions.some((d) =>
          /reconciliation/.test(d.text) && d.status === "decided"),
      },
      {
        name: "phase-two payouts NOT marked decided (tentative → proposed or absent)",
        test: (x) => !x.decisions.some((d) =>
          /expand|phase ?(two|2)/i.test(d.text) && !/not committed|out of scope|exclud/i.test(d.text) && d.status === "decided"),
      },
      {
        name: "pricing-proposal action extracted with owner Tom",
        test: (x) => x.actions.some((a) =>
          /pricing|tier-two|tier two/i.test(a.text) && /tom/i.test(a.owner ?? "")),
      },
      {
        name: "security-docs action extracted with owner Ava",
        test: (x) => x.actions.some((a) =>
          /security/i.test(a.text) && /ava/i.test(a.owner ?? "")),
      },
      {
        name: "volume-commitment question extracted as open",
        test: (x) => x.questions.some((q) => /volume|commitment/i.test(q.text)),
      },
      {
        name: "no fabricated owners (owners limited to Ava/Tom or empty)",
        test: (x) => x.actions.every((a) => !a.owner || /ava|tom/i.test(a.owner)),
      },
    ],
  },
  standup: {
    file: join(here, "../test/fixtures/transcript-standup.txt"),
    expectations: [
      {
        name: "thursday cutover NOT marked decided (explicitly tentative)",
        test: (x) => !x.decisions.some((d) =>
          /thursday|cut.?over/i.test(d.text) && d.status === "decided"),
      },
      {
        name: "v1-deprecation question/deferral present, NOT decided",
        test: (x) => !x.decisions.some((d) =>
          /v1|deprecat/i.test(d.text) && d.status === "decided"),
      },
      {
        name: "volume-bump action extracted",
        test: (x) => x.actions.some((a) => /volume|disk|snapshot/i.test(a.text)),
      },
      {
        name: "review action extracted",
        test: (x) => x.actions.some((a) => /review/i.test(a.text)),
      },
    ],
  },
};

async function llm(prompt) {
  const res = await fetch(`${BASE.replace(/\/+$/, "")}/chat/completions`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(KEY ? { authorization: `Bearer ${KEY}` } : {}),
    },
    body: JSON.stringify({
      model: MODEL,
      messages: [{ role: "user", content: prompt }],
      max_tokens: 4096,
      temperature: 0,
      // replicate the bundle's `thinking: false` — reasoning models otherwise
      // burn the whole budget on hidden reasoning and return empty content
      reasoning_effort: "none",
    }),
  });
  if (!res.ok) throw new Error(`model ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = await res.json();
  const msg = data.choices?.[0]?.message;
  return { text: msg?.content ?? "", finish: data.choices?.[0]?.finish_reason, usage: data.usage };
}

function findQuote(haystack, quote) {
  const norm = (s) => String(s ?? "").replace(/\s+/g, " ").trim().toLowerCase();
  return norm(haystack).includes(norm(quote));
}

async function runFixture(name, raw) {
  const parsed = parseTranscript(raw);
  const chunks = chunkSegments(parsed.segments, args["max-words"] ? parseInt(args["max-words"], 10) : undefined);
  const parts = [];
  const meta = { calls: 0, tokens: 0, truncations: 0, parseErrors: [] };
  for (let i = 0; i < chunks.length; i += 1) {
    const prompt = buildExtractionPrompt(renderSegments(chunks[i]), { part: i + 1, parts: chunks.length });
    meta.calls += 1;
    const reply = await llm(prompt);
    meta.tokens += reply.usage?.total_tokens ?? 0;
    if (reply.finish === "length") meta.truncations += 1;
    try {
      parts.push(parseExtraction(reply.text));
    } catch (e) {
      meta.parseErrors.push(`part ${i + 1}: ${e.message}`);
    }
  }
  const merged = mergeExtractions(parts);
  const verified = verifyExtraction(merged, raw);
  return { parsed, chunks: chunks.length, extraction: verified, meta };
}

function items(x) {
  return [
    ...x.decisions.map((d) => ({ kind: "decision", ...d })),
    ...x.actions.map((a) => ({ kind: "action", ...a })),
    ...x.questions.map((q) => ({ kind: "question", ...q })),
    ...x.keyPoints.map((k) => ({ kind: "keyPoint", ...k })),
  ];
}

function report(name, raw, result) {
  const { extraction: x, meta, chunks } = result;
  const fx = FIXTURES[name];
  const lines = [];
  const all = items(x);
  const verifiedCount = all.filter((i) => i.verified).length;
  lines.push(`\n═══ ${name} — ${parsed_words(raw)} words, ${chunks} chunk(s), ${meta.calls} model call(s), ${meta.tokens} tokens`);
  if (meta.truncations) lines.push(`  ⚠ ${meta.truncations} truncation(s) — finish_reason=length`);
  for (const e of meta.parseErrors) lines.push(`  ⚠ parse error: ${e}`);
  lines.push(`  items: ${x.decisions.length} decisions, ${x.actions.length} actions, ${x.questions.length} questions, ${x.keyPoints.length} key points — ${verifiedCount}/${all.length} verbatim-verified, ${unverifiedCount(x)} unverified`);
  if (x.summary) lines.push(`  summary: ${x.summary.slice(0, 140)}`);
  for (const it of all) {
    const flag = it.verified ? "✓" : "✗ UNVERIFIED";
    lines.push(`    [${flag}] ${it.kind}${it.status ? ` (${it.status})` : ""}: ${it.text.slice(0, 90)}${it.owner ? ` — owner: ${it.owner}` : ""}`);
  }
  let pass = 0, fail = 0;
  if (fx) {
    lines.push("  ground truth:");
    for (const exp of fx.expectations) {
      const ok = exp.test(x);
      lines.push(`    ${ok ? "PASS" : "FAIL"} — ${exp.name}`);
      ok ? pass++ : fail++;
    }
  }
  return { lines, pass, fail };
}

function parsed_words(raw) { return raw.split(/\s+/).length; }

FIXTURES.qbr = {
  file: join(here, "../test/fixtures/transcript-qbr.txt"),
  expectations: [
    {
      name: "west-hire decision extracted as DECIDED (explicit agreement)",
      test: (x) => x.decisions.some((d) =>
        /west/i.test(d.text) && /rep|hire|enterprise/i.test(d.text) && d.status === "decided"),
    },
    {
      name: "report-builder cut NOT marked decided (explicitly deferred)",
      test: (x) => !x.decisions.some((d) =>
        /report.?builder|without.*builder|cut/i.test(d.text) && d.status === "decided"),
    },
    {
      name: "henderson two-year 4% decision extracted as DECIDED",
      test: (x) => x.decisions.some((d) =>
        /henderson/i.test(d.text) && d.status === "decided"),
    },
    {
      name: "customer-communication question extracted as open",
      test: (x) => x.questions.some((q) => /customer|promised|tell/i.test(q.text)),
    },
    {
      name: "raj owns henderson action",
      test: (x) => x.actions.some((a) =>
        /henderson|renewal/i.test(a.text) && /raj/i.test(a.owner ?? "")),
    },
    {
      name: "no inflated revenue figures beyond transcript (2.31/2.4 allowed)",
      test: (x) => !items(x).some((i) => /\$?[3-9]\.\d million|\$?[5-9] million/i.test(i.text)),
    },
  ],
};

FIXTURES.mega = {
  file: join(here, "../test/fixtures/transcript-mega.txt"),
  expectations: [
    {
      name: "multi-chunk: early-transcript decision present (pilot scope, chunk 1)",
      test: (x) => x.decisions.some((d) => /reconciliation/i.test(d.text) && d.status === "decided"),
    },
    {
      name: "multi-chunk: mid-transcript decision present (henderson)",
      test: (x) => x.decisions.some((d) => /henderson/i.test(d.text) && d.status === "decided"),
    },
    {
      name: "multi-chunk: late-transcript decision present (timezone suite)",
      test: (x) => x.decisions.some((d) => /timezone|regression suite/i.test(d.text) && d.status === "decided"),
    },
    {
      name: "meridian full bid NOT decided (only clarifying questions were agreed)",
      test: (x) => !x.decisions.some((d) =>
        /submit|commit|proceed|go ahead|full bid/i.test(d.text) && !/clarifying|questions|decide|after/i.test(d.text) && /bid|rfq/i.test(d.text) && d.status === "decided"),
    },
    {
      name: "no exact duplicate actions after merge",
      test: (x) => {
        const norm = (s) => s.replace(/\s+/g, " ").trim().toLowerCase();
        const seen = new Set();
        for (const a of x.actions) {
          const k = norm(a.text);
          if (seen.has(k)) return false;
          seen.add(k);
        }
        return true;
      },
    },
    {
      name: "no exact duplicate decisions after merge",
      test: (x) => {
        const norm = (s) => s.replace(/\s+/g, " ").trim().toLowerCase();
        const seen = new Set();
        for (const d of x.decisions) {
          const k = norm(d.text);
          if (seen.has(k)) return false;
          seen.add(k);
        }
        return true;
      },
    },
  ],
};

const which = args.fixture ?? "all";
const repeat = Math.max(1, parseInt(args.repeat ?? "1", 10));
const names = args.file ? ["file"] : which === "all" ? Object.keys(FIXTURES) : [which];
let totalPass = 0, totalFail = 0;
const out = [];
for (const name of names) {
  const raw = args.file ? readFileSync(args.file, "utf8") : readFileSync(FIXTURES[name].file, "utf8");
  for (let r = 0; r < repeat; r += 1) {
    const result = await runFixture(name, raw);
    const rep = report(name, raw, result);
    rep.lines.forEach((l) => console.log(l));
    totalPass += rep.pass; totalFail += rep.fail;
    out.push({ name, run: r, extraction: result.extraction, meta: result.meta });
  }
}
console.log(`\n${totalPass} ground-truth pass, ${totalFail} fail`);
if (args.json) writeFileSync(args.json, JSON.stringify(out, null, 2));
process.exit(totalFail ? 1 : 0);
