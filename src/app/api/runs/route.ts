import { canReadRun, currentUserId } from "@/lib/run-access";
import { listRuns, runStoreConfigured, type RunSummary } from "@/lib/runs";

// GET /api/runs — the desk library: finished runs, upcoming meetings first.
// Filtered server-side to what the current viewer may read; owner ids stay
// inside the store.

export const runtime = "nodejs";

export async function GET(): Promise<Response> {
  if (!runStoreConfigured()) {
    return Response.json(
      { error: "Brief storage is not configured. Set DOORKNOCK_RUN_KEY on the app and Convex." },
      { status: 503 },
    );
  }
  const viewer = await currentUserId();
  const runs = (await listRuns())
    .filter((r) => canReadRun(r, viewer))
    .map((r) => {
      const summary: Partial<RunSummary> = { ...r };
      delete summary.userId;
      return summary;
    });
  return Response.json(
    { runs },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
