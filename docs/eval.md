# Evaluation — the auditor gate, measured on contract fixtures and injected mutations

Winner pattern inherited: Terkini published a full eval (`docs/EVAL.md` in
its repo — answer key written before any model answer was seen, precision /
recall per method, failures listed, false alarms included). Doorknock's
equivalent today is the shared gate fixture
[`tests/gate-cases.json`](../tests/gate-cases.json): 50 hand-built cases run
verbatim by both the web gate (`tests/gate.test.ts`) and the Anna bundle
gate (`anna/test/gate.mjs`), with no network, keys or models. Since the
November-hackathon winner analysis it is joined by a mutation harness
(`tests/mutation-operators.mjs`) that measures what fixtures cannot:
detection power against mistakes nobody wrote a case for.

## Numbers (2026-12-15)

| Measure | Value |
| --- | --- |
| Fixture cases | 50 |
| Expected PASS | 29 |
| Expected REJECT | 20 |
| Cases with repair expectations (kept / uncertain counts asserted) | 15 |

Finding kinds across the rejecting cases:

| Kind | Cases |
| --- | --- |
| `unsupported_figure` | 11 |
| `unsupported_name` | 10 |
| `unknown_source` | 6 |
| `unsupported_quote` | 2 |
| `misattributed_name` | 2 |
| `unsourced` | 1 |
| `outside_window` | 1 |
| `no_developments` | 1 |
| `stale_source` | 1 |

(A case can carry several kinds; counts are per-kind case totals.)

The three quote-lock cases added with the post-mortem improvements:
one verbatim quote passes, one paraphrased quote is rejected and repaired
to Uncertain, and one quote taken from a source the development does not
cite is rejected the same way.

## Mutation testing (2026-12-15)

Winner pattern inherited: DappSentinel published a mutation score (11/11
injected mistakes caught) instead of asserting detection power. Doorknock's
equivalent: `tests/mutation-operators.mjs` injects small, realistic defects
into passing baseline briefs — figure drift, name substitution,
misattribution, unsupported quotes, dropped citations, stale sources,
fabricated URLs — and counts how many the gate catches, with the exact
reject-vs-pass count as the score. The same harness runs verbatim against
both gate implementations.

| Measure | Web gate | Anna bundle gate |
| --- | --- | --- |
| Mutants injected | 218 | 218 |
| Caught (rejected or repaired away) | 218 | 218 |
| Escaped (mutant still passes) | 0 | 0 |
| Wrong kind (caught, but for the wrong reason) | 0 | 0 |

The harness already paid for itself once: the first run scored 189/189 on
the original operators, but adding the `mixed-source-url` operator — a
fabricated URL riding alongside a real one in the same development —
escaped **29/29**. The gate only checked unknown URLs when a development
cited *no* known source at all, so one genuine citation laundered any
number of invented ones. Both gate implementations were fixed (unknown
companions are now findings regardless of known citations), a contract
fixture now pins the rule, and the score is 218/218. That hole was
invisible to the contract fixtures precisely because nobody had thought to
write the case — which is the entire argument for mutation testing.

## How to recompute

```bash
bun test tests/gate.test.ts        # web gate — 50 fixture cases + unit tests
cd anna && node --test test/gate.mjs   # same fixtures, bundle gate
bun test tests/mutation.test.ts    # mutation harness, web gate — 218 mutants
cd anna && node --test test/mutation.mjs  # same mutants, bundle gate
```

## Honest limits

- These are **contract fixtures, hand-built to specify gate behaviour** —
  not a live evaluation. There is no answer key of real briefs labelled by
  humans, so these numbers are *not* precision/recall against ground truth
  and must not be quoted as such.
- The mutation score measures detection of *injected, single-point*
  defects against briefs that were otherwise clean. It says nothing about
  compounding errors, adversarial phrasing chosen to dodge the exact
  checks, or failure modes outside the operator set — the operators are
  public in the repo, so treat 218/218 as a floor on honest mistakes, not
  a ceiling on determined circumvention.
- A Terkini-grade eval (labelled live runs, per-model breakdown,
  false-alarm list) is future work; see
  [`postmortems.md`](postmortems.md) → remaining gaps.
- What the fixtures *do* prove: every documented gate rule — figures,
  names, misattribution, quote lock, staleness, one-evidence-standard
  repair — has a deterministic case that fails if the rule regresses, in
  both implementations.
