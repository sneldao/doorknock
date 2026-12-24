import { ConvexHttpClient } from "convex/browser";
import { api } from "../../../../convex/_generated/api";
import { normalizePilotFeedback } from "@/lib/pilot-promise-feedback";

export const runtime = "nodejs";

const WINDOW_MS = 10 * 60_000;
const MAX_SUBMISSIONS = 5;
const MAX_KEYS = 1_000;
const hits = new Map<string, { n: number; reset: number }>();
let cachedClient: ConvexHttpClient | null | undefined;

function convexClient(): ConvexHttpClient | null {
  if (cachedClient !== undefined) return cachedClient;
  const url = process.env.CONVEX_URL?.trim() || process.env.NEXT_PUBLIC_CONVEX_URL?.trim();
  cachedClient = url ? new ConvexHttpClient(url) : null;
  return cachedClient;
}

function retryAfterSeconds(ip: string): number {
  const now = Date.now();
  let entry = hits.get(ip);
  if (entry && now >= entry.reset) {
    hits.delete(ip);
    entry = undefined;
  }
  if (!entry) {
    if (hits.size >= MAX_KEYS) {
      for (const [key, value] of hits) if (now >= value.reset) hits.delete(key);
      if (hits.size >= MAX_KEYS) {
        const oldest = hits.keys().next().value;
        if (oldest !== undefined) hits.delete(oldest);
      }
    }
    entry = { n: 0, reset: now + WINDOW_MS };
    hits.set(ip, entry);
  }
  entry.n++;
  return entry.n <= MAX_SUBMISSIONS ? 0 : Math.max(1, Math.ceil((entry.reset - now) / 1000));
}

export async function POST(req: Request): Promise<Response> {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const retry = retryAfterSeconds(ip);
  if (retry > 0) {
    return Response.json(
      { error: "feedback limit reached — try again shortly" },
      { status: 429, headers: { "Retry-After": String(retry) } },
    );
  }
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "invalid JSON body" }, { status: 400 });
  }
  const feedback = normalizePilotFeedback(body);
  if (!feedback) {
    return Response.json({ error: "invalid feedback" }, { status: 400 });
  }
  const client = convexClient();
  const serverKey = process.env.DOORKNOCK_RUN_KEY?.trim();
  if (!client || !serverKey) {
    return Response.json(
      { error: "Feedback storage is not configured on this desk." },
      { status: 503 },
    );
  }
  try {
    await client.mutation(api.pilotPromise.saveFeedback, {
      serverKey,
      doc: { ...feedback, createdAt: Date.now() },
    });
  } catch {
    return Response.json({ error: "Feedback storage is unavailable." }, { status: 503 });
  }
  return Response.json(
    { ok: true },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
