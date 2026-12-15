# Hacksgiving 2026 — Doorknock on a Sprite

> Drafted 2026-11-30 00:45 UTC; revised 2026-11-30 01:10 UTC after review.
> Hacksgiving runs **23–29 Nov 2026**; submissions close **midnight PST on
> Sun Nov 29** (= 08:00 UTC Mon Nov 30). Winners announced Tue Dec 1.
> Sources: [Hacksgiving page](https://fly.io/hacksgiving/),
> [Sprites ecosystem / connectors](https://fly.io/sprites/ecosystem/),
> [connector docs](https://docs.fly.io/sprites/concepts/connectors).
> Status: **execution plan — implementation in progress, nothing deployed yet.**

## Verdict

**Attempt it, but only as a narrow and honest Hacksgiving-week agent layer.**
Doorknock itself predates the event. The submission is not "Doorknock moved
wholesale to Sprites"; it is a new operator-triggered personal briefing loop
running on a Sprite, using the existing open-source Doorknock trust engine and
reaching Tavily through the Sprites connector gateway.

The strongest truthful pitch is:

> **Doorknock on a Sprite: a briefing agent with its own computer.** It reads
> an operator-approved agenda, researches each counterpart through the Tavily
> connector, and writes persistent briefs to the Sprite's own disk. Every key
> development is source-traced by a deterministic auditor; unsupported figures
> and names are rejected or moved to "uncertain".

Do not claim that the agent reads the live calendar, runs unattended, or that
every claim in the brief is semantically proven. Those are not true in the
minimum build.

## Immediate security note

A full Sprites API token was pasted into the agent conversation during login.
Treat it as compromised. The operator should revoke/regenerate it in the
Fly.io/Sprites token settings and log in again. Do not paste the replacement
into chat or commit it anywhere.

## Rules check

| Rule | State |
|---|---|
| Personal agent | Fits: "who am I meeting, what changed, what can I trust" |
| Runs on a Sprite | **Not yet.** Runs on Render (`render.yaml`) |
| Uses at least one Sprites connector | **Not yet.** Tavily is a listed community connector and `/search` is forwarded |
| Built during Hacksgiving week | **Risk.** Doorknock's first commit predates the event, but v0.2.0 and the Zapier proof landed Nov 24–29. The truthful framing is a new Sprite agent layer built this week on an existing engine |
| Public post tagging @flydotio with a short demo | Not done |
| Form: code link, demo link, 1–2 sentences | Not done |

The rules do not explicitly prohibit prior art or prior publication, but they
do require the project to be built during Hacksgiving week. Disclose the prior
work plainly. The Sprites service, connector integration, and briefing loop
must be the visible new work.

## Current state at revision time

- `sprite login` is complete.
- `sprite list` is empty: no Sprite exists yet.
- `sprite api /v1/oauth/connections` returned no connections: the Tavily
  connector does not exist yet and is the critical path.
- Installed CLI: `2026-09-02`; `2026-11-03` is available. Upgrade before
  relying on current documentation.
- Remote `main` currently matches local `HEAD`; this plan itself is not yet
  committed. Do not push implementation changes without explicit approval.

## Non-negotiable scope decisions

1. **Use the known-working model path first.** Direct Nebius-compatible access
   (`LLM_BASE_URL` + `LLM_API_KEY`) is the fallback because it preserves the
   model behavior already proven on Render. This means the model key is on the
   Sprite unless a connector path is later proven. Do **not** claim that all
   credentials stay off the machine; say only that the **Tavily** credential
   does.
2. **Keyless model access is a stretch, not a blocker.** OpenRouter/Ollama/
   OpenAI/Anthropic connector support requires a keyless `llmConfig()` mode,
   a provider-specific base path, and a model slug known to follow the JSON
   contract. That is too uncertain for the critical path.
3. **Keep the Sprite URL org-only.** A public post needs a video/terminal demo,
   not a public interactive app. `/api/brief` is unauthenticated; exposing it
   lets anyone spend model and Tavily usage.
4. **Use synthetic or explicitly approved agenda items only.** No live calendar
   integration is required for the minimum submission.
5. **Operator-triggered is acceptable.** Manual `sprite exec` is honest for the
   demo. Scheduled wake and email delivery are stretch items.

## Hard go/no-go gates

Stop building at **06:00 UTC** regardless of state. Earlier gates:

1. **Connector smoke gate — within the first hour.** Create the Tavily
   connector and prove `POST /search` through the gateway from inside the
   Sprite. If Tavily is unavailable in the org, immediately use a Custom API
   connector pointed at `https://api.tavily.com`; do not wait for rollout.
2. **End-to-end gate — by mid-build.** One real `/api/brief` run on the Sprite
   must reach terminal `done` with `PASS` or `REPAIRED`.
3. **Submission gate.** If the Sprite-hosted run is not working by feature
   freeze, do not submit a Render-hosted demo as though it were a Sprite.

## Build order

### 0. Operator prerequisites

- Rotate the exposed Sprites token.
- Run `sprite upgrade` if prompted/available.
- Create the Tavily connector in the dashboard: Sprites → Connectors → Add
  connector → Tavily. Disable broad access and grant by Sprite name prefix
  `doorknock`. A connector with no access policy denies every Sprite.
- If Tavily is unavailable, create a Custom API connector for
  `https://api.tavily.com` using bearer authorization and the same access
  policy.

### 1. Tavily through the gateway (the required connector)

`src/lib/tavily.ts` currently hard-codes `https://api.tavily.com/search`,
requires `TAVILY_API_KEY`, and sends `Authorization: Bearer <key>`.

Implement:

- Add `TAVILY_BASE_URL`. When set, POST to `<normalized base>/search` and send
  **no** `Authorization` header. Normalize trailing slashes.
- `tavilyEnabled()` is true when either `TAVILY_BASE_URL` or `TAVILY_API_KEY`
  is set. Update the 503 text in `src/app/api/brief/route.ts` to name both.
- Take the base URL only from inside the Sprite:
  `curl -s https://api.sprites.dev/v1/gateway/list`, then use the Tavily
  entry's `gateway_base_url` or exact usage snippet. Never guess connector IDs.
- Surface gateway errors. Today `runSearchRounds` swallows per-query failures;
  a connector 401 otherwise becomes the misleading "sweep returned nothing"
  error. At minimum include the first Tavily error in logs or the terminal
  error event when every round fails.
- Tests: key mode still sends bearer auth; gateway mode sends none and hits
  the configured base. Run `bun test tests` and `bun run typecheck`.

Credit cost: each query uses `search_depth: "advanced"` (2 credits). One brief
plans 4–7 queries, so budget roughly 8–14 Tavily credits per brief and up to
about 28 credits for a two-meeting run.

### 2. Model access

Use the proven direct path first:

- `LLM_BASE_URL` and `LLM_API_KEY` for the same OpenAI-compatible Nebius-style
  endpoint already used by the bare dev path.
- Set `BRIEF_MODEL` explicitly; do not assume a model slug is portable across
  providers.
- Accept the trade-off: Bifrost governance and its grounding-gate plugin are
  absent on the Sprite. The in-app deterministic auditor still gates every
  brief.

Stretch only after a successful demo: implement and verify keyless model
access through an LLM connector. This requires checking whether the AI SDK
omits auth cleanly when no key is configured and proving one real brief with
the chosen provider/model.

### 3. Sprite and service

Use `npm install`, **not `npm ci`**: this repo has `bun.lock` and no
`package-lock.json`, so `npm ci` fails immediately. `npm install` is also what
`render.yaml` already uses.

Commands/sequence:

1. `sprite create --skip-console doorknock`.
2. Inside the Sprite, verify `node --version` (need a version compatible with
   the deployed Next.js version), then clone the repo. Do not copy
   `node_modules` or `.env*`.
3. `npm install && npm run build` inside the Sprite.
4. Create the service **inside the Sprite**. `sprite-env` is intentionally not
   a local-machine command; run it through `sprite console` or
   `sprite exec -s doorknock -- sprite-env ...`.
5. Service shape:

   ```bash
   sprite-env services create web \
     --cmd node \
     --args "node_modules/next/dist/bin/next,start,-p,8080" \
     --dir /home/sprite/doorknock \
     --http-port 8080 \
     --env "KANE_VERIFY=off,TAVILY_BASE_URL=<gateway-base>,LLM_BASE_URL=<model-base>,LLM_API_KEY=<model-key>,BRIEF_MODEL=<model-slug>"
   ```

   `--cmd` is the executable only; arguments are comma-separated in `--args`.
   If using the direct model key, understand that it is present in the Sprite's
   service definition/environment. Do not serve it publicly and do not claim
   it is connector-held.
6. Verify with `sprite-env services get web`, `/.sprite/logs/services/web.log`,
   and an HTTP probe. Checkpoint after the first successful service boot.

If the implementation is not yet pushed to GitHub, either use `sprite file
push` for a test tree or stop and get explicit approval before pushing. The
final submission's code link must contain the code demonstrated.

### 4. Operator-triggered personal briefing loop

Add `scripts/morning-brief.mjs`, run inside the Sprite:

- Input: `agenda.json` — `[{ subject, meetingAt, kind, notes }]`. Synthetic or
  explicitly approved meetings only.
- For each meeting (cap 2 per run): POST the local `/api/brief`, read the SSE
  to terminal `done`, then apply the delivery rule unchanged:
  - `gate.pass=true` delivers;
  - `REPAIRED` delivers and says how many developments were retained/moved;
  - zero retained developments or an `error` event is **not** a brief.
- Write artifacts outside the git checkout, preferably
  `/home/sprite/doorknock-briefs/<date>/`:
  - `digest.md`
  - `digest.json`
  - raw SSE per meeting
  - a small run metadata file with the repo commit and timestamp
- Trigger for the demo:
  `sprite exec -s doorknock -- node scripts/morning-brief.mjs`.

This preserves the important outputs beyond the 24-hour in-memory TTL of
`src/lib/runs.ts`, but it does not make `?run=<id>` links durable across a cold
boot. Do not claim durable web URLs unless run persistence is later added.

### 5. Stretch, only after the core demo is proven

1. **Email the digest** through AgentMail or Resend connector, operator only.
2. **Scheduled wake.** Use an external authenticated wake/request. Do not rely
   on an in-Sprite timer while paused. The security model for any external
   trigger token must be explicit.
3. **Calendar as agenda source.** No Google Calendar connector is listed. The
   existing Zapier MCP path runs from the operator's agent, not the Sprite.
4. **Keyless model connector.** Worth doing after the demo, not before.

## Demo and submission

Keep the demo terminal/video-based and the Sprite URL org-only.

Demo beats:

1. Show the Sprite and connector exist, redacting connector IDs if needed.
2. `sprite exec` starts the morning briefing run.
3. Tavily queries flow through the gateway without a Tavily key on the Sprite.
4. The deterministic auditor emits a verdict; if a repair happens, show the
   initial rejection and the retained/moved counts.
5. `digest.md` and raw SSE artifacts exist under
   `/home/sprite/doorknock-briefs/<date>/`.
6. Show the repo commit inside the Sprite so the demo ties to the submitted
   code link.

Do not promise a live auditor rejection. Rejections are common but not
deterministic. If one occurs, use it; otherwise show a `PASS` or `REPAIRED`
verdict and explain the gate.

Description draft:

> *"Doorknock on a Sprite is a personal briefing agent built during
> Hacksgiving on top of the existing open-source Doorknock engine. It reads an
> operator-approved agenda, researches counterparts through the Tavily Sprites
> connector, and writes persistent briefs to the Sprite's disk. Every key
> development is source-traced by a deterministic auditor; unsupported figures
> and names are rejected or moved to uncertain. The Sprite service, connector
> integration, and briefing loop were built this week."*

If the direct model key remains in use, do not add a broader credential claim.
If keyless model access is later proven, the final sentence may become: "Both
research and model credentials stay in Sprites connectors."

## Risks

- **Eligibility.** Prior art is disclosed; a strict judge may still reject it.
  The honest mitigation is to make the new Hacksgiving-week delta unmistakable.
- **Connector setup.** No connector exists at revision time. This is the
  critical path.
- **Model behavior.** Changing provider/model can break the JSON contract.
  Prefer the proven Nebius-compatible path for the deadline.
- **Public cost abuse.** Keep the URL org-only unless/until `/api/brief` has
  explicit auth or a read-only demo mode.
- **Time.** The fallback outcome is still useful: a persistent operator-
  triggered personal deployment, but not a Hacksgiving submission unless it
  truly runs on the Sprite.

## Implementation status — 2026-11-30 01:40 UTC

The core path is now implemented and proven on a real Sprite:

- `TAVILY_BASE_URL` gateway mode is implemented in `src/lib/tavily.ts`; the app sends no provider Authorization header when no local Tavily key is present.
- Keyless OpenAI-compatible connector mode is implemented in `src/lib/llm.ts` for Sprites gateway URLs or explicit `LLM_AUTH_MODE=none`.
- `scripts/morning-brief.mjs` implements the operator-triggered two-meeting-cap loop and writes `digest.md`, `result.json`, and raw SSE artifacts.
- Local checks pass: 68 tests, typecheck, and production build.
- The `doorknock` Sprite exists. Both connector probes succeeded from inside it: Tavily `/usage` returned HTTP 200 and the Nebius custom connector `/v1/models` returned HTTP 200.
- The production service `web` is running on the Sprite through `--http-port 3000`.
- A real Anthropic brief completed with `PASS — 6/6 developments source-traced (grounding 100%)` and wrote persistent artifacts under `/app/briefs/2026-11-30/01-anthropic/`.
- The Sprite URL is `https://doorknock-b3xki.sprites.app` and remains org-authenticated.

Deployment differences from the original draft: the Sprite image already provides Bun, so the remote build used `bun install && bun run build`; the service starts with `bun run start` on port 3000; artifacts are currently under `/app/briefs` rather than `/home/sprite/doorknock-briefs`. These are implementation details, not product-scope changes.

Credential outcome is better than the original fallback plan: both Tavily and Nebius are connector-held. The Nebius credential is stored in a Custom API connector; Tavily uses the Tavily connector. The Sprite application environment contains only gateway URLs.


## Final submission status

- Demo uploaded unlisted: https://youtu.be/i49Sq7S7GR8
- Social post published as a three-post X thread due to the 280-character limit; tagged/demo post: https://x.com/persidiandotcom/status/2127232795911299282
- Hacksgiving Google Form submitted; confirmation text: "Your response has been recorded."

## 2026-12-03: production migration

The Sprite is now the public production deployment. `url-auth` is `public`;
the morning-briefing skill, README, Kane CI target and Kane test files all
point at `https://doorknock-b3xki.sprites.app`. The private Bifrost service and the unrelated `meridian` service are
suspended, and the Render workspace was downgraded Pro → Hobby. One exception:
because free-tier conversion of existing services is impossible and the
submitted Kane URL is tied to the original web service, that one service runs
on Starter in direct-LLM mode during the judging window (~$0.23/day, hard cap
one week — a launchd job on the operator's Mac auto-suspends it on 2026-12-10
and self-removes). After that date the Sprite is the only serving deployment. Verified live on migration day:
`/api/brief` POST → SCOUT planning, five Tavily searches through the
connector, 25 sources, CLERK synthesis. Abuse note from the original plan
still stands: `/api/brief` is unauthenticated, so the public URL lets anyone
spend connector usage — same exposure the Render demo already had.

## Outcome (2026-12-15)

Did not place (300+ submissions). Winners announced 2 Dec: 🥇 Airlock
(Filippo Galli), 🥈 Commander Commander Commander (Elise Worthy),
🧔 ONE, 1.0 FM (Tarik Moody). Winning repos and inherited patterns
(run receipt, unattended-wake pattern): [`../postmortems.md`](../postmortems.md).
