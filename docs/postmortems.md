# Post-mortems — what the finished contests taught us (2026-12-15)

Doorknock entered five timeboxed opportunities in Nov 2026. Four are
finished; one (Kane, November edition) has closed but not announced
winners; Anna's builder program runs to Mar 2027 and is still in review.
**Doorknock did not podium in any finished, judged contest.** This doc
records the outcomes, the winning projects' repositories, the patterns
worth inheriting, and the improvements shipped from them.

## Outcomes

### Global AI Hackathon (Geek Room × Bifrost/Tavily) — finished 29 Nov 2026

3,000+ builders, 450+ submissions, finals judged live on YouTube.

- **Bifrost track:** 🥇 vulcan ("RelayProof") · 🥈 Sunflower · 🥉 felix felicis
- **Tavily track:** 🥇 sasateguh (Terkini) · 🥈 dio2034 (LumaSuri) · 🥉 command liners (FreshGate)

Every Tavily winner is a narrow freshness/verification tool with one crisp
artifact. Doorknock (PS-05 brief + PS-04 Bifrost plugin, combined entry)
did not place.

### Fly.io Hacksgiving (Sprites) — results 2 Dec 2026

300+ submissions; $2,500 / $1,500 / $1,000.

- 🥇 **Airlock** (Filippo Galli) — untrusted documents opened in an
  egress-locked, credential-free Sprite, restored to checkpoint after
  every document; AI proposes, deterministic policy decides, human
  approves anything sensitive.
- 🥈 **Commander Commander Commander** (Elise Worthy) — a Magic sparring
  partner on a Sprite that remembers your habits between games.
- 🧔 **Weird Uncle Award: ONE, 1.0 FM** (Tarik Moody) — hourly agent
  newscast; a classifier + ordinary code (not the LLM) decides what airs;
  11 connectors, zero keys on the Sprite.

Doorknock-on-a-Sprite did not place. Its self-diagnosed handicaps
(prior-art eligibility risk, operator-triggered loop, org-only URL) are
recorded in [`plan/hacksgiving-sprites.md`](plan/hacksgiving-sprites.md).

### Kane CLI Online Hackathon — November edition closed 26 Nov, winners pending

Doorknock's edition ran 12–26 Nov 2026; as of 15 Dec the site still says
"Winners will be announced soon" — **no result to learn from yet.**
The widely cited TestMu winners blog (demo.studio, GuardianKane,
KANE vs. ABLE) is the *earlier August edition*, useful as pattern
evidence only. The in-person Hack Day SF is a separate event.

### Zapier Build Week — finished 29 Nov 2026, unjudged by design

No prizes or winners. Doorknock's post (Calendar → audited brief →
Gmail) drew 23 views and one community reply. Value was product proof,
not distribution — as the plan predicted.

### Build with Viktor — not finished at time of writing

Entries close Tue 15 Dec 2026, 23:59 Pacific; views read Wed 16 Dec
12:00 Amsterdam; winners announced Fri 18 Dec. See
[`plan/viktor-challenge.md`](plan/viktor-challenge.md).

## Winning repositories (verified 2026-12-15)

| Project | Repository | Contest |
| --- | --- | --- |
| Terkini | <https://github.com/aimanmalib/terkini> | Global AI — Tavily 🥇 |
| LumaSuri | <https://github.com/dioxaaa/lumasuri> | Global AI — Tavily 🥈 |
| FreshGate | <https://github.com/Aarush-300/FreshGate> | Global AI — Tavily 🥉 |
| Airlock | <https://github.com/FilippoGalli001/airlock> | Hacksgiving 🥇 |
| Commander Commander Commander | <https://github.com/eliseworthy/mtg-coach> | Hacksgiving 🥈 |
| ONE, 1.0 FM | <https://github.com/tmoody1973/station-of-one> | Hacksgiving 🧔 |
| demo.studio | <https://github.com/SamFelix03/demo.studio> | Kane (Aug ed.) 🥇 |
| GuardianKane | <https://github.com/18Abhinav07/adventures-with-kane> | Kane (Aug ed.) 🥈 |

Not identified with confidence (do not inherit from lookalikes): Team
Vulcan's "RelayProof" (two unrelated projects share the name), Sunflower,
felix felicis, and Christine Lall's KANE vs. ABLE (demo video only).

## Patterns inherited — and improvements shipped

| Winner pattern | Doorknock deficiency | Shipped |
| --- | --- | --- |
| **Terkini:** verdict stands only if the quote appears *word-for-word* in the source; published eval with precision/recall + failures | Gate checked figures/names in excerpts, but a development could paraphrase freely; no eval numbers | **Evidence-quote lock** — optional `evidenceQuote` per development must appear verbatim in a cited excerpt or the development fails audit (`unsupported_quote`, blocking) and repairs to Uncertain. Mirrored in the Anna bundle gate + parser. 3 new shared fixture cases. [`eval.md`](eval.md) added. |
| **LumaSuri:** freshness score bands + a **best-before date** per claim | Briefs showed a bare recency label; nothing said when a brief goes stale | **Freshness stamps** — deterministic band (`fresh` ≤7d / `aging` ≤30d / `stale` / `undated`) + `recheck by` date (newest cited source + 30d) per development on the brief and in the morning digest. Display-only; the gate's `stale_source` rule is unchanged. |
| **Airlock / RelayProof:** per-item tamper-evident record (`.airlock.json`, evidence receipts); policy tiers | Web runs left no verifiable fingerprint (only the morning script hashed artifacts) | **Run receipt** — SHA-256 over canonical {brief, uncertain, verdict, sealed sources, metadata, date}; shown on the brief, stored with the run, recorded in morning `metadata.json`. |
| **GuardianKane:** verification beyond the scripted test (ad-hoc defect sweep); demo.studio: Kane as runtime + gate, `/verified` evidence page | Kane loop was a scripted render audit; freshness/receipt surfaces had no browser assertion | Brief-flow Kane test now also asserts freshness/recheck-by and the receipt line render. A true stop-hook gate for repo development remains open (CI `kane-verify` already gates merges). |
| **ONE 1.0 FM:** unattended hourly loop (cron → Sprites exec API), control-room page showing every decision, self-grading "Corrections" | Morning loop is operator-triggered (`sprite exec` by hand) | **Documented, not deployed:** the pattern is a cron worker calling the Sprites exec API on a schedule (see `station-of-one` README). Needs an auth/cost decision before Doorknock exposes a wake trigger — `/api/brief` is unauthenticated. |

## Cross-contest lessons

1. **Win with the sponsor's primitive, not adjacent to it** — FreshGate as
   a Bifrost plugin, Airlock/ONE exploiting Sprite isolation + connectors,
   demo.studio making Kane the product's hands.
2. **One-sentence, demoable artifact beats a platform** — a quote + date,
   a wiped untrusted document, a radio station for one listener.
   Doorknock's brief now carries its own one-line trust surfaces
   (freshness band, receipt) to close part of that gap.
3. **"Agents propose, code disposes" is validated taste** — Airlock, ONE,
   and every Tavily winner are proof/freshness gates. The thesis was
   right; packaging, scope and sponsor centrality were the gaps.
4. **Unattended beats operator-triggered** in agent contests.

## Implementation results (2026-12-15, verified)

**Not all lessons are implemented.** Three patterns shipped in code and
are covered by tests in both implementations; the rest are documented
here as deferred, with reasons. Status checked against the working tree
on 2026-12-15:

| Lesson | Status | Evidence |
| --- | --- | --- |
| Evidence-quote lock (Terkini) | ✅ Shipped (web + Anna) | `unsupported_quote` in `src/lib/gate.ts` + `anna/bundle/gate.js`; 3 shared fixture cases; crew prompts require `evidenceQuote` |
| Freshness bands + recheck-by (LumaSuri) | ✅ Shipped (web + morning digest) | `src/lib/freshness.ts`, brief UI stamps, digest lines; unit tests in `tests/freshness.test.ts`. Anna UI display: ❌ deferred (below) |
| Run receipt (Airlock/RelayProof) | ✅ Shipped | `src/lib/receipt.ts`; brief footer, stored runs, morning `metadata.json`. Kane-repaired runs recompute freshness + receipt instead of inheriting stale ones (`src/app/api/verify/route.ts`) |
| Eval numbers (Terkini) | ⚠️ Contract fixtures only | [`eval.md`](eval.md): 49 cases (29 pass / 20 reject). No live labelled eval — deferred (below) |
| Kane as gate beyond scripted test (GuardianKane/demo.studio) | ⚠️ Partial | Brief-flow Kane test asserts freshness/receipt rendering; CI `kane-verify` gates merges. No repodev stop-hook — deferred |
| Unattended morning wake (ONE) | ❌ Documented only | Pattern recorded above; needs an authenticated-trigger decision (`/api/brief` is unauthenticated) |
| Replay page (Terkini) | ❌ Deferred | Recorded SSE exists under [`kane/`](kane/README.md); no replay UI |

Verification at time of writing: web `bun test` 81 pass, `typecheck` +
`lint` clean, production `build` succeeds; Anna `npm test` 89 pass +
33 smoke checks.

## Remaining gaps (not done here)

- **Live eval** (Terkini-grade): labelled real runs with precision/recall
  and a false-alarm list. Fixtures specify the contract; they are not a
  live accuracy claim ([`eval.md`](eval.md)).
- **Replay page** (Terkini pattern): recorded runs browsable without keys.
  Doorknock has recorded SSE evidence under [`kane/`](kane/README.md) but
  no replay UI.
- **Unattended morning wake** — needs an authenticated trigger decision.
- **Anna UI freshness stamps** — the Anna bundle inherits the quote lock
  via its gate; freshness/receipt display there is future work.
- **Kane stop-hook gate for this repo's own development** (GuardianKane
  pattern) beyond the existing CI `kane-verify` check.
