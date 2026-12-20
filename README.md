# Doorknock

**Read the room before you walk in.**

Doorknock is an evidence-backed workspace for important meetings. Prepare an agenda and brief, run the meeting, and carry open work into the next conversation — research is optional, and the AI pre-meeting briefing agent below is one way to fill it. Tell it who you're meeting (a company or a person) and when, and a research crew sweeps the last 30 days of news through Tavily, drafts a one-page briefing, and a deterministic auditor rejects any claim that can't be traced to a source the crew actually fetched. The meeting-workspace flow is documented in [`docs/meeting-workspace.md`](docs/meeting-workspace.md); it is a local release candidate, not deployed or submitted. The web app also ships **the living brief** — an interactive, OpenUI-composed meeting surface (intake → evidence → agenda → meeting clock → follow-up) with no keys and no chat transcript: `bun run dev` then open `http://localhost:3000/?living=1`. Documented in [`docs/living-brief.md`](docs/living-brief.md).

*Agents propose, code disposes.*

Describe a meeting in one sentence — *“I have a partnership meeting with Stripe tomorrow at 10am to discuss a pilot”* — or fill the fields directly. `bun install --frozen-lockfile && bun run dev` opens the archived brief at <http://localhost:3000/?run=sample> with no keys at all; live briefs additionally need the Tavily + model credentials below.

## Ask a stored brief

Every finished brief answers bounded follow-up questions over its sealed contents — no new research, no model call, just extraction. Scoped questions like *"What changed at AWS?"*, *"What should I ask about the pilot?"* or *"Which sources support development 2?"* return stored text with sealed citations only.

```bash
# the archived sample brief (works with zero configuration)
curl http://localhost:3000/api/runs/sample

# ask it a question
curl -X POST http://localhost:3000/api/runs/sample/ask \
  -H 'Content-Type: application/json' \
  -d '{"question":"What changed at AWS?"}'
```

`GET /api/runs/<id>` returns `{ id, briefing, uncertain, gate, sources, sourceMeta, freshness, receipt, trust, canVerify }`. `POST /api/runs/<id>/ask` accepts `{ "question": "…" }` (≤400 chars, strict) and returns `{ id, answer: { intent, title, items }, trust }`. `trust` reports the grounding audit, cited-vs-sealed source counts, uncertainty, freshness bands and the receipt status (`match` / `mismatch` / `unavailable`) — a receipt is a tamper-evident seal, not proof the claims are true. Answer items link to brief sections and cite only sealed `http(s)` sources; evidence requests that can't produce a sealed citation are reported unavailable rather than unverifiable. Rate limit: 60 asks/minute per IP per server process (`429` + `Retry-After`).

Anonymous ("guest") briefs live on a shared public desk. When WorkOS auth is configured, signed-in briefs are private to their owner and never appear to other viewers or to Kane verification; the client sends `requireSignIn: true` so an expired session refuses with 401 instead of silently filing a public brief. The same contract is portable — any HTTP client can drive it; no MCP required. An opt-in read-only MCP adapter for these two endpoints lives in [`integrations/mcp/`](integrations/mcp/README.md) — nothing is installed or registered unless you set it up explicitly; private runs and live generation are deliberately unsupported.

Run storage: without `CONVEX_URL`/`NEXT_PUBLIC_CONVEX_URL` runs live in-process for 24 hours. Setting either Convex variable selects Convex: finished briefs persist durably behind a server-only key, and a cleanup cron deletes them after 24 hours (swept every 6 hours). Set `DOORKNOCK_RUN_KEY` both in `.env.local` and on the Convex deployment (`npx convex env set`), and deploy the Convex functions before rolling out the app — without the key every run route answers 503 while `/api/runs/sample` keeps working.

## Photon messaging pilot

A dev-only Photon Beta pilot can receive messages in Convex, start a public demo brief through the existing SSE contract, and answer bounded follow-up questions in the same messaging Space. It uses Photon's `@photon-ai/convex` component for signed webhook ingestion, durable turns, and the retried outbound outbox. Generation is closed unless the exact Photon Space is present in `PHOTON_ALLOWED_SPACES`; private signed-in briefs cannot be linked yet. **Do not send confidential meeting details through this pilot** — messaging-started runs are public guest briefs on the shared desk. Setup, channel status, abuse controls, and the end-to-end test protocol live in [`docs/plan/photon-messaging.md`](docs/plan/photon-messaging.md).

## Morning digest (local script)

`scripts/morning-brief.mjs` turns an `agenda.json` of upcoming meetings into brief artifacts under `briefs/<date>/` (SSE transcript, canonical `result.json`, `digest.md`, `metadata.json`) — at most 2 meetings per run, no email or scheduler. Feed it **approved, non-confidential input only**: each run posts a public guest brief, so submitted subjects/notes are visible on the shared desk, and the Convex watchlist takes precedence over `agenda.json` when enabled. `DOORKNOCK_BASE_URL` selects the desk that runs the briefs (internal is fine); `DOORKNOCK_PUBLIC_URL` is the origin stamped into the digest's "Ask this brief" links. Links follow normal run storage expiry — briefs are kept for 24 hours, so re-run rather than relying on yesterday's links.

## What you get

- **Meeting context in** — company or person, meeting time, meeting type (sales / partnership / investor / BD / general)
- **30-day research out** — a multi-query Tavily sweep restricted to the preceding 30 days (news, launches, hires, funding, partnerships)
- **One-page briefing** — headline, situation, key developments, discussion points, open questions
- **Every claim traced** — nothing ships that doesn't trace to a fetched source; untraceable material is moved to a clearly-flagged *uncertain* section, never silently deleted. Developments carry a verbatim `evidenceQuote` that must appear word-for-word in a cited excerpt or the development fails audit
- **Freshness + receipt** — each development shows a deterministic freshness band and a *recheck-by* date (newest cited source + 30 days), and every run carries a SHA-256 receipt over the brief + sealed sources

## How it works

| Agent | Job |
|---|---|
| **SCOUT** | Derives queries from the meeting context and runs the Tavily sweep |
| **CLERK** | Clusters the hits into distinct developments, each citing exact transcript URLs |
| **SCRIBE** | Writes the one-page brief |
| **AUDITOR** | Deterministic code, no model — rejects claims that don't trace to the sealed transcript, including invented figures, names and non-verbatim quotes |
| **KANE / FIXER** | Kane CLI opens the finished brief in real Chrome and audits that it renders; on failure the FIXER rewrites against the transcript and the loop re-verifies |

The whole run streams live over SSE — you watch each query fly and the auditor's verdicts land, including the rejections.

Details: [docs/verification.md](docs/verification.md) · [docs/architecture.md](docs/architecture.md) · [docs index](docs/README.md)
Reviewing the browser-verification loop? Start at [docs/kane/](docs/kane/README.md) — evidence, demo video, reproduction steps.

## Quickstart

Needs Node 22+ (or Bun), a [Tavily](https://app.tavily.com) key, and one OpenAI-compatible model endpoint — either a Bifrost gateway or a direct provider.

```bash
bun install            # or npm install
cp .env.example .env.local   # add TAVILY_API_KEY + gateway/provider creds

# local Bifrost gateway (recommended):
bun run bifrost       # → http://localhost:8080 — add the nebius provider
                      # in the web UI, create a virtual key, use it below

bun run dev           # http://localhost:3000
```

`.env.local`:

```ini
TAVILY_API_KEY=tvly-…
BIFROST_BASE_URL=http://localhost:8080/v1
BIFROST_API_KEY=<bifrost virtual key>
BRIEF_MODEL=nebius/nvidia/nemotron-3-super-120b-a12b
# bare-dev alternative (no gateway): LLM_BASE_URL + LLM_API_KEY
```

Try it: subject **"Stripe"**, meeting tomorrow, type *partnership* → watch the crew work, then read the brief.

## Checks

```bash
bun test          # the auditor gate + run-access: deterministic, no keys, no network
bun run test:convex  # Convex functions in-process via convex-test (vitest)
bun run typecheck
bun run lint
bun run build
```

## Experiments

Competition work that lives alongside the product — not part of the core desk.

### Fetch.ai Winterhack (optional local prototype)

![tag:innovationlab](https://img.shields.io/badge/innovationlab-3D8BD3) ![tag:hackathon](https://img.shields.io/badge/hackathon-5F43F1)

A three-agent Fetch.ai prototype wraps the briefing engine for ASI:One: a coordinator, a deterministic meeting-intake specialist, and a brief trust reviewer, collaborating over typed shared state and the Agent Chat Protocol. This was a local prototype for the hackathon — it is not verified on ASI.

- Writeup, architecture, setup, verification: [`fetch-winterhack/README.md`](fetch-winterhack/README.md)
- Submission worksheet and demo script: [`fetch-winterhack/SUBMISSION.md`](fetch-winterhack/SUBMISSION.md)
- Coordinator: `agent1qf6vpa5s6jke7d7dfpq4k3wxzauuxvrj6h8937qmsl4nd4pdp2vf7j895da`
- Meeting intake: `agent1qv574pdzt2yymwg0xqswrxheel9p8wc9zjhguh7w7x2k4fyjf9k7x0yl68c`
- Trust reviewer: `agent1q0n3lux5p3krfyetevxdd3tlxz3cwqftt7xm5z5f4cxr7sj4g3r2gqr8kp3`

### Hacksgiving on Fly.io Sprites

Doorknock also ran as a personal morning briefing agent on a Fly.io Sprite. The Hacksgiving-week slice added Sprites connector access for research and inference, a `GET /api/connectors` credential probe, operator-triggered morning artifacts (`node scripts/morning-brief.mjs agenda.json`), and reproducibility metadata with SHA-256 artifact hashes. See [`docs/plan/hacksgiving-sprites.md`](docs/plan/hacksgiving-sprites.md).

**Live:** https://doorknock-b3xki.sprites.app · **Demo:** [youtu.be/Gi9SCwrX6nk](https://youtu.be/Gi9SCwrX6nk) · **Deck:** [`docs/deck/Doorknock.pdf`](docs/deck/Doorknock.pdf)

## License

MIT.
