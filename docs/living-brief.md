# The living brief

The living brief turns one meeting record into a source inspector, an adjustable agenda, a meeting clock and a follow-up board. Doorknock composes [OpenUI Lang](https://www.openui.com/docs/openui-lang/renderer) programs locally from the record.

## The Other Side of the Table

A meeting can be missing a perspective even when its agenda is full. The Table stage opens the workspace: the decision sits in the middle of an illustrated table and seats represent evidence, not simulated people.

1. Compare a public statement with an individual experience. Follow the timestamp back to the original video, inspect the surrounding captions and check the other source. A possible tension is a question, not a verdict. One post cannot establish what customers generally think.
2. Edit and pin a question to the real meeting. Rehearse a possible response: scope a pilot, reduce cost or surface a blocker. Branches are hypothetical. Nothing becomes a decision merely by exploring a branch.
3. Adjust teams, support hours and capacity. Compute effort locally from visible assumptions, never model arithmetic. Confirm a feasible plan and its owner or assign the blocker instead. Save and reopen the same record; the follow-up includes only actual decisions and open actions.

### Boundaries

- Standalone (implemented): typed evidence and a clearly fictional example, local OpenUI composition, no key or network retrieval. The existing editor, research flow and Anna bundle stay independent.
- Connected (optional): on an evidence seat, “Find a public source” accepts a YouTube video or a Reddit search. Only the reviewed video ID or phrase goes to Monid, not the meeting. The server inspects a fixed tool, requires a zero-USD flat price and sends `maxCost: 0`. Only excerpts you choose to keep enter the meeting. No paid fallback.
- Assisted (implemented): the research writer may propose a small typed `tablePlan` (two retained evidence indexes, an open-question index, an initial tool). References are remapped to actually-retained rows on import and re-validated on read; dropped audit items drop the plan entirely. No additional model call manipulates a scenario.
- Verification: the production build passed the provider-free browser walkthrough, including save/reopen, the 120h to 80h adjustment, a disabled lookup, and mobile widths of 320 and 390 pixels. The 17 Monid fixture tests passed; live Monid and fresh model-generated suggestions remain unverified.

## Try it

```bash
bun install --frozen-lockfile && bun run dev
# open http://localhost:3000/?living=1
```

The example needs no keys or account. Drafts stay in memory until you save them to this browser profile's `localStorage`.

Six-stage example (the prefilled sentence is a fictional Northwind meeting):

1. **Open example →** — the intake sentence becomes a real meeting draft with five dated evidence excerpts, including two fictional seat sources.
2. **Table** (opens by default) — select a seat to read the clipping on it; compare the statement seat with the field-notes seat, pin the question, rehearse a response, and record an owned commitment or a blocker.
3. **Brief** — click a rail item to inspect the source clipping. The deliberately mismatched row ("50% vs 30%") is flagged and its pin is disabled; pin the clean "Setup time fell 40%" source — it jumps straight into the agenda.
4. **Plan** — lock a topic, choose 20 minutes and compare the two timelines. Locked slots hold their time. Apply or revert the proposal before saving or switching views.
5. **Meet** — the circular clock runs against real time; check off questions, type decisions, add owned actions.
6. **Follow-up** — decided vs outstanding in two columns, preview the follow-up email, **Save** — one localStorage record, reopened later it is the same meeting.

To try an archived research brief, open `/?run=sample`, choose **Use in meeting → Add to meeting**, then **Living brief ↗**. Imported claims need pasted excerpts before you can pin them. The archive predates layout suggestions, so it uses local ordering. For new drafts, a passing research audit also permits importing open questions and any available layout suggestion.

## How composition works

`src/lib/living-brief.ts` is pure: `composeLiving(meeting, stage)` emits an OpenUI Lang program such as

```
root = Canvas([p0, p1, p2, p3])
p0 = EvidenceRail([0, 1, 2])
p1 = SourceLens(2)
p2 = QuestionDeck()
p3 = AgendaPreview()
```

rendered by `@openuidev/react-lang@1.3.1`'s `Renderer` with a `createLibrary` of `defineComponent` panels behind a `Canvas` root — eight for the classic stages (EvidenceRail, SourceLens, QuestionDeck, AgendaPreview, TimeComposer, MeetingClock, DecisionBoard, FollowThrough) plus eight for the table stage (PerspectiveTable, SourceMoment, CompareSources, ConversationFork, PilotLab, BudgetLab, BlockerPlan, EmptySeat). The table stage is composed by `composeTable` in `src/lib/table.ts`; the interactive instruments bind `reactive` props to `$` variables. **Untrusted text never enters the program** — panel props carry only allowlisted component names and in-range integer indexes; all data lives in a React context. The "View OpenUI" foot shows the actual program for the current stage.

Ordering comes from two places: the deterministic rules in `composeLiving`/`composeTable` (evidence first when it exists, always in-bounds), and — when a research pass produced one — the model's advisory `livingLayout` array (validated against the enum, deduped, capped at 4) and `tablePlan` (bounds-checked, tool allowlisted, used only for its exact suggested pair). Both are optional and local composition works without them; the fictional example ships neither so it can never claim an AI ordering it didn't receive.

## Configuration

- The Monid seam is off by default. To try it, set `DOORKNOCK_MONID=1`, `MONID_API_KEY` (server-only) and `DOORKNOCK_MONID_ORIGIN` — the exact origin serving the page; for a local preview bind loopback and use e.g. `http://127.0.0.1:3217`. The route refuses forwarded clients on the loopback path and requires an authenticated user plus the exact configured origin on a deployment. Do not expose it behind a public proxy without the authenticated-origin path. Rate limit: 10 calls/minute per process, checked before any upstream inspect. See `.env.example`.

## Limits

- Web only (the Anna bundle exposes hooks but renders no Lang itself).
- One meeting record per draft, stored as `doorknock:meetings/<id>` in this browser profile — visible to anyone using it.
- Evidence checks (`checkEvidence`) are quote/freshness heuristics, not semantic verification.
- No sending: the follow-up preview is copy-only.
- Fixture responses are not live Monid results. An unexpected price or unsupported request schema stops the lookup.
- Opening and editing the living brief requires no research or inference. Optional research is a separate workflow; opening a citation visits the source site.

## Relevant files

- `src/lib/living-brief.ts` — pure model, `composeLiving`, `rebalance`, `adjustSlot`, pins, intake/example drafts
- `src/app/living-brief.tsx` / `.css` — the client view, OpenUI library + context, art direction
- `tests/living-brief.test.ts` — pure tests (rebalance, slider math, program safety, pins, schema)
- `docs/video/living-brief.mp4` — local demo walkthrough (not published)
- `docs/video/other-side-of-the-table.mp4` — raw provider-free recording of the Table walkthrough (60s, 1280×900, silent, no overlays; Monid stays disabled)
- `docs/video/living-desk-v2.mp4` — local design review (75s, 1280×900, silent). The fictional Northwind meeting shows the evidence warning, agenda pin, live clock, pilot adjustment, recorded agreement and saved dossier reopening. No live provider calls.
- `docs/video/living-desk-v4.mp4` — narrated review of the same footage, with music, desk sounds and selectable English captions. `living-desk-v4.srt` is the separate caption file. The narration uses ElevenLabs George (Flash v2.5) for the fictional script only; the app does not require ElevenLabs.
