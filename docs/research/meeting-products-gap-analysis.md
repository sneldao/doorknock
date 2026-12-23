# Meeting products — competitive gap analysis (December 2026)

Research grounding the v1.2+ scope for the Anna resubmission. Question asked: what does "complete" mean in this category, and which of those gaps are reviewers actually talking about?

## The category has five shapes

**1. Capture-first** — Otter, Fireflies, Granola, Fathom, MeetGeek. Record the call, transcribe, summarize. What users complain about (G2, December 2026): transcripts inaccurate with accents/overlap (43 mentions on Otter), speaker attribution wrong (33), **"summaries omit important details, miss context, and sometimes misstate decisions"** (20 on Granola), bots fail to join or arrive late, limited export/control over note format. The accuracy-and-attribution complaint cluster is the largest in the whole category.

**2. Meeting management** — Fellow (the category definer, 4.7/5 on 2,448 reviews), Hypercontext; Hugo pioneered series-connected notes and was acquired by Calendly then discontinued. Fellow's loop: calendar sync → collaborative agenda → bot records → AI notes → action items synced to PM tools → **pre-meeting brief for recurring meetings with suggested follow-ups** — i.e. Fellow already ships a version of series memory. Complaints: bot joining unreliable (23), cluttered interface (22), integrations limited/unreliable (22), AI summaries hallucinate/miss nuance (14), notes don't auto-share with attendees.

**3. Local-first capture** — anarlog, Humla, Echo, Muesli, LokalBot. A crowded, current niche: no bot joins, device audio, local Whisper, BYOK/local LLM, SQLite storage. **Critically: the privacy niche solves capture locally — it does not make the user type.** Manual entry is not the privacy position; it is a position nobody else takes.

**4. Pre-meeting briefing** — Steve Sales Prep, Artie, GoBriefed ($29/user/mo), MeetingBrief.app. Doorknock's wedge is a populated niche with a uniform pattern: connect calendar read-only → everything automatic from there → research attendees *and* companies → merge in your own history (past calls, CRM, email threads) → brief lands in Slack/inbox 25–60 minutes before the meeting, mobile-readable in 60 seconds. **Sobering: the honest-confidence pitch is already table stakes here** — MeetingBrief: "thin sections are flagged honestly instead of fabricated", "every claim cites a source"; Artie: "gaps are stated rather than filled with guesses". Epistemics-as-a-claim is no longer differentiating; only epistemics-as-verifiable-machinery is.

**5. Paste-transcript-into-ChatGPT** — a documented mass workflow, with purpose-built prompt templates and careful community epistemics ("an idea is not automatically a decision"; "do not invent an owner or deadline — mark missing details as unstated"; "review output against the transcript before sharing — it misattributes"). Users treat ChatGPT as a *structuring* tool: capture is solved elsewhere, the pain is turning raw talk into trustworthy records. This is the largest unmanaged-input behavior adjacent to the category.

## What "complete" means to reviewers

The full lifecycle as one product: before (knows the meeting exists, prep lands without being asked), during (capture/notes/structure), after (decisions, owned actions, follow-through), across (series memory, search). Every leader covers the whole loop. Doorknock v1.1 covers the loop structurally — but **every joint is manual and nothing flows in or out on its own**. That is the experiential content of "too limited in scope": not missing features, but a product where the user does all the carrying.

## The gaps, ranked by what they cost us

**A. Nothing enters the system on its own.** Every competitor's first feature is automatic awareness — calendar webhook or capture bot. Doorknock requires typing each meeting into existence. Anna platform constraints (no OAuth, empty external_origins) cap how far this can go, but the honest maximum is further than v1.1: .ics import exists, yet it is a one-shot batch — no re-import/refresh merge, so the calendar connection feels dead after first use.

**B. Transcripts are the world's input format and we don't accept them.** Zoom/Meet/Teams/Otter/Granola all export transcripts; millions of users paste them into chatbots with careful prompts and then manually hunt for hallucination. Doorknock's "during" assumes live typing. A transcript-import → structured-record extraction — with the product's existing epistemics (proposed vs decided, never invent owners, mark unstated, everything needs-review until confirmed, provenance to transcript spans) — converts the biggest adjacent user behavior into our differentiated workflow. The Anna host's `llm.complete` can do extraction under the existing confirm-first pattern. **This is the largest single product addition available.**

**C. The brief doesn't know your history.** v1.1 has both halves — series memory in the workspace, research in the optional pipeline — and they don't connect. Steve and Artie explicitly merge "what is open from last time" into the prep brief. A series-aware brief (last decisions, open actions with ages, unanswered questions, woven into the research output) is what makes Doorknock one product instead of two features in a trench coat.

**D. Research is subject-only, never attendee-aware.** Every prep competitor researches the *people*. "Who am I meeting" is half the prep value.

**E. The verification machinery is invisible in the meeting workflow.** The claim is no longer unique (see niche 4) — what remains unique is the depth of proof: auditor gate, Kane browser verification, evidence pages, needs-review lifecycle. But none of that surfaces inside the series/meeting experience where the reviewer spends their twenty minutes.

**F. Single-player in a multiplayer category.** Shared agendas before, shared notes after, attendee auto-access. Anna constrains this hard; export flows (markdown, .ics, follow-up drafts) are the partial answer and already exist.

**G. Actions don't follow through.** Fellow syncs to Asana/Jira/Linear; Doorknock tracks but never nags and exports nowhere. Real but minor next to A–C.

## What is genuinely defensible

Not the epistemics claim (table stakes), not series memory alone (Fellow ships a version), not privacy-through-manual-entry (the privacy niche automates capture instead). The defensible core: **verification as machinery** — provenance-linked, evidence-checked records with an honest needs-review lifecycle — applied to the structuring problem everyone currently solves by pasting transcripts into chatbots and hoping. The product that takes a transcript and produces a record you can *trust without re-reading the transcript* — every decision and action traceable to the words that produced it, uncertainty surfaced instead of smoothed over — occupies a position none of the five shapes holds.

## Implied build order (v1.2 candidate)

1. **Transcript import with epistemic extraction** (gap B) — the bridge between the world's input format and our record model.
2. **Series-aware research brief** (gap C) — one product, not two.
3. **.ics re-import merge/refresh** (gap A, partial) — the calendar connection stays alive.
4. **Attendee-aware research** (gap D).
5. **Surface verification inside the meeting workflow** (gap E) — provenance links on extracted items, needs-review states visible in series views.
