# Verification evidence — 2026-11-30

## Local verification

- `bun test tests`: 68 pass, 0 fail
- `bun run typecheck`: pass
- `bun run build`: pass (only pre-existing Turbopack tracing warnings in `src/lib/kane.ts`)

## Sprite verification

- Sprite created: `doorknock`
- Tavily connector gateway probe from inside the Sprite: HTTP 200 at `/usage`
- Nebius custom API connector gateway probe from inside the Sprite: HTTP 200 at `/v1/models`
- Remote build inside Sprite: `bun install && bun run build` exited 0
- Service state: `web` running, `http_port: 3000`
- Real morning brief run: exit 0
- Run ID: `run-mx2ljncb-fxksc3`
- Gate: `PASS — 6/6 developments source-traced (grounding 100%)`
- Files written on the Sprite: `digest.md`, `result.json`, `run.sse` under `/app/briefs/2026-11-30/01-anthropic/`

## Security notes

- The first Nebius key accidentally appeared in browser diagnostics and was revoked before use.
- The replacement key was written only to a chmod-600 local file and then stored in the Sprites Custom API connector.
- The Sprite application environment contains connector gateway URLs, not provider credentials.
- The Sprite URL remains org-authenticated.

- Sprite checkpoint: v2
- Local commit: 063f5a1 (`Run Doorknock briefings through Sprite connectors`)

## Final polish pass — connector proof

- Added `GET /api/connectors`, a live health/proof surface.
- Verified on the running Sprite at 2026-11-30T01:43:09Z: overall `ok: true`; Tavily probe HTTP 200 with `credentialOnSprite: false`; model probe HTTP 200 with `credentialOnSprite: false`.
- `scripts/morning-brief.mjs` now writes `metadata.json` with run id, model, connector mode, timestamp, and SHA-256 hashes for digest/result/SSE artifacts.
- Tavily competitive research completed through the Sprites Tavily connector using 42 credits; saved at `artifacts/hacksgiving/tavily-competitive-research.md`.

## Demo video verification

- Final video: `artifacts/hacksgiving/demo-video/doorknock-hacksgiving-demo.mp4`
- Duration: 62.405 seconds; 1920x1080 H.264/AAC; size about 3.3 MiB
- SHA-256: `48f5d089521c2eb6c99a17634801b491b48655fa22188bbbc955ee6954df0f46`
- Audio check: mean volume -23.0 dB, max volume -7.4 dB
- Terminal capture is a real asciinema recording of `sprite exec` commands against the `doorknock` Sprite.

## Reproducibility metadata / checkpoint

- Backfilled `metadata.json` for run `run-mx2ljncb-fxksc3` on the Sprite at 2026-11-30T02:01:51Z. It records model, connector mode, and SHA-256 hashes for `digest.md`, `result.json`, and `run.sse`.
- Created Sprite checkpoint `v5` at 2026-11-30T02:02:32Z with comment `hacksgiving demo state with metadata artifact`.

## YouTube upload

- Uploaded through YouTube Studio as `https://youtu.be/i49Sq7S7GR8`; verified Unlisted in YouTube Studio after automated checks completed with no issues.

## Social post

- Published approved copy as a three-post X thread due to the 280-character limit; final tagged/demo post: https://x.com/persidiandotcom/status/2127232795911299282

## Final submission

- X post published and verified: https://x.com/persidiandotcom/status/2127232795911299282
- Hacksgiving form submitted and confirmed recorded in the Hacksgiving Google Form.
- Demo link submitted: https://youtu.be/i49Sq7S7GR8
- Code link submitted: https://github.com/sneldao/doorknock

## Visual social amplification

- Published quote repost with native 1:02 MP4 attached, sponsor mentions, and no code link: https://x.com/persidiandotcom/status/2127312620307042666
