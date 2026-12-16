import { withAuth } from "@workos-inc/authkit-nextjs";

export const runtime = "nodejs";

// Current session for the client masthead + library filtering.
// Always 200: { user: null } when signed out or auth is unconfigured.
export async function GET() {
  if (!process.env.WORKOS_CLIENT_ID) {
    return Response.json({ user: null });
  }
  try {
    const { user } = await withAuth();
    return Response.json({ user: user ? { id: user.id, email: user.email } : null });
  } catch {
    return Response.json({ user: null });
  }
}
