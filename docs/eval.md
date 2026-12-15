# Evaluation — the auditor gate, measured on its contract fixtures

Winner pattern inherited: Terkini published a full eval (`docs/EVAL.md` in
its repo — answer key written before any model answer was seen, precision /
recall per method, failures listed, false alarms included). Doorknock's
equivalent today is the shared gate fixture
[`tests/gate-cases.json`](../tests/gate-cases.json): 49 hand-built cases run
verbatim by both the web gate (`tests/gate.test.ts`) and the Anna bundle
gate (`anna/test/gate.mjs`), with no network, keys or models.

## Numbers (2026-12-15)

| Measure | Value |
| --- | --- |
| Fixture cases | 49 |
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

## How to recompute

```bash
bun test tests/gate.test.ts     # web gate — 49 fixture cases + unit tests
cd anna && node --test test/gate.mjs   # same fixtures, bundle gate
```

## Honest limits

- These are **contract fixtures, hand-built to specify gate behaviour** —
  not a live evaluation. There is no answer key of real briefs labelled by
  humans, so these numbers are *not* precision/recall against ground truth
  and must not be quoted as such.
- A Terkini-grade eval (labelled live runs, per-model breakdown,
  false-alarm list) is future work; see
  [`postmortems.md`](postmortems.md) → remaining gaps.
- What the fixtures *do* prove: every documented gate rule — figures,
  names, misattribution, quote lock, staleness, one-evidence-standard
  repair — has a deterministic case that fails if the rule regresses, in
  both implementations.
