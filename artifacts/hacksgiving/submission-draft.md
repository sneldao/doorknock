# Hacksgiving submission draft — Doorknock on a Sprite

## One-line pitch

A personal morning briefing agent running on a Fly.io Sprite: it reads an operator-approved agenda, researches each counterpart through the Tavily connector, audits every claim before delivery, and leaves a persistent digest on the Sprite's disk.

## Public description draft

Doorknock on a Sprite is a personal briefing agent built during Hacksgiving on top of the existing open-source Doorknock engine. It reads an operator-approved agenda, researches counterparts through the Tavily Sprites connector, and writes persistent briefs to the Sprite's disk. Every key development is source-traced by a deterministic auditor; unsupported figures and names are rejected or moved to uncertain. The Sprite service, connector integration, model connector path, and morning briefing loop were built this week.

Both research and model credentials stay in Sprites connectors; the Sprite application sends no Tavily or Nebius API key of its own.

## Why this is a personal agent

Most agents do work for you in public-facing systems. Doorknock stands next to you before the conversations only you can have. It prepares the version of you walking into the room: what changed, what matters, what to ask, and what to say first.

## What to show in the demo

1. The Sprite service is running and org-private.
2. The Sprite has no Tavily or Nebius key in its application environment; both calls go through connector gateway URLs.
3. `node scripts/morning-brief.mjs agenda.json` starts the operator-triggered morning run.
4. The run finishes with `PASS — 6/6 developments source-traced (grounding 100%)`.
5. `GET /api/connectors` proves live that both connector probes pass and neither provider credential is on the Sprite.
6. `briefs/2026-11-30/01-anthropic/digest.md`, `result.json`, `run.sse`, and future `metadata.json` files persist on the Sprite disk.
7. The demo can start from Sprite checkpoint v5, which includes the metadata artifact, or earlier checkpoints v2/v3 for the initial working states.

## Proof from the first real Sprite run

- Sprite: `doorknock`
- Service: `web`, running Next.js on port 3000 through `--http-port`
- URL: `https://doorknock-b3xki.sprites.app` (org-authenticated, not public)
- Run ID: `run-mx2ljncb-fxksc3`
- Gate: `PASS — 6/6 developments source-traced (grounding 100%)`
- Artifact directory: `/app/briefs/2026-11-30/01-anthropic`

## Demo video

Final local video: `artifacts/hacksgiving/demo-video/doorknock-hacksgiving-demo.mp4`

YouTube video: https://youtu.be/i49Sq7S7GR8

- Duration: 62.4 seconds
- SHA-256: `48f5d089521c2eb6c99a17634801b491b48655fa22188bbbc955ee6954df0f46`
- Includes live connector proof, a real `sprite exec` terminal session, the deterministic audit story, persistent artifacts, and the honest Hacksgiving scope note.

Social post copy is in `artifacts/hacksgiving/demo-video/README.md`.

Published X post for submission: https://x.com/persidiandotcom/status/2127232795911299282

## Honest eligibility note

Doorknock's underlying open-source briefing engine predates Hacksgiving week. The Hacksgiving-week work is the Sprite deployment, connector-based Tavily access, connector-based keyless model access, operator-triggered morning loop, and persistent brief artifacts. That scope should be disclosed rather than presenting the whole engine as new.
