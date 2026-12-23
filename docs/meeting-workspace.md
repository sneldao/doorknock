# Meeting workspace

Doorknock is an evidence-backed workspace for important meetings. Prepare an agenda and brief, run the meeting, and carry open work into the next conversation. Research is optional.

## What changed

Anna rejected v0.2.2 (app 938, version 3110) on 14 December 2026 for lack of standalone utility, not a new reproducible bug. The [publishing standards](https://anna.partners/docs#apppublish), effective 9 December 2026, supersede the earlier review assumptions.

**v1.0.2 was cut and submitted for review on 20 December 2026 — the app is `pending_review`.** The Tier-3 fresh-install pass ran on the real host before submission and is the verification record for everything below; see `docs/plan/anna-app-builder.md` for the run log. No Energy consumption figure is claimed anywhere in this document — CU consumption was measured, the CU↔Energy mapping remains unconfirmed.

v1.1 responds to the Anna review of v1.0.x: the single-meeting workflow was sound but the product read as thin because meetings were isolated artifacts. v1.1 adds the connective tissue: series memory, calendar interop without credentials, and cross-meeting answers — all client-side, all without new permissions.

## Series memory

Every meeting with the same counterparty is one **series**. Grouping is normalized-subject based ("Stripe partnership sync" joins "Stripe partnership"; "Acme — Q3 check-in" does not join "Stripe" — matching is conservative by design: a false merge is worse than a false split, and splits are visible).

- **The desk groups by series.** Each multi-meeting series renders as a thread: a timeline of meetings, how many are coming up, total open actions across the series, and how many of those are overdue (shown loudly, in red). One-off meetings sit in their own group below. A toggle switches back to the flat upcoming list.
- **The series digest panel** (per series, expandable) shows the aggregated truth: every open action with its age in days and overdue state, every unanswered question, and the decision log in meeting order. Nothing here needs a model — it is a deterministic rollup over your own records.
- **Ask is series-aware.** In a meeting that belongs to a series, bounded local Ask can answer "what did we decide?", "what is outstanding?", "when did we last meet?" across the whole thread — still zero model calls, still only from your own data.
- **Carryover is loud.** Starting the next meeting no longer silently preloads: a dialog shows exactly what would carry — unresolved actions (with age), unanswered questions, and last meeting's decisions — each with a checkbox, before anything is created. In series view the same dialog can draw from the whole series pool, not just the previous meeting.

## Calendar interop without credentials

Anna apps cannot hold calendar OAuth grants, and Doorknock's design center is that no account is ever connected. v1.1 instead implements full ICS interop both directions — files and text move with the user, never with the app:

- **Import .ics** — paste or upload calendar content. Multi-event files, attendee lists, descriptions and locations are parsed; RRULE recurrence is detected and surfaced as a recurrence hint. Everything goes through a review screen before saving: each event is matched against existing series by subject (join suggestions are shown, never forced), editable, and individually includable or excluded.
- **Paste a calendar invite** — the plain-text or HTML of a calendar-invite email parses into a draft prefill: subject, time, location, people.
- **Export .ics** — any meeting exports back to a calendar file, round-trip verified (export → parse yields the same event).

## What did not change

The single-meeting workflow, the evidence checker, the 0-Energy manual path, storage layout (`meetings/` keys, Anna host-managed), and the confirm-first research pipeline are unchanged. Series features are pure computation over existing meeting records — they add no network traffic, no model calls, and no new storage.

## v1.2 — the trust workflow

v1.2 answers the deeper finding from competitive research (`docs/research/meeting-products-gap-analysis.md`): the mass user behavior adjacent to every meeting tool is paste-transcript-into-a-chatbot, and its failure mode is trust — extraction without provenance, invented owners, uncertainty smoothed over. v1.2 makes Doorknock the place where that workflow is done rigorously.

### Transcript extraction with mechanical verification

Paste a meeting transcript (Zoom, Meet, Otter, Granola exports — speaker labels and timestamps are picked up automatically) into the meeting record. Extraction is confirm-first with an upfront CU estimate, exactly like research. Every extracted item — decision, action, open question, key point — must carry a verbatim evidence quote from the transcript, and the app **mechanically checks each quote against the transcript text**. Items whose evidence cannot be found verbatim are shown as unverified and excluded by default — never silently dropped, never presented as sourced. The review screen shows everything before anything enters the record; accepted items merge with their provenance attached, visible in the editor forever after (expandable "from transcript" evidence). Long transcripts extract in overlapping chunks automatically. Extraction makes no searches — the transcript is the only input.

Epistemic status is conservative by construction: only explicit agreement extracts as "decided" — suggestions and tentative directions are "proposed", and missing or garbled status degrades toward the weaker claim, never the stronger.

### Series-aware briefs

A research brief on a counterparty you have met before now leads with **your own history** — a deterministic rollup (never model-generated, labelled "not web research"): meetings held and scheduled, open actions with ages and overdue states, unanswered questions, and what was decided last time. This is the half of preparation no web search can produce, and it costs nothing — pure computation over your own records.

### Living calendar interop

Re-importing a calendar export no longer duplicates: events match by their calendar UID. Unchanged events are shown as already-imported and excluded by default; changed events are offered as updates that merge **scheduling fields only** — time, people, duration — while your notes, evidence, decisions and actions are never touched. The calendar connection stays alive instead of being a one-shot import.

### Attendee-aware research

The research form accepts who else is in the room. Query planning covers named attendees within the existing search budget, the confirm dialog discloses them verbatim before anything runs, and the drafting prompt connects research to the people present — without inventing roles or facts beyond the sources. Launching research from a meeting prefills attendees for your review; notes, evidence, agenda and decisions still never cross into a research request.

## Review checklist additions (v1.2)

20. Paste the sample transcript into a meeting; confirm the estimate dialog appears before any model call and discloses the cost in CU.
21. Confirm extraction; check every item shows "in transcript" and the evidence quote expands to verbatim transcript text.
22. Confirm an item whose evidence was fabricated shows "unverified" and is excluded from the default selection. (The QA harness scripts exactly this case.)
23. Merge; confirm decisions carry [decided]/[proposed] status, actions carry owners, and re-opening the meeting still shows the "from transcript" provenance chips.
24. Run a research brief on a subject with saved meetings; confirm the brief leads with "Your history" — open items, overdue states, last decisions — labelled as not web research.
25. Import the same .ics twice: the second time shows "already imported — unchanged" and defaults to saving nothing. Change the event time in the .ics and re-import: the row offers an update, and saving it updates the existing meeting in place without touching your decisions.
26. Research with attendee names: confirm the confirm dialog discloses them, and check at least one search query targets the attendees (visible in the run feed).

---

## Review checklist additions (v1.1)

11. Create two meetings on the same subject; confirm the desk groups them into one series with a timeline.
12. In the older meeting, leave an action open past its due date; confirm the series shows it overdue in red, with its age.
13. Open the series digest; confirm open actions, unanswered questions, and the decision log aggregate across both meetings.
14. In a series meeting, Ask "what did we decide?" — confirm the answer cites decisions from both meetings, with zero model/search calls.
15. Start the next meeting; confirm the carryover dialog lists unresolved work before anything is created; uncheck one item, confirm it does not carry.
16. Import a two-event .ics; confirm the review screen matches one to the existing series and the other as new; exclude one, confirm only the included event saves.
17. Paste a calendar-invite email; confirm the draft prefills subject, time, people.
18. Export a meeting as .ics; re-import the export; confirm the event round-trips.
19. Verify steps 11–18 issue zero `web.search`/`llm.complete` calls.

---

---

## One meeting, no model

The core workflow needs no AI call at all. From a clean, empty app:

- Create a meeting — e.g. *partnership with Stripe* — with editable **objective, people, agenda, time budget, and question playbook**.
- Attach evidence excerpts yourself: paste excerpts with citations (URL + quoted text) — as many as the meeting needs. Any quote or figure that cannot be matched to a cited excerpt is flagged and preserved as **needs review** — never silently dropped or presented as sourced.
- **Ask** is a bounded, local lookup over the meeting's own contents — no `web.search`, no `llm.complete`, no external brief call.
- Copy, print, or export the workspace as Markdown.
- **During the meeting:** start the timer, check off questions from the playbook as they are answered, and record decisions with an owner, action, and due date.
- **After:** close and reopen — the state is still there. Starting the next meeting carries over **unresolved work only** (open actions, undecided items); nothing else leaks forward.

## Evidence and limitations

- Citations are user-supplied. Doorknock checks that quoted material matches the excerpt it cites; it does not verify that the source itself is true.
- Flagged items are kept visible as needs-review rather than hidden — a flag is a prompt to check, not a guarantee the rest is correct.
- There is no third-party database. Evidence comes from what the user pastes in.

## Where your work lives

**Anna app:** meeting records are stored in the app's own bucket under the `meetings/` prefix — new keys, no automatic expiry, deleted only on explicit confirmed deletion. Storage is Anna host-managed, so reads and writes go over the host connection — they are not device-local. This is separate from the `briefs/` records and the `doorknock/active-task` run checkpoint: generated and resumed research runs are still stored there, and nothing is migrated. The manual path makes no model or search calls; host storage is the only network traffic.

**Web app:** manual meeting-workspace data lives in `localStorage` in the current browser profile. It is **not synced** — it does not leave the device, is not backed up, and is visible to anyone using the same browser profile (shared-device warning). It is unrelated to WorkOS accounts and Convex. It is also entirely separate from the AI brief desk: public guest runs and private signed-in runs are a different storage system with their own 24-hour retention.

## Optional research and Energy

Research is an **optional, explicit** step — it runs only after you review the dedicated research fields, and private notes are never transferred into a research request automatically. It reuses the existing Anna host-managed search pipeline (`web.search` + `llm.complete`); every attempt — including retries and resumes — requires confirmation first.

Consumption follows the official publishing-standard Energy bands:

- **0 Energy** — pure compute (the workspace core above).
- **1–5** — routine AI calls.
- **≤20** — the default ceiling for complex runs; **>20 requires a modal** confirmation.
- Estimates are shown **upfront and visually** as a **CU estimate — not a confirmed Energy figure** — computed from the host catalog pricing plus basic searches, with assumptions spelled out; no fabricated conversion rate or flat charge.
- Reported figures are a **three-run average with ±15% tolerance**.

How Anna's **CU quota** maps to the **Energy** bands is explicitly unconfirmed — do not equate them or claim a conversion until verified on a real host. Measured on the real host (20 December 2026): a full successful research run cost ~42 CU against the free plan's 250 CU/month base quota; two incomplete runs cost ~7.6 CU each. If CU mapped 1:1 to Energy, a full run would sit above the ≤20 Tier-2 band — the mapping is genuinely unknown and the in-app disclosure says so. The "3 release cycles then 14-day cooldown" question is answered empirically: `submit-review` accepted v1.0.2 on first use, so no cooldown applied to this app. No Energy consumption figure is claimed anywhere in this document.

## Review checklist

From a clean, empty app install:

1. Create a partnership meeting with Stripe; edit objective, people, agenda, time budget, and the question playbook.
2. Attach two excerpts with citations; confirm a deliberately unmatched quote or figure is flagged and preserved as needs-review.
3. Use bounded local Ask; confirm it answers only from workspace contents.
4. Copy, print, and export Markdown.
5. Start the timer; check off a question in the playbook.
6. Record a decision with an owned action and due date.
7. Close and reopen — state persists.
8. Start the next meeting — confirm only unresolved work carries over.
9. Verify no `web.search` or `llm.complete` fired during steps 1–8 (0-Energy path); on the web version, verify no external brief call is made.
10. Before any manual resubmission: verify real Anna credits/Energy on the host, listing assets, the published changes, and whether the resubmission cooldown applies.
