import { withAuth } from "@workos-inc/authkit-nextjs";
import { runBriefing, type RunResult } from "@/lib/crew";
import { kaneAvailable, kaneEnabled } from "@/lib/kane";
import { llmEnabled } from "@/lib/llm";
import { captureServerError } from "@/lib/sentry-capture";
import { newRunId, reserveBriefSlot, saveRun } from "@/lib/runs";
import { tavilyEnabled } from "@/lib/tavily";

// POST /api/brief — start a briefing run, stream the crew's events as SSE,
// finish with `done` (or `error`).

export const runtime = "nodejs";
export const maxDuration = 300;

const MAX_CONCURRENT = 3;
let inFlight = 0;

export async function POST(req: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "invalid JSON body" }, { status: 400 });
  }

  if (!llmEnabled()) {
    return Response.json(
      { error: "No model endpoint configured — set BIFROST_BASE_URL, LLM_BASE_URL + LLM_API_KEY, or a keyless LLM_BASE_URL gateway." },
      { status: 503 },
    );
  }
  if (!tavilyEnabled()) {
    return Response.json({ error: "Tavily is not configured — set TAVILY_API_KEY or TAVILY_BASE_URL." }, { status: 503 });
  }
  if (inFlight >= MAX_CONCURRENT) {
    return Response.json({ error: "Too many runs in flight — try again in a moment." }, { status: 429 });
  }

  // Per-IP budget via the Convex rate limiter (10 briefs/hour/IP) when
  // Convex is configured; fail-open when it is not (local dev).
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const reservation = await reserveBriefSlot(ip);
  if (reservation && !reservation.ok) {
    return Response.json(
      {
        error: "Brief budget for this network is exhausted — try again later.",
        ...(reservation.retryAfter ? { retryAfter: reservation.retryAfter } : {}),
      },
      { status: 429 },
    );
  }

  const encoder = new TextEncoder();
  inFlight++;
  const autoVerify =
    kaneEnabled() &&
    process.env.KANE_AUTO_VERIFY !== "off" &&
    (await kaneAvailable());

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        controller.enqueue(
          encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
        );
      };
      // The store is async (Convex or in-memory): hold the `done` event
      // until the run is persisted, so the runId in it always resolves.
      let pendingDone: Record<string, unknown> | null = null;
      const getPendingDone = (): Record<string, unknown> | null => pendingDone;
      const emit = (e: unknown) => {
        const typed = e as { type: string };
        if (typed.type === "done" && captured) {
          pendingDone = typed as Record<string, unknown>;
          return;
        }
        send(typed.type, typed);
      };
      let captured: RunResult | null = null;
      const getCaptured = (): RunResult | null => captured;
      try {
        await runBriefing(
          body,
          emit,
          (r) => {
            captured = r;
          },
        );
        // `captured`/`pendingDone` are assigned from runBriefing callbacks —
        // read them through helpers so TS doesn't narrow them to null.
        const result = getCaptured();
        const donePayload = getPendingDone();
        if (donePayload && result) {
          // Demo affordance: DOORKNOCK_SABOTAGE=strip-source-links injects a
          // real defect into the artifact (every development loses its
          // source links) so Kane CLI has something true to catch and the
          // FIXER loop has something real to repair. Off by default.
          if (process.env.DOORKNOCK_SABOTAGE === "strip-source-links") {
            for (const d of result.briefing.keyDevelopments) d.sourceUrls = [];
          }
          const runId = newRunId();
          // Optional auth: signed-in runs carry the WorkOS user id;
          // anonymous runs are unchanged (no userId field stored).
          let userId: string | undefined;
          if (process.env.WORKOS_CLIENT_ID) {
            try {
              const { user } = await withAuth();
              userId = user?.id;
            } catch {
              userId = undefined;
            }
          }
          await saveRun({ id: runId, ...result, userId, createdAt: Date.now() });
          send("done", { ...donePayload, runId, autoVerify });
        }
      } catch (err) {
        await captureServerError(err, { route: "api/brief" });
        send("error", {
          type: "error",
          message: err instanceof Error ? err.message : "The crew hit an unexpected failure.",
        });
      } finally {
        inFlight--;
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
