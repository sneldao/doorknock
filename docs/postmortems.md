# Post-mortems — what the finished contests taught us (2026-12-15)

Doorknock entered five timeboxed opportunities in Nov 2026. Four are
finished, including Kane (November edition results announced after the
first version of this doc); Anna's builder program runs to Mar 2027 and
is still in review.
**Doorknock did not podium in any finished, judged contest.** This doc
records the outcomes, the winning projects' repositories, the patterns
worth inheriting, and the improvements shipped from them. Kane
November-edition analysis added 2026-12-23.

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

### Kane CLI Online Hackathon — November edition, results announced (updated 2026-12-23)

196 projects. **🥇 Dailies · 🥈 DappSentinel · 🥉 ReturnTrip.**
Both of our entries — Doorknock and the sister EnigmaGift submission
(`~/Dev/products/enigmagift`) — appear on the showcase; neither placed.
Winner details verified 2026-12-23 from the showcase, the project pages
and the winners' repos. (The widely cited TestMu winners blog —
demo.studio, GuardianKane, KANE vs. ABLE — is the *earlier August
edition*; the in-person Hack Day SF is a separate event.)

- 🥇 **Dailies** (solo, Claude Code) — test-driven AI video editor.
  You write a storyboard; Kane turns each line into a check; Claude Code
  renders the video; Kane judges every frame of every cut in real
  Chrome; a **Stop hook physically blocks Claude from finishing** until
  all checks pass. Ships as a Claude plugin, npm CLI (`@usedailies/cli`)
  and hosted app; zero-credential judge access (hosted replay, Kane runs
  on their server); per-check credit costs published; every Kane round
  saved in `docs/kane-runs/`.
- 🥈 **DappSentinel** (solo, Claude Code) — pre-launch security gate for
  dApp frontends. Novel capability: a test wallet records the
  transaction the site asks you to sign and compares it to what Kane
  read on the screen ("what you see is what you sign"). Proof from the
  wild: real bugs in third-party code (Polaris #118, Spark), a mutation
  test scoring **11/11 with exact counts**, 11 live mainnet dApps
  checked. Fixer is sandboxed — Claude can edit the site but **never the
  checks**; after 3 rounds it hands over to a human. Reported **two bugs
  in Kane CLI itself** (#239 confirmed by the Kane team). One-line
  install: npm or GitHub Action.
- 🥉 **ReturnTrip** (team of 2, Claude Code) — export/re-import data
  integrity prover. Reproduced a real shipped OSS bug (Sure PR #4754 —
  re-import flips every amount): **250/250 amounts flipped, caught 2/2**
  at the pre-fix commit, clean 2/2 after the fix. Kane drives the
  browser; a **deterministic comparator against a trusted source**
  decides the verdict ("Kane can't know which data is right"). Only a
  clean rerun on fresh data counts as fixed; per-fix cost published
  ($0.19, 25s).

**What the winners did that we didn't** — scored against the published
dimensions (Ships / Verified / Closed loop / Craft):

1. **Kane is the product, not a gate.** Every winner is an installable
   developer tool whose core value *is* Kane-powered verification. The
   Craft dimension asks "would a developer want to install this
   tonight?" — judges were three TestMu engineers. Our entries used Kane
   as a gate on products aimed at non-developer users (meeting briefs,
   consumer gifts); there was nothing a judge could `npm install`.
2. **The loop was enforced on the agent, not triggered by the operator.**
   Winners used Claude Code Stop hooks: the agent cannot say "done"
   while Kane is red, and the failure comes back as the block reason.
   Doorknock's loop is operator-triggered (`/api/verify`); EnigmaGift's
   gate blocks deploys but not agent completion. This is the same
   lesson as "unattended beats operator-triggered" below, one level
   deeper.
3. **Fixer/check isolation.** Winning loops sandbox the fixing agent
   (Read/Edit on the app, no write access to the checks) so it can't
   pass by weakening the test. Neither of our loops had anti-cheat
   isolation.
4. **Proof from the wild, quantified.** Winners demonstrated catches on
   bugs they didn't plant: real OSS bugs reproduced at exact commits,
   mutation tests with exact counts, per-fix dollar costs. Doorknock's
   catch story was self-sabotage (`DOORKNOCK_SABOTAGE`); EnigmaGift's
   deadline-day catches were mostly test-authoring drift — our own
   submission docs admitted both.
5. **Zero-friction judge access.** Winners: no credentials needed,
   hosted session viewers, recorded replays, one-line installs.
   Doorknock needed judge-supplied Tavily/LLM keys behind a cold-starting
   Sprite. EnigmaGift's verified scope was credential-free, but its demo
   video was 1:53 against the stated 3–5 minute expectation, uploaded
   unlisted on deadline day.
6. **Multi-role Kane + sponsor engagement.** Dailies used Kane as check
   author, judge *and* signoff; DappSentinel as gate, recorder,
   explorer, inspector and re-checker — and filed two confirmed bugs
   against Kane itself. We used Kane in one role: replaying a browser
   suite.

### Zapier Build Week — finished 29 Nov 2026, unjudged by design

No prizes or winners. Doorknock's post (Calendar → audited brief →
Gmail) drew 23 views and one community reply. Value was product proof,
not distribution — as the plan predicted.

### Build with Viktor — not finished at time of writing

Entries close Tue 15 Dec 2026, 23:59 Pacific; views read Wed 16 Dec
12:00 Amsterdam; winners announced Fri 18 Dec. See
[`plan/viktor-challenge.md`](plan/viktor-challenge.md).

## Winning repositories (verified 2026-12-15; Kane Nov rows added 2026-12-23)

| Project | Repository | Contest |
| --- | --- | --- |
| Terkini | <https://github.com/aimanmalib/terkini> | Global AI — Tavily 🥇 |
| LumaSuri | <https://github.com/dioxaaa/lumasuri> | Global AI — Tavily 🥈 |
| FreshGate | <https://github.com/Aarush-300/FreshGate> | Global AI — Tavily 🥉 |
| Airlock | <https://github.com/FilippoGalli001/airlock> | Hacksgiving 🥇 |
| Commander Commander Commander | <https://github.com/eliseworthy/mtg-coach> | Hacksgiving 🥈 |
| ONE, 1.0 FM | <https://github.com/tmoody1973/station-of-one> | Hacksgiving 🧔 |
| Dailies | <https://github.com/useDailies/dailies> | Kane (Nov ed.) 🥇 |
| DappSentinel | <https://github.com/Guzman0/DappSentinel> | Kane (Nov ed.) 🥈 |
| ReturnTrip | <https://github.com/winsznx/returntrip> | Kane (Nov ed.) 🥉 |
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
| **ONE 1.0 FM:** unattended hourly loop (cron → Sprites exec API), control-room page showing every decision, self-grading "Corrections" | Morning loop is operator-triggered (`sprite exec` by hand) | **Deployed 2026-12-23, differently:** the `digest-cron` sprite-env service runs the digest daily (13:00 UTC) entirely sprite-local — zero network surface, no wake endpoint to authenticate at all. Agenda comes from the keyed Convex watchlist (`scripts/watchlist.mjs`); empty watchlist = no-op; one brief per subject per ~20h; global cost breakers cap daily spend. |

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
| Unattended morning wake (ONE) | ✅ Shipped 2026-12-23 | Sprite-local `digest-cron` service — no public trigger exists, so nothing needed authenticating. Cost bounded by keyed watchlist + global breakers (see buildbreak.md) |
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
- **Unattended morning wake** — shipped 2026-12-23 as a sprite-local cron with zero network surface; remaining work is operator adoption (add watchlist subjects) and the manual email step, which stays operator-confirmed by design.
- **Anna UI freshness stamps** — the Anna bundle inherits the quote lock
  via its gate; freshness/receipt display there is future work.
- **Kane stop-hook gate for this repo's own development** (GuardianKane
  pattern) beyond the existing CI `kane-verify` check.

### Kane November-edition gaps (added 2026-12-23; implementation status updated 2026-12-23)

These come from the November winners (Dailies, DappSentinel, ReturnTrip);
see the outcomes section for evidence. Three shipped the same day they
were documented — they passed the user-value test independent of their
contest origin. The rest remain documented-not-shipped, deliberately.

**Implemented:**

- **Enforced, not operator-triggered, verify loop** — shipped in the send
  path rather than as an editor hook: `scripts/morning-brief.mjs` now
  treats a digest as undeliverable unless Kane browser verification
  passes (one FIXER repair allowed, exactly like the interactive loop).
  A red verdict after repair is archived with its `verify.sse` as
  evidence of refusal and the run throws — no brief ships red. The
  explicit escape hatch (`BRIEF_KANE_VERIFY=off`) is audited in
  metadata as `status: "bypassed"` rather than silent, and verification
  cost is disclosed in the digest itself (`Kane PASS · duration ·
  credits`, per ReturnTrip's cost-transparency pattern). The winners'
  Stop hook is Claude Code-native; the send-path refusal is the
  equivalent invariant for our stack, and it is arguably stronger — it
  binds the artifact, not the agent's mood.
- **Proof against unplanted bugs** — shipped as a mutation harness
  (`tests/mutation-operators.mjs`) run verbatim against both gate
  implementations: 218/218 mutants caught, zero escapes, zero
  wrong-kind catches. It immediately found a real detection hole the
  49 contract fixtures had never seen — a fabricated URL hiding behind
  a genuine citation escaped 29/29 — which is now fixed in both gates
  and pinned by fixture #50. Numbers and method in `docs/eval.md`.
- **Zero-credential judge/reader access** — shipped as
  `/evidence/<runId>`: a server-rendered evidence record recomputed
  from the sealed run — audit verdict and findings, the Kane browser
  verification record (status, duration, credits, repairs, watch link),
  the tamper-evident receipt status, freshness bands, sealed sources,
  and the uncertain items — needing no login for shared-desk briefs and
  no keys at all. Kane verdicts now persist on the run itself
  (`setRunKane`, metadata-only so the receipt stays valid), so the
  record outlives the terminal that produced it. Digest recipients get
  the link inline; the brief UI links it from the trust box.

**Still documented, not implemented:**

- **Fixer/check isolation** — the fixing agent gets write access to the
  app but never to the checks, so it cannot pass by weakening them.
  Prerequisite for a fully autonomous repair loop; premature while a
  human still drives the FIXER prompt.
- **Multi-role verification** — the verifier generates checks from the
  spec, judges, and signs off, rather than only replaying a fixed suite.
- **Compliance discipline** — EnigmaGift's demo was 1:53 against the
  stated 3–5 minute expectation and was packaged in the final 30
  minutes; deadlines and format requirements are part of the score.
