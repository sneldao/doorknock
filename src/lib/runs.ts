import { ConvexHttpClient } from "convex/browser";
import { api } from "../../convex/_generated/api";
import type { BriefRequest, Briefing, Development, DevelopmentFreshness, GateVerdict, SearchRound, SourceMeta, StoredKane } from "./types";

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
  /** Latest Kane browser-verification record, when the run was verified. */
  kane?: StoredKane;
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
  return `run-${crypto.randomUUID()}`;
}

// ── In-memory fallback ──────────────────────────────────────────────────────

const TTL_MS = 24 * 60 * 60 * 1000;
const MAX_RUNS = 24;
// globalThis so every Next route bundle shares one fallback store.
const memory = globalThis as typeof globalThis & { doorknockRuns?: Map<string, StoredRun> };
const memRuns = (memory.doorknockRuns ??= new Map<string, StoredRun>());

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
  // Convex validation errors echo call args — never let the serverKey (or
  // document contents) leak into a thrown error.
  try {
    await client.mutation(api.runs.saveRun, { serverKey: runStoreKey(), doc: toConvexDoc(run) });
  } catch {
    throw new Error("Brief storage is unavailable.");
  }
}

/** Attach the latest Kane verdict to a stored run — verification metadata
 *  only; never touches briefing content, so the run receipt stays valid. */
export async function setRunKane(id: string, kane: StoredKane): Promise<void> {
  const client = convexClient();
  if (!client) {
    const run = memGet(id);
    if (run) run.kane = kane;
    return;
  }
  try {
    await client.mutation(api.runs.setRunKane, { serverKey: runStoreKey(), runId: id, kane });
  } catch {
    throw new Error("Brief storage is unavailable.");
  }
}

export async function getRun(id: string): Promise<StoredRun | null> {
  const client = convexClient();
  if (!client) return memGet(id);
  let doc: unknown;
  try {
    doc = await client.query(api.runs.getRun, { serverKey: runStoreKey(), runId: id });
  } catch {
    throw new Error("Brief storage is unavailable.");
  }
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
export type SlotReservation = {
  ok: boolean;
  retryAfter?: number;
  scope?: "ip" | "global";
};

export async function reserveBriefSlot(
  key: string,
): Promise<SlotReservation | null> {
  return reserveSlot("reserveBrief", key, "brief");
}

// Kane verification is the most expensive thing a caller can trigger —
// per-IP plus the global daily breaker apply before any credits burn.
export async function reserveVerifySlot(
  key: string,
): Promise<SlotReservation | null> {
  return reserveSlot("reserveVerify", key, "verify");
}

async function reserveSlot(
  mutationName: "reserveBrief" | "reserveVerify",
  key: string,
  label: string,
): Promise<SlotReservation | null> {
  const client = convexClient();
  if (!client) return null;
  try {
    return await client.mutation(api.briefGuard[mutationName], {
      key,
      serverKey: runStoreKey(),
    });
  } catch (err) {
    console.warn(`rate limiter unreachable, allowing ${label}:`, err instanceof Error ? err.message : err);
    return null;
  }
}

/** True when no Convex deployment is configured (pure in-memory mode) or
 *  the server key gating it is set. A Convex URL without the key must fail
 *  closed — the deployment would reject every call anyway, and clients
 *  must never see a half-configured store. */
export function runStoreConfigured(): boolean {
  const convex = process.env.CONVEX_URL?.trim() || process.env.NEXT_PUBLIC_CONVEX_URL?.trim();
  return !convex || !!process.env.DOORKNOCK_RUN_KEY?.trim();
}

// Server-only key gating the Convex run store — must match
// DOORKNOCK_RUN_KEY configured on the Convex deployment. Never exposed to
// clients; a missing key fails closed rather than opening the store.
function runStoreKey(): string {
  const key = process.env.DOORKNOCK_RUN_KEY?.trim();
  if (!key) throw new Error("Run store access denied");
  return key;
}

/** Finished runs, upcoming meetings first — the desk library. */
export async function listRuns(): Promise<RunSummary[]> {
  const client = convexClient();
  if (!client) return summarize(memList());
  let docs: unknown;
  try {
    docs = await client.query(api.runs.listRuns, { serverKey: runStoreKey() });
  } catch {
    throw new Error("Brief storage is unavailable.");
  }
  return summarize((docs as ConvexDoc[]).map(fromConvexDoc));
}
