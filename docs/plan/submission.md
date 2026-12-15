# Global AI Hackathon — Doorknock submission

> **Note 2026-12-03:** the live demo URL has moved to
> <https://doorknock-b3xki.sprites.app> (Fly.io Sprite, zero-cost hosting).
> The Render URL quoted in the submitted form below now serves nothing;
> the deployment itself is unchanged in substance.


Target: https://hackculture.io/hackathons/ai-global-hackathon · Problem Statement 05 (Tavily Research Agent)

## Form fields

- **Submission type:** Combined project — one problem statement from each track
- **Problem statements:** PS-05 — Tavily Research Agent (Build a Pre-Meeting Briefing Agent) **and** PS-04 — Open-Source Bifrost Gateway (the `bifrost/plugins/grounding/` plugin — deterministic output auditing in the gateway, used by doorknock and available to any app behind it)
- **Project title:** Doorknock — the pre-meeting briefing agent that refuses to ship an unsourced claim
- **GitHub repo:** https://github.com/sneldao/doorknock
- **PPT:** `docs/deck/Doorknock.pdf`
- **Demo video (optional):** `docs/video/doorknock-demo.mp4` (1:38 captioned cut of a real run; raw footage + VO script in `docs/video/`) — upload unlisted to YouTube and paste the link
- **Live demo:** https://doorknock-2azp.onrender.com (web + private Bifrost gateway service on Render)

## If there is a free-text project description

Doorknock is a pre-meeting briefing agent built for Problem Statement 05. You give it a
company or person and a meeting time; a four-agent crew sweeps the last 30 days of news
through Tavily (topic: news, days: 30 — the recency window enforced by the search API
itself), and returns a one-page, source-backed briefing: headline, situation, key
developments with sources, discussion points, and open questions.

Its differentiator: the most important agent is not a model. The Scout's fetched-URL
transcript is sealed before drafting begins, and a deterministic auditor gates the
Scribe's brief — every key development must cite at least one URL from the sealed
transcript, or the brief is REJECTED and redrafted; claims that still fail move to a
clearly-flagged "uncertain — treat with caution" section. Verified findings stay
distinguishable from uncertain ones, exactly as the statement asks. The gate is ~100
lines of code with 8 deterministic unit tests.

All model calls route through the Bifrost gateway (title partner) — the app holds no
provider key; a gateway virtual key scopes it to the nebius provider and an explicit
model allowlist. The crew runs on NVIDIA's open Nemotron via Nebius, and the gateway's
dashboard observability shows the run's requests, tokens and cost.

Built 15 November 2026, inside the hackathon build window. MIT, open source, tests included.

## Pre-submit checklist

- [x] Repo public with README (setup, features, tech)
- [x] README explains Bifrost + Tavily contributions
- [x] PPT exports (problem / solution / architecture / implementation / demo / sponsor tech)
- [x] Demo video: real run, includes live Tavily queries + gate verdict
- [x] Deploy live: https://doorknock-2azp.onrender.com (validated in production: real brief, grounding 100% PASS)
- [x] PS-04 plugin wired live: `grounding-gate` active on the deployed gateway (custom dynamic image — official Bifrost images are fully static and cannot `dlopen` plugins). Live run 2026-11-17: gateway `REJECT` (unsupported figure) on draft 1 → `PASS` on draft 2, verdicts surfaced as `gatewayGate` events in the feed
- [x] Upload PPT + (optional) video link in the Submissions tab — submission `6afbb6b581c08db9f87827d0` saved 2026-11-17 as combined entry: primary PS **Open-Source Bifrost Gateway** + Tavily integration **Pre-Meeting Briefing Agent**, GitHub link, `Doorknock.pdf`, video `https://youtu.be/hsBm8ZDyWZc` (unlisted). Status **Pending** — final "Submit for Evaluation" left for the human
- [ ] Confirm team members on the hackathon dashboard (up to 4)
- [x] Click "Submit for Evaluation" before Nov 21 11:59 PM (required for judging) — done 2026-11-17

## Outcome (2026-12-15)

Did not place. Winners judged live 28–29 Nov: Bifrost 🥇 vulcan
("RelayProof"), 🥈 Sunflower, 🥉 felix felicis; Tavily 🥇 Terkini,
🥈 LumaSuri, 🥉 FreshGate — narrow freshness/verification tools, mostly
gateway-native plugins. Full post-mortem, winning repos and inherited
patterns (evidence-quote lock, freshness/recheck-by): [`../postmortems.md`](../postmortems.md).
