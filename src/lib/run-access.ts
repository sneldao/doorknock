import type { BriefSnapshot } from "./brief-answers";
import { getRun } from "./runs";
import type { StoredKane } from "./types";
import { sampleBrief } from "./sample-brief";

// Run visibility boundary. Anonymous briefs stay a shared demo desk;
// signed-in briefs are readable only by their owner. userId is resolved
// from the WorkOS session on the server — never accepted from a request.

export async function currentUserId(): Promise<string | undefined> {
  if (!process.env.WORKOS_CLIENT_ID) return undefined;
  // Lazy: authkit pulls in `server-only`, which throws outside a server
  // bundle (tests, scripts). Auth failures propagate — never downgrade a
  // signed-in request to guest.
  const { withAuth } = await import("@workos-inc/authkit-nextjs");
  return (await withAuth()).user?.id;
}

export function canReadRun(run: { userId?: string }, viewer?: string): boolean {
  return !run.userId || run.userId === viewer;
}

export async function readableRun(id: string) {
  const run = await getRun(id);
  return run && canReadRun(run, await currentUserId()) ? run : null;
}

export async function readBrief(
  id: string,
): Promise<(BriefSnapshot & { userId?: string; kane?: StoredKane }) | null> {
  return id === "sample" ? sampleBrief : readableRun(id);
}
