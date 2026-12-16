import { authkitProxy } from "@workos-inc/authkit-nextjs";

// Next.js 16 proxy (formerly middleware) — AuthKit session management.
// Optional auth: no route requires a session here; the proxy refreshes
// sessions when present and otherwise passes requests through, so the
// anonymous brief flow (and Kane's audits) are unchanged.
export default authkitProxy();

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
