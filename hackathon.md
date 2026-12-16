# Hackathon log

- **Project:** Doorknock
- **Event:** Build Break
- **What it does:** Pre-meeting briefing agent that researches the last 30 days of news for a company or person and ships a one-page brief where every claim traces to a fetched source.
- **Live app:** https://doorknock-b3xki.sprites.app
- **Repo:** https://github.com/sneldao/doorknock
- **Frontend:** Other
- **Convex deployment:** https://mellow-cat-630.convex.cloud
- **Components:** none
- **Partner stack:** convex, workos, firecrawl, sentry
- **Convex features:** schema, tables, indexes, queries, mutations, crons, realtime queries
- **Auth:** WorkOS
- **AI models:** nvidia/nemotron-3-super-120b-a12b
- **Started:** 2026-11-15T03:38:27Z
- **Last updated:** 2026-12-16T01:07:36Z

## Partner evidence

- **Convex:** durable briefing storage — schema, index-backed queries, upsert mutations, cleanup cron (`convex/schema.ts`, `convex/runs.ts`, `convex/crons.ts`)
- **WorkOS:** optional AuthKit sign-in; signed-in runs carry the user id and the library filters to your briefs (`src/proxy.ts`, `src/app/auth/callback/route.ts`)
- **Firecrawl:** additive web+news sweep round whose hits join the sealed research transcript the auditor gates against (`src/lib/firecrawl.ts`, `src/lib/crew.ts`)
- **Sentry:** server and client error capture, DSN-guarded init, wired into brief/verify error paths (`src/instrumentation.ts`, `src/lib/sentry-capture.ts`)

## Log

### before Build Break
Doorknock was built in November 2026 as a pre-meeting briefing agent: a research crew sweeps 30 days of news, a deterministic auditor in code rejects any claim that cannot trace to a fetched source, and Kane CLI verifies the rendered brief in a real browser. It shipped as a Next.js app (Bifrost gateway + Tavily), an Anna marketplace bundle, and a Fly.io Sprite deployment with connector-held credentials.

### 2026-12-15 - 6a6fb3b
Shipped the post-mortem improvements and the Build Break stack: evidence-quote lock in both gates, freshness bands with recheck-by dates, SHA-256 run receipts, Convex persistence replacing the in-memory run store, a Firecrawl sweep round, and Sentry instrumentation. Convex features: schema, indexes, queries, mutations, crons (`convex/runs.ts`, `src/lib/firecrawl.ts`, `src/lib/gate.ts`).

### 2026-12-15 - b96517d
Deployed to the Fly Sprite with Convex prod env, a dedicated Firecrawl key, and Sentry DSNs; verified end to end — a live smoke brief persisted in Convex prod, the Firecrawl round contributed hits to a PASS brief, and test errors from local and from the Sprite both landed in Sentry Issues.

### 2026-12-16 - working tree
Added the realtime Convex desk library with recheck-due badges, a Convex rate-limiter on brief creation, a morning-digest watchlist in Convex, Firecrawl page scraping for evidence, and optional WorkOS AuthKit sign-in (anonymous briefs unchanged; signed-in runs carry the user id). Convex features: realtime queries (`src/app/page.tsx`, `convex/briefGuard.ts`, `convex/watchlist.ts`).
