# Meeting workspace

Doorknock is an evidence-backed workspace for important meetings. Prepare an agenda and brief, run the meeting, and carry open work into the next conversation. Research is optional.

## What changed

Anna rejected v0.2.2 (app 938, version 3110) on 14 December 2026 for lack of standalone utility, not a new reproducible bug. The [publishing standards](https://anna.partners/docs#apppublish), effective 9 December 2026, supersede the earlier review assumptions.

**v1.0.2 was cut and submitted for review on 20 December 2026 — the app is `pending_review`.** The Tier-3 fresh-install pass ran on the real host before submission and is the verification record for everything below; see `docs/plan/anna-app-builder.md` for the run log. No Energy consumption figure is claimed anywhere in this document — CU consumption was measured, the CU↔Energy mapping remains unconfirmed.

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
