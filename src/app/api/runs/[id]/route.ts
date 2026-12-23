import { trustSummary } from "@/lib/brief-answers";
import { kaneAvailable, kaneEnabled } from "@/lib/kane";
import { readBrief } from "@/lib/run-access";
import { runStoreConfigured } from "@/lib/runs";

// GET /api/runs/<id> — the stored brief behind /?run=<id>. This is the page
// Kane CLI opens in a real browser to audit the rendered document. "sample"
// is the archived demo brief, readable without providers.

export const runtime = "nodejs";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await params;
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
  // Kane can't log in as the owner — verification only applies to the
  // shared anonymous desk, never to private briefs or the archived sample.
  const canVerify =
    id !== "sample" && !run.userId && kaneEnabled() && (await kaneAvailable());
  return Response.json(
    {
      id,
      briefing: run.briefing,
      uncertain: run.uncertain,
      gate: run.gate,
      sources: run.sources,
      sourceMeta: run.sourceMeta ?? [],
      freshness: run.freshness ?? [],
      receipt: run.receipt ?? null,
      kane: run.kane ?? null,
      evidenceUrl: `/evidence/${encodeURIComponent(id)}`,
      trust: trustSummary(run),
      canVerify,
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
