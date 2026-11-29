import type { BriefRequest, Briefing, Development, GateVerdict, SearchRound, SourceMeta } from "./types";

// Finished runs, kept in memory so a brief can be re-opened at a stable URL
// (?run=<id>) — which is what Kane CLI audits in a real browser. Single
// process, TTL'd, capped: plenty for a desk tool, not a database.

export interface StoredRun {
  id: string;
  request: BriefRequest;
  briefing: Briefing;
  uncertain: Development[];
  gate: GateVerdict;
  sources: string[];
  sourceMeta: SourceMeta[];
  rounds: SearchRound[];
  context: string;
  today: string;
  createdAt: number;
}

const TTL_MS = 24 * 60 * 60 * 1000;
const MAX_RUNS = 24;

const runs = new Map<string, StoredRun>();

export function newRunId(): string {
  return `run-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function saveRun(run: StoredRun): void {
  runs.set(run.id, run);
  if (runs.size > MAX_RUNS) {
    const oldest = [...runs.entries()].sort((a, b) => a[1].createdAt - b[1].createdAt)[0];
    if (oldest) runs.delete(oldest[0]);
  }
}

export function getRun(id: string): StoredRun | null {
  const run = runs.get(id);
  if (!run) return null;
  if (Date.now() - run.createdAt > TTL_MS) {
    runs.delete(id);
    return null;
  }
  return run;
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
}

function meetingTime(s: RunSummary): number {
  const t = new Date(s.meetingAt).getTime();
  return Number.isNaN(t) ? Number.POSITIVE_INFINITY : t;
}

/** Finished runs, upcoming meetings first — the desk library. */
export function listRuns(): RunSummary[] {
  const now = Date.now();
  for (const [id, run] of runs) {
    if (now - run.createdAt > TTL_MS) runs.delete(id);
  }
  return [...runs.values()]
    .map((r) => ({
      id: r.id,
      subject: r.request.subject,
      meetingAt: r.request.meetingAt,
      kind: r.request.kind,
      headline: r.briefing.headline,
      score: r.gate.score,
      pass: r.gate.pass,
      createdAt: r.createdAt,
    }))
    .sort((a, b) => meetingTime(a) - meetingTime(b) || b.createdAt - a.createdAt);
}
