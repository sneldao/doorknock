import { withAuth } from "@workos-inc/authkit-nextjs";
import { runStoreConfigured } from "@/lib/runs";

export const runtime = "nodejs";

// Current session for the client masthead. Always 200: `enabled` tells the
// client whether sign-in exists at all so it can hide auth chrome entirely.
export async function GET() {
  // Realtime desk library needs a Convex deployment that can actually serve
  // the keyed run store — a URL without the key would fail every call.
  const realtime = runStoreConfigured() && !!process.env.NEXT_PUBLIC_CONVEX_URL?.trim();
  if (!process.env.WORKOS_CLIENT_ID) {
    return Response.json({ enabled: false, user: null, realtime });
  }
  try {
    const { user } = await withAuth();
    return Response.json({
      enabled: true,
      realtime,
      user: user ? { id: user.id, email: user.email } : null,
    });
  } catch {
    return Response.json({ enabled: true, realtime, user: null });
  }
}
