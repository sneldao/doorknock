# Build Break (buildbreak.sh) — opportunity note

> Decision record written 2026-12-15. Event runs 2026-12-14 → 2027-01-15.

## Event facts

- Five-week virtual build event run by Convex with 12 partners (WorkOS,
  Firecrawl, Daytona, Treg, Photon, Composio, Mastra, AssemblyAI, Revyl,
  Supermemory, Entire, Sentry). $18k+ total prizes; a new prize unlocks each
  Monday. Winners announced 2027-01-22.
- Rules: build with the Convex + partner stack. Submit a live URL + public
  GitHub repo via buildbreak.sh sign-in. One submission per person/team per
  week; the same app may be re-entered in later weeks. Teams max 2. 18+.
- Weeks 1–4 close Sunday 11:59 PM PT; Week 5 / final deadline Fri 2027-01-15
  5:00 PM PT. Machine-readable event reference: https://buildbreak.sh/llms-full.txt
- Judges verify the repo actually uses the partner stack — integrations must
  be real, not claimed.

## Fit for Doorknock

Medium — strong product shape, wrong backend today:

- Pre-meeting briefing agent (research crew + deterministic auditor) — very
  on-theme for the partner judges. Live: https://doorknock-b3xki.sprites.app
- Public repo: `sneldao/doorknock`. Next.js app hosted on Fly Sprites.

Gaps before submitting:

- **No Convex** — Build Break requires a Convex app. The work is adding a
  Convex backend for briefing storage/history/sharing and rewiring data
  access; the current persistence layer must be inventoried first.
- Partner adds that map naturally:
  - **Firecrawl** — could augment or replace the Tavily news sweep (Firecrawl
    is a partner; Tavily is not).
  - **WorkOS** — auth for saved briefings / team features.
  - **Sentry** — error monitoring.
  - **Composio** — calendar/contact enrichment for the "who you're meeting"
    input.
- Realistic scope: ~1 week for Convex port + 1–2 partner integrations.
  Enter Week 3+ rather than Week 1 unless the port goes fast.
- Same app may be re-entered in later weeks — could submit an early Convex
  version in Week 2 and iterate.

## Persistence inventory (2026-12-15)

Current storage is a single-process in-memory Map — the thing a Convex
port replaces. Verified in the working tree:

| Piece | Where | Notes |
| --- | --- | --- |
| Run store | `src/lib/runs.ts` | `Map` in module scope; TTL 24h, cap 24 runs (oldest evicted). Lost on process restart / Sprite wake |
| Stored shape | `StoredRun` (`runs.ts:7-21`) | request, briefing, uncertain, gate, sources, sourceMeta, freshness?, receipt?, rounds (full search transcript), context, today, createdAt |
| Save (brief) | `src/app/api/brief/route.ts:66` | `saveRun({ id: newRunId(), ...result })` from the crew's `RunResult` |
| Save (Kane repair) | `src/app/api/verify/route.ts` | `getRun` → FIXER repair → re-audit → `saveRun` under a new id (freshness + receipt recomputed) |
| Read (one) | `src/app/api/runs/[id]/route.ts` | backs the stable `/?run=<id>` URL Kane audits |
| Read (library) | `src/app/api/runs/route.ts` | `listRuns()` — upcoming-meeting-first summaries for the desk library |
| Morning artifacts | `scripts/morning-brief.mjs` | Filesystem on the Sprite (`briefs/YYYY-MM-DD/...`): digest.md, result.json, run.sse, metadata.json (SHA-256 + receipt). Outside `runs.ts`; unaffected by a Convex port unless we choose to mirror them |
| Anna app | `anna/` | Separate Anna host storage — out of scope for the web Convex port |

Consequences for the port:

- **Three call sites** own all persistence (`brief`, `verify`, `runs/*`) —
  the seam is small. Server-side Convex (`ConvexHttpClient` mutations/
  queries from the route handlers) replaces `saveRun/getRun/listRuns`
  without touching the crew, gate, or UI contracts.
- **Convex id becomes the `?run=` id.** `?run=<convexId>` keeps Kane's
  stable-URL audit working; no UI change.
- **`rounds` is the heavy field** (full Tavily transcript, needed by the
  verify/repair path). Store it in the Convex doc (any/vector of hits) or
  keep repair server-side only — decision at build time; do not drop it
  silently, `POST /api/verify` depends on it.
- **TTL/cap become a scheduled cleanup mutation** (Convex cron) instead
  of process-local eviction — also fixes runs vanishing on Sprite sleep.

## Scoped plan

1. **Week 2 target (close Sun 20 Dec week → submit by Week 2 close):**
   minimal real Convex port — `convex/schema.ts` (briefs table mirroring
   `StoredRun`), `convex/runs.ts` (save/get/list mutations+queries),
   route handlers rewired server-side. Judges verify the stack is real,
   so `convex/` must be committed and actually called.
2. **Cheapest credible partner add:** Sentry (error monitoring in the
   Next app + Convex actions) — hours, not days. Firecrawl only as an
   *additional* sweep source if time remains (replacing Tavily risks the
   gate's evidence shape); WorkOS auth is a later-week stretch.
3. **Re-enter later weeks** with the same app (allowed): Week 3+
   add partner depth / saved-brief library on Convex queries.

## Decisions recorded (2026-12-15)

- **Plan only for now** — inventory + scoped plan above; no scaffolding
  this pass. Revisit the target week when work resumes (Week 2 minimal
  vs Week 3 fuller — see Scoped plan).
- **Partner preference: Sentry + Firecrawl** beyond Convex — Sentry for
  error monitoring, Firecrawl as an additional sweep source alongside
  Tavily (not a replacement; gate evidence shape stays intact).
- **Convex deployment: deferred** — decide/create later. When created,
  credentials are server-side env on the Sprite (`CONVEX_URL` + deploy
  key; never client-exposed keys beyond the publishable client config).

## Implemented (2026-12-15)

Executed after the plan-only decision above (superseded). Verification:
web tests 85 pass, typecheck + lint clean (warnings only in generated
files), production build succeeds, Convex functions deploy clean to
cloud dev + prod deployments (below), and the Convex read path was
smoke-tested live (`/api/runs` answered from Convex; missing run →
404; save/get round-trip on dev). **Firecrawl key deployed
2026-12-15** (dedicated `doorknock-buildbreak` key on the Sprite
service env): live smoke brief shows the Firecrawl round contributing
10 hits, gate PASS 4/4 (grounding 100%).

- **Convex** — `convex/schema.ts` (`briefs` + `by_runId`/`by_createdAt`
  indexes), `convex/runs.ts` (object-form `saveRun` upsert by runId,
  index-backed `getRun`, bounded `listRuns`, `cleanupOldRuns`),
  `convex/crons.ts` (6h cleanup replacing the in-memory TTL).
  `src/lib/runs.ts` is now an async dual-mode store: Convex when
  `CONVEX_URL`/`NEXT_PUBLIC_CONVEX_URL` is set, in-memory fallback
  otherwise. Public `?run=` ids unchanged.
- **Firecrawl** — `src/lib/firecrawl.ts` (`POST /v2/search`, web+news,
  `qdr:m`); one additive round per brief joins the sealed Tavily
  transcript when `FIRECRAWL_API_KEY` is set. Same auditor/gate.
- **Sentry** — `@sentry/nextjs` (v11): `src/instrumentation.ts`
  (`register`/`onRequestError`), server/edge/client configs,
  `withSentryConfig` from `@sentry/nextjs/config` only when a DSN is
  set, `captureServerError` wired into brief/verify error paths.
  No-op without a DSN.

**Cloud deployments (created 2026-12-15, signed-in CLI):** project
`papa-jams-17d93/doorknock` — dev `bold-echidna-240.convex.cloud`,
prod (default) `mellow-cat-630.convex.cloud`. Functions pushed to
both (`npx convex dev --once`, `npx convex deploy --yes`) and verified
over the client API: `listRuns` empty on both, save/get round-trip on
dev. Dashboard: <https://dashboard.convex.dev/t/papa-jams-17d93/doorknock>

**Deployed (2026-12-15):** code committed/pushed (`6a6fb3b`), pushed
to the Sprite, reinstalled + rebuilt there, and the `web` service
recreated with `NEXT_PUBLIC_CONVEX_URL=https://mellow-cat-630.convex.cloud`
(all pre-existing connector env preserved). Smoke brief through the
public URL (Anthropic, partnership): gate REPAIRED 6/6, receipt +
freshness present, and the run verified in Convex prod
(`runs:listRuns` contains it; public `GET /api/runs/<id>` serves it).
**Sentry deployed (2026-12-15):** project `doorknock` in org `tynf`;
DSN on the Sprite service env (server + `NEXT_PUBLIC_` — client inlined
via rebuild) and in local `.env.local`. Verified end-to-end: test
events from local and from inside the Sprite both appear in Sentry
Issues. **WorkOS deployed (2026-12-16):** AuthKit optional sign-in
(app `doorknock`, redirect/sign-out/initiate URIs configured);
anonymous briefs unchanged, signed-in runs carry the user id and the
library filters to their briefs. Local `.env.local` points at the dev
deployment via `npx convex dev` setup.

## Kane on the Sprite + live end-to-end proof (2026-12-23)

The send-path enforcement shipped today could never have fired: the
Sprite had no kane-cli and no Chrome (`KANE_VERIFY=off` was masking
their absence). Installed: google-chrome-stable via apt (passwordless
sudo), `@testmuai/kane-cli` 0.10.21 via bun global (symlinked into
`~/.local/bin`), auth profile copied from the operator mac
(`~/.testmuai/kaneai/profiles` — deploy-host copy, treat as sensitive).
Service env recreated with `KANE_VERIFY` removed; `KANE_AUTO_VERIFY=off`
kept deliberately — verification on demand/explicit pipeline trigger,
not per-brief credit burn. Chrome runs headless (`--no-sandbox` not
required by Kane itself; verified `--headless --dump-dom`).

Separately, Nebius Token Factory EOL'd `nvidia/nemotron-3-super-120b-a12b`
— every production brief was failing `model_not_found`. Live-catalog
probe picked `deepseek-ai/DeepSeek-V4.1-Flash-1017` (clean JSON, zero
reasoning burn); `Nemotron-3_5-Lightning` is the reasoning-model trap,
GLM-5.3 spends most of budget on reasoning. Catalog probe procedure:
`curl …/custom_api/<conn>/v1/models` works only from inside the Sprite
(gateway access policy `name_prefix: doorknock`).

End-to-end proof run-8ddd58af…: audit PASS 6/6 grounding 100% → Kane
real-browser verification passed (71s, 17.5 credits, Test Manager watch
link) → verdict persisted via setRunKane → receipt still `match` →
zero-credential `/evidence/<runId>` renders the full record.

First real digest through the enforced send path (same day): audit PASS
6/6 → Kane PASS 83s/19.4 credits, zero repairs → digest carries the cost
line and evidence link, metadata carries the full kane block, verify.sse
archived. Operational lesson: `sprite exec` sessions drop — an attached
run died mid-brief with zero artifacts. Operator-triggered runs must be
nohup-detached (`nohup node scripts/morning-brief.mjs >log 2>&1 &`); one
more argument for the documented unattended-loop gap.

## Cost exposure + unattended loop (2026-12-23)

**Breakers.** `/api/verify` was the expensive hole: Kane verification
costs ~17-19 credits per attempt, re-verification was unlimited, and the
desk publicly lists the run ids needed to trigger it. Now bounded by
global fixed-window circuit breakers in `convex/briefGuard.ts`
(30 briefs/day, 8 verifies/day, keyed on a shared counter — immune to
IP rotation) plus per-IP budgets; worst-case daily spend is a known
constant. The mutations are server-key gated: unkeyed, anyone could
burn the global budget directly — a denial of service on the cap
itself. Tripped breakers report a Sentry warning.

**Watchlist keyed.** The morning-digest watchlist (`convex/watchlist.ts`)
is server-key gated end to end — unkeyed, anyone could add subjects and
the cron would brief them daily at operator expense. Operator CLI:
`node scripts/watchlist.mjs list|add|remove` (needs CONVEX_URL +
DOORKNOCK_RUN_KEY). NOTE: the key in a local `.env.local` may diverge
from the sprite's — the sprite (`/app/.env.local`) holds the
prod-matching key; run the CLI there if local calls fail auth.
Convex masks plain-Error denials as "[Request ID] Server Error" in
prod, so auth failures look scarier than they are.

**Cron.** `digest-cron` sprite-env service runs `scripts/digest-cron.sh`
— a sprite-local sleep-until loop (daily 13:00 UTC, `DIGEST_HOUR_UTC`).
Sprite-local by design: zero network surface, nothing to authenticate
because there is nothing to reach. Runs `morning-brief.mjs` with
`BRIEF_WATCHLIST_ONLY=1` — the Convex watchlist is the only legitimate
unattended source, never the hand-edited agenda file. Dedup: one brief
per subject per ~20h via `lastRunAt`. Logs: `/app/briefs/cron.log`.
Gotcha fixed on install: zero-padded date arithmetic (`08`/`09` are
invalid octal in POSIX shell) — use unpadded `date +%-H` forms.

## Deploy key (2026-12-23)

CLI account auth proved fragile — the project was created under an
anonymous CLI account on 12-15 and later logins for other projects
orphaned it, blocking the prod deploy. A scoped production deploy key
(`deployment:deploy` only, name `local-cli-deploy`) now lives in local
`.env.local` as `CONVEX_DEPLOY_KEY` (chmod 600, gitignored — never commit
it). Prod deploys:
`CONVEX_DEPLOY_KEY=$(grep '^CONVEX_DEPLOY_KEY=' .env.local | cut -d= -f2-) npx convex deploy --yes`.
Rotate from dashboard → doorknock → production deployment → Settings →
Deploy Keys. Used same-day to push `setRunKane` + the `kane` schema
field to prod after the Sprite deploy of the evidence-page work.

## Photon messaging pilot (dev, 2026-12-19)

Photon is now the strongest remaining partner fit because messaging is a
real product surface for Doorknock, not a notification bolt-on: a meeting
request can arrive in a thread, the finished audited brief can return to
that thread, and the operator can ask bounded follow-up questions against
the sealed run.

Implemented in the working tree and pushed to the **Convex dev
deployment** (`bold-echidna-240`): `@photon-ai/convex` is registered, a
signed `/photon/webhook` HTTP route is live, turn handling ignores agent
senders, public-run selection/follow-up routing is implemented, generation
is closed behind an exact Space allowlist plus a 3/day per-space rate
limit, and messaging state stores only the opaque Space id/active run id.
The Photon Beta project `doorknock` exists on the Free plan. The owner
explicitly approved one number-only US SMS line at $2/month, paid from
Photon credit; no paid plan, 10DLC registration, or dedicated line has been
purchased, and the phone number itself is not recorded in the public docs.

Verification so far is deliberately narrow: an unsigned webhook POST was
rejected with 401, Photon's signed `webhook.ping` test answered HTTP 200
through the real destination, correctly signed synthetic `message.received`
events were accepted, and the component exercised turn state plus outbound
composition. On 2026-12-20 a real SMS `help` message arrived through the
signed webhook, was marked handled, wrote real messaging Space state, and
caused the correct help reply to be composed. Photon then refused outbound
SMS with `409 SMS_CAMPAIGN_NOT_ELIGIBLE`, exactly as expected without an
approved 10DLC campaign. Therefore SMS inbound ingestion is verified, but
**no two-way messaging round trip is proven**. Telegram setup is still
pending the owner's Telegram-side bot-manager completion; hosted email is
not configured. Full privacy and test protocol:
[`plan/photon-messaging.md`](plan/photon-messaging.md).

## Roadmap (weekly re-entries, same app)

- **Week 1:** submit on buildbreak.sh; public demo post + short
  click-through video of a full brief run.
- **Week 2:** realtime desk library — the brief library subscribes to
  Convex directly (`useQuery`), so finished briefs appear live; plus
  "recheck due" surfacing for briefs past their freshness date. Photon can
  join this entry only after a real messaging round trip is verified; the
  dev webhook/component wiring alone is infrastructure, not a user-facing
  partner proof.
- **Weeks 3–5 (as time allows):** per-user libraries (auth), rate
  limiting on brief creation, Firecrawl full-page scrape evidence, a
  scheduled morning digest over a saved watchlist, and — only if the
  public pilot earns it — private account linking for messaging-triggered
  briefs. Each re-entry updates [`hackathon.md`](../hackathon.md) with what
  shipped.
