import { listRuns } from "@/lib/runs";

// GET /api/runs — the desk library: finished runs, upcoming meetings first.

export const runtime = "nodejs";

export async function GET(): Promise<Response> {
  return Response.json({ runs: await listRuns() });
}
