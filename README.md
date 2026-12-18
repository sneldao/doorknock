# Doorknock

![tag:innovationlab](https://img.shields.io/badge/innovationlab-3D8BD3)
![tag:hackathon](https://img.shields.io/badge/hackathon-5F43F1)

**Read the room before you walk in.**

Doorknock is a pre-meeting briefing agent. Tell it who you're meeting (a company or a person) and when, and a research crew sweeps the last 30 days of news through Tavily, drafts a one-page briefing, and a deterministic auditor rejects any claim that can't be traced to a source the crew actually fetched.

*Agents propose, code disposes.*

**Live:** https://doorknock-b3xki.sprites.app · **Demo:** [youtu.be/Gi9SCwrX6nk](https://youtu.be/Gi9SCwrX6nk) · **Deck:** [`docs/deck/Doorknock.pdf`](docs/deck/Doorknock.pdf)

## Fetch.ai Winterhack / ASI:One

Doorknock is also exposed as a three-agent Fetch.ai system for ASI:One: a coordinator, a deterministic meeting-intake specialist, and a brief trust reviewer. The agents implement the Agent Chat Protocol, collaborate over typed shared state, call the live briefing engine, and surface source coverage, freshness, uncertainty, and the SHA-256 evidence receipt in chat.

- Hackathon writeup, architecture, setup, and verification: [`fetch-winterhack/README.md`](fetch-winterhack/README.md)
- Submission worksheet and three-minute demo script: [`fetch-winterhack/SUBMISSION.md`](fetch-winterhack/SUBMISSION.md)
- Coordinator: `agent1qf6vpa5s6jke7d7dfpq4k3wxzauuxvrj6h8937qmsl4nd4pdp2vf7j895da`
- Meeting intake: `agent1qv574pdzt2yymwg0xqswrxheel9p8wc9zjhguh7w7x2k4fyjf9k7x0yl68c`
- Trust reviewer: `agent1q0n3lux5p3krfyetevxdd3tlxz3cwqftt7xm5z5f4cxr7sj4g3r2gqr8kp3`

## Hacksgiving on Fly.io Sprites

Doorknock also runs as a personal morning briefing agent on a Fly.io Sprite. The Hacksgiving-week slice adds:

- **Sprites connector access for research and inference** — Tavily searches and OpenAI-compatible model calls can both use connector gateway URLs; provider credentials stay in the Sprites control plane rather than the Sprite filesystem or service environment.
- **Live connector proof** — `GET /api/connectors` probes the configured research/model gateways and reports whether either provider credential is present on the Sprite.
- **Operator-triggered morning artifacts** — `node scripts/morning-brief.mjs agenda.json` reads an approved agenda, runs up to two briefings, and writes `digest.md`, `result.json`, `run.sse`, and `metadata.json` under `briefs/YYYY-MM-DD/`.
- **Reproducibility metadata** — `metadata.json` records the run id, model, connector mode, timestamp, and SHA-256 artifact hashes.

The underlying briefing engine predates Hacksgiving; the Sprite deployment, connector integration, keyless model path, morning loop, and persistent artifact proof are the hackathon-week work. See [`docs/plan/hacksgiving-sprites.md`](docs/plan/hacksgiving-sprites.md).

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
bun test          # the auditor gate: deterministic tests, no keys, no network
bun run typecheck
bun run lint
bun run build
```

## License

MIT.
