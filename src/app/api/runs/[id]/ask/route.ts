import { z } from "zod";
import { answerBrief, trustSummary } from "@/lib/brief-answers";
import { readBrief } from "@/lib/run-access";
import { runStoreConfigured } from "@/lib/runs";

// POST /api/runs/<id>/ask — bounded follow-up answers over the sealed run.
// No model, no persistence, no external research: every item is extracted
// from stored text and sealed sources.

export const runtime = "nodejs";

const AskSchema = z.strictObject({ question: z.string().trim().min(1).max(400) });

// Cheap fixed-window per-IP cap (60 asks/minute per process, across
// briefs). Bounded key space, nothing persisted.
const WINDOW_MS = 60_000;
const MAX_ASKS = 60;
const MAX_KEYS = 10_000;
const hits = new Map<string, { n: number; reset: number }>();

function retryAfterSeconds(ip: string): number {
  const now = Date.now();
  let e = hits.get(ip);
  if (e && now >= e.reset) {
    // Reinsert so the Map's insertion order tracks oldest windows.
    hits.delete(ip);
    e = undefined;
  }
  if (!e) {
    if (hits.size >= MAX_KEYS) {
      for (const [k, v] of hits) if (now >= v.reset) hits.delete(k);
      if (hits.size >= MAX_KEYS) {
        const oldest = hits.keys().next().value;
        if (oldest !== undefined) hits.delete(oldest);
      }
    }
    e = { n: 0, reset: now + WINDOW_MS };
    hits.set(ip, e);
  }
  e.n++;
  return e.n <= MAX_ASKS ? 0 : Math.max(1, Math.ceil((e.reset - now) / 1000));
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await params;
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const retry = retryAfterSeconds(ip);
  if (retry > 0) {
    return Response.json(
      { error: "ask limit reached — try again shortly" },
      { status: 429, headers: { "Retry-After": String(retry) } },
    );
  }
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "invalid JSON body" }, { status: 400 });
  }
  const parsed = AskSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "invalid ask request" }, { status: 400 });
  }
  if (id !== "sample" && !runStoreConfigured()) {
    return Response.json(
      { error: "Brief storage is not configured. Set DOORKNOCK_RUN_KEY on the app and Convex." },
      { status: 503 },
    );
  }
  const run = await readBrief(id);
  if (!run) {
    return Response.json({ error: "run not found or expired" }, { status: 404 });
  }
  const trust = trustSummary(run);
  return Response.json(
    { id, answer: answerBrief(run, parsed.data.question, trust), trust },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
