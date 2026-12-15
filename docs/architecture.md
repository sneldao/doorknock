# Architecture

```
Browser ──POST /api/brief (SSE)──▶ Next.js route handler
                                      │
                        ┌─────────────┴──────────────┐
                        │   the crew (src/lib/crew)   │
                        │                            │
                        │  SCOUT ──▶ Tavily API      │  30-day news sweep,
                        │            (topic: news)   │  transcript sealed
                        │                            │
                        │  CLERK / SCRIBE ──▶ Bifrost gateway ──▶ Nebius
                        │                     (OpenAI-compatible)  Nemotron
                        │                            │
                        │  AUDITOR (pure code)       │  source-tracing gate,
                        │                            │  deterministic
                        │                            │
                        │  KANE · FIXER              │  real-browser audit via
                        │  (kane-cli → Chrome)       │  Kane CLI; failures go
                        │                            │  back to the crew
                        └────────────────────────────┘
```

## Components

- **Bifrost** — every model call in the app routes through the Bifrost
  gateway. Doorknock never talks to a model provider directly; the switch is
  one base URL. Bifrost's virtual-key governance scopes the app's access to
  the nebius provider, so the gateway does real work here (routing, auth,
  observability). Local dev runs the gateway with `npx @maximhq/bifrost`; the
  deploy runs it as a private Docker service.
- **Tavily** — the entire research layer. `topic: "news"` + `days: 30` enforce
  the recency window in the search API itself; every hit (title, URL, snippet,
  published date) lands in the sealed transcript the gate audits against.
- **Nemotron** — the crew runs on NVIDIA's open
  `nemotron-3-super-120b-a12b` via Nebius, behind Bifrost.
- **Kane CLI** — real-browser verification of the rendered brief; see
  [verification.md](verification.md).
- **Convex** (BuildBreak) — durable run storage (`convex/runs.ts`):
  finished briefs persist beyond process restarts/Sprite sleep, with a
  6-hour cleanup cron replacing the old in-memory TTL. `src/lib/runs.ts`
  is dual-mode: Convex when `CONVEX_URL`/`NEXT_PUBLIC_CONVEX_URL` is set,
  in-memory fallback otherwise. See [buildbreak.md](buildbreak.md).
- **Firecrawl** (BuildBreak partner) — one additive web+news search
  round per brief (`src/lib/firecrawl.ts`, `FIRECRAWL_API_KEY`-gated)
  joining the same sealed transcript the auditor gates. Tavily remains
  the primary sweep.
- **Sentry** (BuildBreak partner) — `@sentry/nextjs` instrumentation
  (`src/instrumentation.ts`, DSN-guarded init, `onRequestError` +
  route-level `captureServerError`). No-op without a DSN.
- **Freshness + receipt** — deterministic display layer (no model):
  per-development freshness band + recheck-by date from cited sources'
  published dates (`src/lib/freshness.ts`), and a SHA-256 run receipt over
  the canonical finished run (`src/lib/receipt.ts`). Patterns inherited
  from the 2026 contest winners — see [postmortems.md](postmortems.md).

## Routes

| Path | What |
|---|---|
| `/` | The desk — brief request form, live crew feed (Tavily queries as they fly, auditor verdicts as they land), the finished one-page brief (print-optimized). `/?run=<id>` re-opens a stored brief — the URL Kane audits |
| `POST /api/brief` | Starts a run, streams `stage` / `search` / `sources` / `gate` / `done` (with `runId`) / `error` events as SSE |
| `GET /api/runs/<id>` | The stored brief behind `/?run=<id>` (30-minute TTL) |
| `POST /api/verify` | `{runId, repair?}` → streams `kane` verdicts, optional FIXER repair + AUDITOR re-gate, ends `verifyDone` |

## Tech

Next.js 16 (App Router, Turbopack) · TypeScript strict · Tailwind CSS v4 ·
AI SDK (`generateText` over OpenAI-compatible) · zod v4 · Tavily search API ·
Bifrost AI Gateway v2 · Kane CLI · fonts: Fraunces / Inter / JetBrains Mono.

The design is a deliberate *intelligence brief*: paper, ink, telex rules, an
oxblood grounding stamp. A brief should read like a document, not a dashboard.

## Deployment

_Current since 2026-12-03._ The public demo runs on a Fly.io **Sprite** at
<https://doorknock-b3xki.sprites.app> — a persistent Linux machine that sleeps
when idle and wakes on request, so hosting cost is usage-based and effectively
zero at demo traffic. On the Sprite, both Tavily and model traffic route
through **Sprites connectors** (gateway-held credentials) rather than a
self-hosted Bifrost service: the deterministic auditor is unchanged (it is
pure in-app code), but the Bifrost virtual-key/grounding-plugin layer is not
in the Sprite serving path. The private Bifrost Docker service on Render is suspended — `render.yaml`
remains the reference for the full gateway architecture. The Render web service
runs in direct-LLM mode (`LLM_BASE_URL`/`LLM_API_KEY`, no Bifrost) for the
Kane judging window only, because the originally submitted live URL is tied to
that service; it is scheduled to auto-suspend on 2026-12-10 (see below).
