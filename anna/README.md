# Doorknock — Anna App

**Meetings that know each other.** A bundle-only Anna App (no executas):
meetings group into series — a thread per counterparty with a visible
timeline, aggregated open work, and a decision log. Prepare an agenda and
question playbook, check your own pasted evidence, run the meeting on a
real timer, record decisions and owned actions, and carry open work into
the next meeting — loudly, with a preview of exactly what carries. Calendar
interop is .ics both directions plus invite paste-parsing: no account is
ever connected. Research (host `web.search` 30-day sweep → `llm.complete`
draft → auditor gate → saved source-audited briefing) is a separate,
confirm-first step that never runs on its own.

**Status:** v1.2 in development (transcript extraction, series-aware briefs, living calendar interop, attendee research) — the connected-series release responding to the v1.0.x review feedback ("too limited in scope", 21 December 2026). v0.2.2 (app id 938, version 3110) was rejected on 14 December 2026 for **lack of standalone utility**; v1.0.2 was submitted 20 December 2026 and its review asked for a richer, more connected workflow. v1.1 is described in `../docs/meeting-workspace.md` — **not published, not submitted**; the [publishing standards](https://anna.partners/docs#apppublish) effective 9 December 2026 supersede the earlier review assumptions. The sections below still describe the existing bundle, but the release/submission history further down is kept for provenance only.

## Layout

```
bundle/
  index.html    static shell — workspace + research panes render before the host connects
  app.css       paper/ink visual language (system fonts only, no remote assets)
  workspace.css scoped .dk-workspace styles for the meeting desk/editor
  app.js        panes, host wiring, entry payload, checkpoint resume, cost confirm — DOM only
  workspace.js  meeting desk + editor UI (mountWorkspace; shared verbatim with the web app)
  meeting.js    shared meeting model — create/next/playbook/checkEvidence/ask/format/valid
  series.js     series model — groupSeries/digest/carryover/series-scoped ask
  ics.js        calendar interop — .ics parse/export round-trip + invite paste-parsing
  transcript.js epistemic transcript extraction — parse/prompt/chunk/verify/merge
  meeting-store.js  meetings/ storage adapters — Anna bucket and browser localStorage
  research-cost.js  upfront CU estimate for the optional research step
  brief.js      prompt builders, strict parsers, the run pipeline (no DOM)
  gate.js       the auditor — 1:1 port of ../src/lib/gate.ts, one contract
  recovery.js   doorknock/active-task checkpoint envelope + brief storage keys
  session.js    unwrap/storage helpers, withTimeout (no `scope` arg — the
                iframe Host API takes `{key}` / `{key, value}`; the app bucket
                needs no declaration)
test/
  gate.mjs      runs ../tests/gate-cases.json — the SAME fixture as the web app
  brief.mjs     parser + query-plan fallback cases
  recovery.mjs  checkpoint validation/resume/stale-id cases
  fake-anna.js  in-memory fake host (storage, web.search, llm.complete)
  smoke.mjs     end-to-end: form → run → gate → saved brief, via the pipeline
listing/
  logo.png      512×512 marketplace logo (Console → Upload)
  cover.png     1200×630 cover for the forum / launch post (from cover.svg)
  home-*, run-*, result-*   1280 / 390 captures replayed from the fake host
SUPPORT.md      support page — Console Support field
PRIVACY.md      data-handling page — Console Privacy field
```

The auditor contract is shared: `../src/lib/gate.ts` and `bundle/gate.js`
must stay in sync, and changes are covered by cases in
`../tests/gate-cases.json`.

## Flow

The **meeting workspace** is the default surface; research is opt-in behind
an explicit confirmation. `?research=1` deep-links straight to the research
desk for regression checks.

1. **Desk** — meetings you saved, upcoming first, with search, open
   follow-ups, duplicate and "next meeting" (carries unresolved work only).
   A synthetic Northwind example and five kind playbooks seed an unsaved
   draft; nothing is written until "Save meeting".
2. **Editor** — Prepare (objective, people, agenda + live time budget,
   questions), Evidence (user-pasted excerpts checked for missing fields,
   unsafe URLs, quote mismatch, figure mismatch, duplicates, freshness),
   Meeting (per-item timer, check-off, notes, decisions, owned actions),
   Brief (formatted record, bounded local Ask, copy/print/Markdown).
3. **Optional research** — deliberate button only, from desk or Prepare.
   The form opens prefilled with the three reviewed fields; a CU estimate
   dialog (catalog-priced, labelled assumption-based, Energy conversion
   unconfirmed) must be confirmed before any `web.search`/`llm.complete`
   fires — on every attempt, retry and resume.
4. **Run feed** — one query-planning `llm.complete` (deterministic
   fallback), 1 identity + 3 news searches, one drafting `llm.complete`
   (+ one bounded long retry), auditor verdicts.
5. **Brief** — saved to `briefs/<ts>` + `briefs/last`; "Use in meeting"
   adds retained, cited developments as review-needed evidence to a
   meeting draft — never overwriting and never marked verified.
6. **Checkpoint** — `doorknock/active-task` seals the sweep; a `drafting`
   checkpoint offers Resume (no re-search) or Start over.
7. **Library** — saved briefs listed newest-first in the research pane;
   failures show a retry note and never block the desk or form.

Storage: `meetings/` keys hold workspace records (no automatic expiry,
confirmed deletion); `briefs/` + `active-task` remain separate and are
still used by the research path. None of the workspace flow is verified
against a real Anna host yet — see `../docs/meeting-workspace.md`.

## Tests

**Tier 1 — free, every change**

```bash
cd anna
npm install        # devDeps only (CLI for mountBundle, optional)
npm test           # node --test: gate fixture parity + parsers + recovery; smoke via fake host
npm run test:browser   # agent-browser QA on the fake host — no quota
anna-app validate --strict
(cd .. && bun test && bun run typecheck && bun run lint)   # shared gate contract
```

Browser QA without quota: `test/fake-host-server.mjs` serves the bundle
with a scripted fake host (`/__script`, `/__search-script`, `/__fault`,
`/__delay`, `/__dump`); `test/browser-qa.mjs` drives it with
agent-browser under the session name `doorknock-anna-qa`.

**Tier 2 — cheap, only when a prompt changes**

- UI/layout: `anna-app dev --mock-llm test/mock-llm.jsonl` (no quota;
  the plan call falls back to template queries — a real product path).
- Prompt quality without Anna quota: `node scripts/prompt-check.mjs` —
  runs the real prompt builders and parsers against an own-key model
  (see the script header for which key/env it needs).
- `anna-app dev` logged in uses real Anna models and **consumes account
  quota** — small batches only.

**Tier 3 — Anna Cloud Agent, once per release candidate**

Fixed checklist, each step in a NEW chat (context size drives cost):

1. Developer Console → Install the build; open a fresh chat and ask to
   prepare for a meeting with a real company.
2. Confirm the window opens via `open_app_view` with the subject
   prefilled and the visible reply is the fixed line only — no briefing
   content in chat.
3. Fill the remaining fields and Run; confirm the sweep feed, the
   "Source-traced" stamp and any Uncertain section.
4. Close the window mid-run, reopen it, Resume — confirm the saved brief
   reloads and no second sweep runs.

**Run log, 2026-11-24.** Ran on BYOK `anthropic/claude-haiku-5.5`: Anna-hosted
models are plan-gated on this account (`Quota exhausted`, then
`403 — An active plan is required`), so the chat path can only be exercised
through a paid BYOK provider here.

- **Step 2 proven with an explicit call.** Sending
  `open_app_view(app_id=938, payload={"subject":"Shopify","kind":"partnership"})`
  in the message produced the tool call ("Used 1 tool"), the window prefilled
  `subject="Shopify"` and `kind="partnership"`, and a visible reply that was
  exactly the fixed sentence. The payload → prefill → fixed-line contract
  works in a real Anna window.
- **Natural phrasing still failed on this model.** The same mention and
  addendum with "prepare for a meeting with Shopify tomorrow at 3pm about a
  partnership" produced coaching prose and no tool call. That is an
  instruction-following limit of Haiku 5.5, not a manifest or app defect —
  Anna's hosted defaults (Gemini 3.8 Flash, Qwen3.8 Flash) are materially
  stronger at tool-first compliance.
- **Mention ambiguity — unresolved, do not over-read failures.** Typing `#`
  and picking Doorknock leaves the composer value as `"#"` and exposed no chip
  node (`chipNodes: []`), so whether a picker mention actually attaches cannot
  be confirmed from the DOM. A natural-phrasing failure is equally consistent
  with an unattached mention as with the addendum being ignored.
- **Steps 3–4 not run.** No full Knock, no "Source-traced" stamp check, no
  resume test. Repeat all four steps on a hosted default model before claiming
  a Tier-3 pass.

## History — prior release and submission record (kept for provenance)

Everything below documents the rejected v0.x line and is **historical**: it
reflects how earlier versions were built, verified, and submitted — not the
v1.0 direction. Do not follow the resubmission runbooks as-is; the December
2026 publishing standards apply instead (see `../docs/meeting-workspace.md`).

## Platform versions (checked 2026-11-24)

| Surface | Current | This app |
|---|---|---|
| Anna platform | `1.1.0-beta.234` (20 Nov 2026) | — |
| `@anna-ai/cli` | `0.1.68` (npm latest) | `^0.1.68` |
| `@anna-ai/app-schema` / dispatcher | `0.36.0` | manifest `schema: 4` |
| `@anna-ai/app-runtime` (host SDK) | `0.29.0`, loaded via `/_sdk/latest/` | unpinned, always latest |

Nothing in beta.229–234 requires a change here: the app declares no Executas,
so the Deploy Gate is always open; it uses no `share.*`; `storage.quota` is
optional and not called. `storage.list` follows the documented `{prefix,
cursor}` → `{items, next_cursor}` contract (bounded at 5 pages) rather than
sending an undocumented `limit`.

## Before publish

- App id 938 (slug `doorknock`); identity cached in `.anna/app.json`.
- **Listing uploaded 2026-11-24** (Console → Listing, app 938): logo cropped
  by the platform to
  `https://cdn.anna.partners/production/app-logos/938-doorknock/20261124130244_b4949380.webp`;
  short description is `app.json`'s `tagline` ("Read the room before you walk
  in — a source-audited one-page brief.", 67 chars — see the note below on
  why it cannot be edited independently); long description is `app.json`
  verbatim (2,396 chars); homepage = the GitHub repo; support
  and privacy = `anna/SUPPORT.md` / `anna/PRIVACY.md`; cover =
  `listing/cover.png`; six screenshots (`home-1280`, `run-1280`,
  `result-shopify-1280`, `result-monzo-1280`, `home-390`,
  `result-shopify-390`) as raw GitHub URLs
  (`https://raw.githubusercontent.com/sneldao/doorknock/main/anna/listing/<file>`).
  The source assets stay in `listing/` for re-uploads. **The manifest
  `tagline` IS the listing's short description.** Any metadata PATCH (`apps
  push`, `apps publish`, `apps sync-meta`) sets the server's
  `short_description` to `tagline`, and `@anna-ai/app-schema` has no
  `short_description` field to send separately — so a Console-only edit to
  that field is reverted by the next publish (verified 2026-11-24: a
  no-op `sync-meta` with unchanged values still reset it). Keep `tagline`
  informative and ≤160 chars; it is currently "Read the room before you walk
  in — a source-audited one-page brief." (67). The public page is
  `https://anna.partners/store/@papa/doorknock` and 404s until the app is
  `PUBLISHED` (verified 2026-11-24: `PENDING_REVIEW` and `REJECTED` apps both
  return `{"detail":"Not Found"}`, while an `APPROVED` app renders), so the
  listing cannot be eyeballed in the store before approval.
  `test/capture-listing.mjs` replays `test/recordings/{shopify,monzo}.json`
  through the fake host (light scheme pinned) and writes the screenshots.
  The images are real model output (Reflection Beam, recorded 16 Nov 2026)
  replayed in a local host — not captured inside Anna. Listing images must
  not show a named private individual (companies only: Shopify, Monzo).
  Cover art for the forum/launch post: `listing/cover.png` (1200×630, from
  `cover.svg`). Support / privacy URLs point at `SUPPORT.md` and
  `PRIVACY.md` in this folder (\n  `https://github.com/sneldao/doorknock/blob/main/anna/SUPPORT.md`, same for
  `PRIVACY.md`) — use those in the Console Support and Privacy fields.
- `app.json` description now carries the data-source disclosure the review
  asked for (host-managed `web.search` + `llm.complete` only, no keys, no
  external DBs, runtime-only fetching, own-storage privacy). The Console
  long-description field already carries it verbatim, and `apps sync-meta`
  keeps that field in step with the manifest.
- One fresh-install Cloud Agent check: ask for "prepare for a meeting with
  <company>" and confirm the window opens prefilled and the run saves a
  brief (uses real quota — one chat only, per release checklist).

## Resubmission (v0.1.2 — answers the rejection)

1. **Listing complete — done 2026-11-24.** Logo uploaded and cropped by the
   platform; 6 screenshots (field max is 6, so `result-monzo-390` and
   `run-390` stay in-repo only); Support URL = `SUPPORT.md`, Privacy URL =
   `PRIVACY.md`, cover = `listing/cover.png`. Long description =
   `app.json` description (data sources, credentials: none, refresh:
   runtime-only per run, storage: own app bucket + brief library).
2. **Data sources clarified.** In-app too: the form carries a
   no-keys/no-background-refresh/own-storage note, the brief screen states
   the live sweep shape (1 identity + 3 last-30-day news searches, basic
   depth, via Anna managed search).
3. **Analysis failure fixed.** Two hardening changes since the reviewed
   build: (a) storage calls dropped the non-spec `scope: "user"` arg —
   iframe Host API is `{key}` / `{key, value}` on the own app bucket;
   (b) the draft parser clamps model over-runs (slice arrays to 6,
   truncate strings to cap, drop sourceless developments, coerce
   `"true"/"false"` flags) instead of failing the run — the auditor gate
   itself is untouched and still rejects untraceable claims.
4. **Cut and submitted — done 2026-11-24.** `anna-app apps publish` staged the
   working bundle (13 files, 7 deduped) and cut immutable v0.1.2
   (`version_id=2902`); `anna-app apps submit-review doorknock` moved it to
   `pending_review` and pinned the round to v0.1.2. `anna-app validate
   --strict` was green at cut time; `npm test` (gate + parser + recovery,
   33 smoke) and `npm run test:browser` were green.
5. **Fresh-install Cloud Agent pass — attempted 2026-11-24, partly blocked.**
   Chat turns on Anna-hosted models fail with `Quota exhausted` or `403 — An
   active plan is required`, so the pass ran on a BYOK provider (SandBase,
   `anthropic/claude-haiku-5.5`), which does bypass the plan gate.
6. **What the attempt proved.** The addendum is only injected when the app is
   `#`-mentioned through the composer picker — a typed `#Doorknock` is plain
   text and injects nothing. A bare mention also auto-opens the default view
   (`view.default`) with no payload, so an empty form is a normal arrival.
7. **Fixes shipped in v0.1.3** (`version_id=2905`): the manifest now leads with
   a FIRST ACTION RULE (call `open_app_view` in the same turn, never interview
   the user) plus a `user_message_prefix_template`; and the form now states
   what is missing instead of silently ignoring a submit with an empty
   subject — covered by the new browser-QA case "empty subject shows an
   inline error instead of a silent no-op".
8. **Search failures are no longer disguised as bad spelling** (v0.1.4,
   `version_id=2906`). `web.search` bills the main CU pool and answers
   `APP_QUOTA_EXCEEDED` once that pool is spent (`APP_NOT_GRANTED` means no
   subscription or web grant); the pipeline caught every search error and then told the person to "check the subject
   spelling". Each round now keeps its error, and the run distinguishes
   `search_failed` (every query failed), `search_partial` (some failed, none
   returned sources) and `no_hits` (calls succeeded, nothing recent found).
   Covered by two unit tests in `test/brief.mjs` and the browser-QA case
   "zero hits -> honest error, nothing saved". Confirmed live on v0.1.4: the
   real window shows "Anna's managed search failed for all 4 queries
   (APP_QUOTA_EXCEEDED) — that is an account or host problem, not the subject
   spelling. Check the Anna plan or quota, then retry."
