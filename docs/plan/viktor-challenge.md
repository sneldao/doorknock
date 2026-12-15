# Build with Viktor challenge — Doorknock assessment

> **Status:** assessed 2026-12-10; decision pending. Not entered.
> **Deadline:** entries close Tuesday 15 December 2026 at 23:59 Pacific.
> **Canonical rules:** <https://viktor.com/challenge>

## Opportunity

Build one goal twice: once with Viktor and once with the coding tool normally
used here. Record both runs step by step, post the review on X or YouTube, and
submit it before the deadline. One winner on each platform chooses $5,000 cash
or $7,500 in Viktor credits.

This is an attention contest, not a judged engineering contest. The eligible
review with the most public views wins. Important constraints:

- the post must already have **2,000+ views when submitted**;
- organic reach only — no paid boost, ads, engagement groups, or bought engagement;
- the account must be at least one year old;
- Viktor must be tagged and the platform paid-promotion disclosure enabled;
- unlimited entries are allowed, but one person cannot win both platform prizes;
- honest negative reviews are allowed.

## Why Doorknock fits

Doorknock is the safest broad-audience candidate in the current portfolio:

- the product premise is legible in one sentence: prepare for a meeting without
  trusting unsupported agent output;
- the repo is small enough for a same-day comparison;
- the live deployment already exists;
- the deterministic auditor gives the review a concrete evidence trail rather
  than a vibes comparison;
- activation, launch copy, measurement, and shareability give both tools real
  non-code work beside the code.

Its weakness is that it is less meta than Tributary. The challenge audience is
likely to be coding-agent builders, and Doorknock is a product built by agents
rather than infrastructure for agents.

## Proposed identical goal

Give both tools exactly these words:

> Get a first-time user from "I have a meeting tomorrow" to a trustworthy,
> source-backed one-page brief in under three minutes: improve activation,
> expose verification status, add a sample-brief/share loop, instrument the
> funnel, and ship a launch page.

This is deliberately a goal, not a ticket. It includes product judgment,
verification UX, analytics/instrumentation, launch positioning, and code.

## Comparison protocol

1. Compare Viktor against **Devin**, because Devin is the closest autonomy-class
   tool in normal use here.
2. Freeze one public starting commit and create two clean branches or copies.
3. Use least-privilege access only. Do not connect production Fly.io, Tavily,
   Bifrost, analytics, email, or any real calendar/account data.
4. If company context is needed for a fair Viktor test, create synthetic fixture
   context: sample user feedback, fake funnel numbers, launch constraints, and
   support notes. Give both tools the same fixture bundle.
5. Publish the scoring rubric before either run:
   - verified product improvement — 40%
   - evidence/tests/reproducibility — 20%
   - activation/launch assets — 20%
   - autonomy, cost, and human interventions — 20%
6. Use the same wall-clock cap for both tools, preferably 4–6 hours.
7. Record full sessions, then edit down to the decision points. Preserve raw
   logs, branches, pull requests, prompts, costs, and final artifacts.
8. Verify outcomes independently; do not treat either agent's self-report as
   evidence.

## Distribution reality

The prize is decided by views, and the post must cross 2,000 views before
submission. Current public distribution is the bottleneck: the X accounts have
modest reach and the YouTube channel currently receives single-digit-to-low-double-digit
views on most videos. A rigorous comparison can escape that baseline, but this
is not a high-probability cash entry unless the post is picked up beyond the
existing audience.

Best platform order:

1. X first — the account is old enough and has the largest relevant reach.
2. YouTube second — reuse the same core video only if the marginal edit is cheap.

Farcaster/Lens can be used as organic distribution springboards, but their own
view counts do not qualify. Do not use engagement pods or reciprocal engagement
groups.

## Calendar and kill criteria

This overlaps the Brazil AI Alignment hackathon due 12 December and Gray Swan
work due around 15 December. Do not let this become a five-day build.

Proceed only if all are true:

- both runs can be completed in at most one working day;
- editing/writing takes at most half a day;
- the review can be posted by Saturday 12 or Sunday 13 December;
- the resulting artifact remains useful even if it never qualifies.

Kill the entry if the post is not showing meaningful traction after 24 hours.
A reasonable heuristic is under 500 X views or under 300 YouTube views in that
window; continuing to polish a distribution-losing entry is poor EV.

## Security constraints

- Use a throwaway repo copy or tightly scoped branch access.
- Do not grant Viktor broad production integrations just to make the demo look
  stronger.
- Do not expose API keys, connector credentials, deployment tokens, or private
  customer/user data in recordings.
- If broad company context is not safe to provide, disclose that limitation in
  the review rather than silently disadvantaging either tool.

## Assessment

Doorknock is the **best backup and safest broad-audience entry**. Use it if the
goal is a fast, understandable, low-infrastructure-risk comparison. Tributary
remains the stronger first choice if the aim is maximum distinctiveness among
agent builders.
