import { authkitProxy } from "@workos-inc/authkit-nextjs";
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";

// Next.js 16 proxy (formerly middleware) — AuthKit session management.
// Optional auth: no route requires a session here; the proxy refreshes
// sessions when present and otherwise passes requests through, so the
// anonymous brief flow (and Kane's audits) are unchanged. When WorkOS is
// unconfigured the proxy is a strict no-op — no sign-in machinery runs.
const authkit = process.env.WORKOS_CLIENT_ID ? authkitProxy() : null;

export default function proxy(request: NextRequest, event: NextFetchEvent) {
  if (!authkit) return NextResponse.next();
  return authkit(request, event);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
