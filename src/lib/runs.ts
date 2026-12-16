import { ConvexHttpClient } from "convex/browser";
import { api } from "../../convex/_generated/api";
import type { BriefRequest, Briefing, Development, DevelopmentFreshness, GateVerdict, SearchRound, SourceMeta } from "./types";

// Finished runs, kept so a brief can be re-opened at a stable URL
// (?run=<id>) — which is what Kane CLI audits in a real browser.
//
// Dual-mode store (BuildBreak): when CONVEX_URL is configured, runs live
// in Convex (convex/runs.ts) and survive process restarts / Sprite sleep;
// otherwise an in-memory Map with the original 24h TTL + 24-run cap —
// plenty for local dev and tests, not a database.

export interface StoredRun {
  id: string;
  request: BriefRequest;
  briefing: Briefing;
  uncertain: Development[];
  gate: GateVerdict;
  sources: string[];
  sourceMeta: SourceMeta[];
  freshness?: DevelopmentFreshness[];
  receipt?: string;
  /** WorkOS user id when signed in at creation; absent for anonymous runs. */
  userId?: string;
  rounds: SearchRound[];
  context: string;
  today: string;
  createdAt: number;
}

export interface RunSummary {
  id: string;
  subject: string;
  meetingAt: string;
  kind: string;
  headline: string;
  score: number;
  pass: boolean;
  createdAt: number;
  /** Earliest development recheck-by date (YYYY-MM-DD), when dated. */
  recheckBy?: string;
  userId?: string;
}

export function newRunId(): string {
  return `run-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

// ── In-memory fallback ──────────────────────────────────────────────────────

const TTL_MS = 24 * 60 * 60 * 1000;
const MAX_RUNS = 24;
const memRuns = new Map<string, StoredRun>();

function memSave(run: StoredRun): void {
  memRuns.set(run.id, run);
  if (memRuns.size > MAX_RUNS) {
    const oldest = [...memRuns.entries()].sort((a, b) => a[1].createdAt - b[1].createdAt)[0];
    if (oldest) memRuns.delete(oldest[0]);
  }
}

function memGet(id: string): StoredRun | null {
  const run = memRuns.get(id);
  if (!run) return null;
  if (Date.now() - run.createdAt > TTL_MS) {
    memRuns.delete(id);
    return null;
  }
  return run;
}

function memList(): StoredRun[] {
  const now = Date.now();
  for (const [id, run] of memRuns) {
    if (now - run.createdAt > TTL_MS) memRuns.delete(id);
  }
  return [...memRuns.values()];
}

// ── Convex mode ─────────────────────────────────────────────────────────────

type ConvexDoc = Omit<StoredRun, "id"> & { runId: string };

let cachedClient: ConvexHttpClient | null | undefined;

function convexClient(): ConvexHttpClient | null {
  if (cachedClient !== undefined) return cachedClient;
  const url = process.env.CONVEX_URL?.trim() || process.env.NEXT_PUBLIC_CONVEX_URL?.trim();
  cachedClient = url ? new ConvexHttpClient(url) : null;
  return cachedClient;
}

function toConvexDoc(run: StoredRun): ConvexDoc {
  const { id, ...rest } = run;
  // Convex rejects undefined values — drop absent optionals.
  for (const k of Object.keys(rest) as (keyof typeof rest)[]) {
    if (rest[k] === undefined) delete rest[k];
  }
  return { ...rest, runId: id };
}

function fromConvexDoc(doc: ConvexDoc): StoredRun {
  const { runId, ...rest } = doc;
  return { ...rest, id: runId };
}

// ── Public async store API ──────────────────────────────────────────────────

export async function saveRun(run: StoredRun): Promise<void> {
  const client = convexClient();
  if (!client) {
    memSave(run);
    return;
  }
  await client.mutation(api.runs.saveRun, { doc: toConvexDoc(run) });
}

export async function getRun(id: string): Promise<StoredRun | null> {
  const client = convexClient();
  if (!client) return memGet(id);
  const doc = await client.query(api.runs.getRun, { runId: id });
  return doc ? fromConvexDoc(doc as ConvexDoc) : null;
}

function meetingTime(s: RunSummary): number {
  const t = new Date(s.meetingAt).getTime();
  return Number.isNaN(t) ? Number.POSITIVE_INFINITY : t;
}

function summarize(runs: StoredRun[]): RunSummary[] {
  return runs
    .map((r) => ({
      id: r.id,
      subject: r.request.subject,
      meetingAt: r.request.meetingAt,
      kind: r.request.kind,
      headline: r.briefing.headline,
      score: r.gate.score,
      pass: r.gate.pass,
      createdAt: r.createdAt,
      recheckBy: r.freshness
        ?.map((f) => f.recheckBy)
        .filter((d): d is string => !!d)
        .sort()[0],
      userId: r.userId,
    }))
    .sort((a, b) => meetingTime(a) - meetingTime(b) || b.createdAt - a.createdAt);
}

/**
 * Reserve one brief-creation slot against the Convex rate limiter
 * (per-IP fixed window). Returns null when Convex is not configured or
 * unreachable (local dev behaves as before); the brief route treats
 * null as allow and { ok: false } as 429.
 */
export async function reserveBriefSlot(
  key: string,
): Promise<{ ok: boolean; retryAfter?: number } | null> {
  const client = convexClient();
  if (!client) return null;
  try {
    return await client.mutation(api.briefGuard.reserveBrief, { key });
  } catch (err) {
    console.warn("rate limiter unreachable, allowing brief:", err instanceof Error ? err.message : err);
    return null;
  }
}

/** Finished runs, upcoming meetings first — the desk library. */
export async function listRuns(): Promise<RunSummary[]> {
  const client = convexClient();
  if (!client) return summarize(memList());
  const docs = await client.query(api.runs.listRuns, {});
  return summarize((docs as ConvexDoc[]).map(fromConvexDoc));
}
