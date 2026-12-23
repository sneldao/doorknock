// Mutation-testing operators for the auditor gate — DappSentinel pattern:
// prove detection power against mistakes the gate was never tuned for,
// with exact counts per operator.
//
// Each operator is a pure function over a PASSING baseline case
// { briefing, rounds, context, today } drawn from gate-cases.json. Every
// mutant must be caught: the audit rejects it (pass false) for the
// operator's own finding kind. A mutant that passes is an escape — a real
// detection gap. A rejection for a different kind still means detection,
// but is reported separately so operator expectations stay honest.
//
// Plain JS, no imports — consumed verbatim by tests/mutation.test.ts
// (web gate) and anna/test/mutation.mjs (bundle gate), mirroring how
// gate-cases.json is shared.

const NAME_INVENTED = "Zelmarith Vossain";
const FIGURE_CANDIDATES = ["97321", "97322", "97323", "97324"];

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

/** URL normalisation mirroring the gate's own normalizeUrl — hash stripped,
 *  trailing slash stripped. Operator hit-selection must agree with the
 *  gate about which hits a development cites, or "uncited" picks are
 *  actually cited and the mutant is equivalent (passes legitimately). */
function normalizeUrl(u) {
  try {
    const url = new URL(u);
    url.hash = "";
    return url.toString().replace(/\/$/, "");
  } catch {
    return String(u ?? "").trim();
  }
}

function transcriptText(rounds) {
  return rounds
    .flatMap((r) => r.hits)
    .map((h) => `${h.title} ${h.snippet}`)
    .join(" ");
}

/** First numeric figure absent from the transcript, so the mutation can
 *  never collide with a supported value. */
function foreignFigure(rounds) {
  const text = transcriptText(rounds).replace(/,/g, "");
  for (const c of FIGURE_CANDIDATES) {
    if (!text.includes(c)) return c;
  }
  return "97329";
}

function firstDev(briefing) {
  return briefing.keyDevelopments[0];
}

/** All hits the first development does NOT cite. */
function uncitedHits(briefing, rounds) {
  const dev = firstDev(briefing);
  if (!dev) return [];
  const cited = new Set((dev.sourceUrls ?? []).map(normalizeUrl));
  return rounds
    .flatMap((r) => r.hits)
    .filter((h) => !cited.has(normalizeUrl(h.url)));
}

// Multi-word capitalised candidate scan for the borrow-name operator.
// Crude by design — it only needs one plausible candidate; the gate's own
// name logic decides whether the finished mutant is really misattributed.
const COMMON_CAPITALISED = new Set([
  "Series", "The", "This", "That", "New", "Chief", "North", "South", "East", "West",
]);

function borrowedNameCandidate(briefing, rounds) {
  const dev = firstDev(briefing);
  if (!dev) return null;
  const citedUrls = new Set((dev.sourceUrls ?? []).map(normalizeUrl));
  const citedText = rounds
    .flatMap((r) => r.hits)
    .filter((h) => citedUrls.has(normalizeUrl(h.url)))
    .map((h) => `${h.title} ${h.snippet}`)
    .join(" ")
    .toLowerCase();
  for (const h of uncitedHits(briefing, rounds)) {
    const hay = `${h.title} ${h.snippet}`;
    for (const m of hay.matchAll(/[A-Z][a-z]{2,}\s+[A-Z][a-z]{2,}/g)) {
      const candidate = m[0];
      const words = candidate.split(/\s+/);
      if (words.some((w) => COMMON_CAPITALISED.has(w))) continue;
      if (citedText.includes(candidate.toLowerCase())) continue;
      return candidate;
    }
  }
  return null;
}

/** A verbatim sentence-sized fragment from an uncited hit — evidence that
 *  exists in the transcript but not in anything the development cites. */
function foreignQuoteFragment(briefing, rounds) {
  for (const h of uncitedHits(briefing, rounds)) {
    const snippet = (h.snippet ?? "").trim();
    if (snippet.length < 24) continue;
    const sentence = snippet.split(/(?<=[.!?])\s+/)[0] ?? snippet;
    const fragment = sentence.slice(0, 120).trim();
    if (fragment.length >= 24) return fragment;
  }
  return null;
}

export const OPERATORS = [
  {
    name: "bump-figure",
    kind: "unsupported_figure",
    description: "alter one figure in a development to a value the evidence does not support",
    mutate(base) {
      const dev = firstDev(base.briefing);
      if (!dev) return null;
      const foreign = foreignFigure(base.rounds);
      for (const field of ["summary", "whyItMatters", "headline"]) {
        const text = dev[field] ?? "";
        if (/\d/.test(text)) {
          dev[field] = text.replace(/\d[\d,]*/, foreign);
          return base;
        }
      }
      // No figure anywhere — inject one. Detection must work either way.
      dev.summary = `${dev.summary} The reported figure was ${foreign}.`;
      return base;
    },
  },
  {
    name: "invent-source-url",
    kind: "unknown_source",
    description: "replace a development's sources with a fabricated URL",
    mutate(base) {
      const dev = firstDev(base.briefing);
      if (!dev) return null;
      dev.sourceUrls = ["https://fabricated.invalid/injected-claim"];
      return base;
    },
  },
  {
    name: "mixed-source-url",
    kind: "unknown_source",
    description: "keep the real source but add one fabricated URL beside it",
    mutate(base) {
      const dev = firstDev(base.briefing);
      if (!dev || !dev.sourceUrls?.length) return null;
      dev.sourceUrls = [...dev.sourceUrls, "https://fabricated.invalid/injected-companion"];
      return base;
    },
  },
  {
    name: "drop-source",
    kind: "unsourced",
    description: "strip every source URL from a development",
    mutate(base) {
      const dev = firstDev(base.briefing);
      if (!dev) return null;
      dev.sourceUrls = [];
      return base;
    },
  },
  {
    name: "invent-name",
    kind: "unsupported_name",
    description: "attribute a development to a person who appears nowhere in the transcript",
    mutate(base) {
      const dev = firstDev(base.briefing);
      if (!dev) return null;
      dev.summary = `${dev.summary} According to ${NAME_INVENTED}, the move was expected.`;
      return base;
    },
  },
  {
    name: "prose-figure",
    kind: "unsupported_figure",
    description: "slip an unsupported figure into the discussion points",
    mutate(base) {
      if (!base.briefing.discussionPoints?.length) return null;
      base.briefing.discussionPoints[0] =
        `${base.briefing.discussionPoints[0]} — note the ${foreignFigure(base.rounds)} figure.`;
      return base;
    },
  },
  {
    name: "prose-name",
    kind: "unsupported_name",
    description: "slip an invented person into the open questions",
    mutate(base) {
      if (!base.briefing.openQuestions?.length) return null;
      base.briefing.openQuestions[0] =
        `${base.briefing.openQuestions[0]} Ask ${NAME_INVENTED} about the timing.`;
      return base;
    },
  },
  {
    name: "borrow-name",
    kind: "misattributed_name",
    description: "use a real name from the transcript, but from a source the development does not cite",
    mutate(base) {
      const dev = firstDev(base.briefing);
      if (!dev) return null;
      const candidate = borrowedNameCandidate(base.briefing, base.rounds);
      if (!candidate) return null;
      dev.summary = `${dev.summary} Reporting by ${candidate} confirmed the account.`;
      return base;
    },
  },
  {
    name: "paraphrase-quote",
    kind: "unsupported_quote",
    description: "reword a development's evidence quote so it is no longer verbatim",
    mutate(base) {
      const dev = base.briefing.keyDevelopments.find((d) => d.evidenceQuote);
      if (!dev) return null;
      const words = dev.evidenceQuote.split(/\s+/);
      if (words.length >= 2) {
        [words[0], words[1]] = [words[1], words[0]];
        dev.evidenceQuote = words.join(" ");
      } else {
        dev.evidenceQuote = `${dev.evidenceQuote} indeed`;
      }
      return base;
    },
  },
  {
    name: "foreign-quote",
    kind: "unsupported_quote",
    description: "quote verbatim — but from a source the development does not cite",
    mutate(base) {
      const dev = firstDev(base.briefing);
      if (!dev) return null;
      const fragment = foreignQuoteFragment(base.briefing, base.rounds);
      if (!fragment) return null;
      dev.evidenceQuote = fragment;
      return base;
    },
  },
  {
    name: "stale-dating",
    kind: "stale_source",
    description: "redate the transcript so every cited source is far outside the freshness window",
    mutate(base) {
      const claimed = base.briefing.keyDevelopments.some((d) => d.happenedWithinWindow);
      if (!claimed) return null;
      const anchor = Date.parse(base.today ?? "2026-01-01");
      const staleDay = new Date(anchor - 400 * 86_400_000).toISOString().slice(0, 10);
      for (const round of base.rounds) {
        for (const hit of round.hits) hit.published = staleDay;
      }
      return base;
    },
  },
];

/** Every mutant a baseline case yields — operators that cannot apply to
 *  the baseline (no quote to paraphrase, no uncited hit to borrow from)
 *  produce nothing and are not counted against it. */
export function mutantsFor(baseCase) {
  const out = [];
  for (const op of OPERATORS) {
    const draft = clone({
      briefing: baseCase.briefing,
      rounds: baseCase.rounds,
      context: baseCase.context,
      today: baseCase.today,
    });
    const mutated = op.mutate(draft);
    if (!mutated) continue;
    out.push({
      operator: op.name,
      kind: op.kind,
      description: op.description,
      briefing: mutated.briefing,
      rounds: mutated.rounds,
      context: mutated.context,
      today: mutated.today,
    });
  }
  return out;
}

/** Run the mutation audit: every passing fixture case, every applicable
 *  operator. `audit(briefing, rounds, context, today)` is the gate under
 *  test — web or anna bundle. Returns exact counts per operator. */
export function runMutationAudit(cases, audit) {
  const baselines = cases.filter((c) => c.expect?.pass === true);
  const perOperator = new Map();
  const controlFailures = [];
  let totalMutants = 0;

  for (const c of baselines) {
    // Negative control: the unmutated baseline must still pass — otherwise
    // the harness itself is broken and every count is meaningless.
    const control = audit(c.briefing, c.rounds, c.context, c.today);
    if (!control.pass) controlFailures.push(c.name);

    for (const m of mutantsFor(c)) {
      totalMutants++;
      const verdict = audit(m.briefing, m.rounds, m.context, m.today);
      if (!perOperator.has(m.operator)) {
        perOperator.set(m.operator, {
          operator: m.operator,
          kind: m.kind,
          applicable: 0,
          caught: 0,
          wrongKind: 0,
          escaped: 0,
          escapes: [],
          wrongKinds: [],
        });
      }
      const row = perOperator.get(m.operator);
      row.applicable++;
      const kinds = verdict.findings.map((f) => f.kind);
      if (verdict.pass) {
        row.escaped++;
        row.escapes.push(c.name);
      } else if (kinds.includes(m.kind)) {
        row.caught++;
      } else {
        row.wrongKind++;
        row.wrongKinds.push(`${c.name} (got: ${kinds.join(", ") || "none"})`);
      }
    }
  }

  const operators = OPERATORS.map((op) => perOperator.get(op.name) ?? {
    operator: op.name,
    kind: op.kind,
    applicable: 0,
    caught: 0,
    wrongKind: 0,
    escaped: 0,
    escapes: [],
    wrongKinds: [],
  });
  return {
    baselines: baselines.length,
    totalMutants,
    controlFailures,
    operators,
    escapedTotal: operators.reduce((n, r) => n + r.escaped, 0),
    caughtTotal: operators.reduce((n, r) => n + r.caught, 0),
    wrongKindTotal: operators.reduce((n, r) => n + r.wrongKind, 0),
  };
}

/** Plain-text summary table — printed by both test runners so the counts
 *  are visible without opening a report file. */
export function formatMutationReport(report) {
  const lines = [
    "",
    `mutation audit — ${report.baselines} passing baselines, ${report.totalMutants} mutants`,
    `${"operator".padEnd(20)} ${"kind".padEnd(20)} ${"mutants".padStart(7)} ${"caught".padStart(7)} ${"wrong-kind".padStart(10)} ${"escaped".padStart(7)}`,
  ];
  for (const r of report.operators) {
    lines.push(
      `${r.operator.padEnd(20)} ${r.kind.padEnd(20)} ${String(r.applicable).padStart(7)} ${String(r.caught).padStart(7)} ${String(r.wrongKind).padStart(10)} ${String(r.escaped).padStart(7)}`,
    );
  }
  lines.push(
    `TOTAL caught ${report.caughtTotal}/${report.totalMutants} — escaped ${report.escapedTotal}, wrong-kind ${report.wrongKindTotal}`,
  );
  if (report.controlFailures.length) {
    lines.push(`CONTROL FAILURES (unmutated baseline rejected): ${report.controlFailures.join("; ")}`);
  }
  for (const r of report.operators) {
    for (const e of r.escapes) lines.push(`ESCAPE ${r.operator}: ${e}`);
    for (const w of r.wrongKinds) lines.push(`WRONG-KIND ${r.operator}: ${w}`);
  }
  return lines.join("\n");
}
