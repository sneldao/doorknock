import { withAuth } from "@workos-inc/authkit-nextjs";
import { lookupPublicSource, MonidError } from "@/lib/monid";
import { PublicLookup } from "@/lib/public-sources";

export const runtime = "nodejs";

const MAX_BYTES = 1024;
const LIMIT = 10;
const WINDOW_MS = 60_000;

// per-process sliding window — applies before any upstream inspect call
const hits: number[] = [];
function limited(): boolean {
  const now = Date.now();
  while (hits.length && hits[0] <= now - WINDOW_MS) hits.shift();
  if (hits.length >= LIMIT) return true;
  hits.push(now);
  return false;
}

const json = (body: unknown, status: number) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });

const isLoopbackHost = (host: string) => {
  const h = host.toLowerCase().replace(/:\d+$/, "").replace(/^\[|\]$/g, "");
  return h === "localhost" || h === "127.0.0.1" || h === "::1";
};

/** Authorization — two shapes only:
 *  - loopback-only preview: DOORKNOCK_MONID_ORIGIN is an http://localhost or
 *    http://127.0.0.1 URL, the request's Origin parses to exactly that origin,
 *    the Host header matches its host, and any forwarding headers Next stamps
 *    are absent-or-loopback only.
 *  - authenticated remote: configured origin is a non-loopback https origin,
 *    Origin and Host match it exactly, and the request carries a
 *    WorkOS-authenticated user.
 *  Everything else — missing config, origin mismatch, forwarded remote
 *  clients — is denied. */
async function authorized(req: Request): Promise<boolean> {
  const configured = process.env.DOORKNOCK_MONID_ORIGIN?.trim();
  if (!configured) return false;
  let origin: URL;
  try {
    origin = new URL(configured);
  } catch {
    return false;
  }
  if (configured !== origin.origin || req.headers.get("origin") !== configured) return false;
  // Host comes from the request header — Next's internal req.url host can be
  // the bind address (0.0.0.0:3000) rather than what the browser asked for
  const host = req.headers.get("host") ?? "";
  if (host.toLowerCase() !== origin.host.toLowerCase()) return false;

  if (isLoopbackHost(origin.host)) {
    if (process.env.VERCEL || !["http:", "https:"].includes(origin.protocol)) return false;
    // Next's dev/base server stamps x-forwarded-* even for local requests;
    // only loopback values are tolerable on the loopback path
    const ip = req.headers.get("x-forwarded-for");
    const fwdHost = req.headers.get("x-forwarded-host");
    if (
      req.headers.has("forwarded") ||
      (fwdHost !== null && fwdHost !== origin.host) ||
      (ip !== null && !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(ip))
    )
      return false;
    return true;
  }
  // remote deployments must be https and carry an authenticated user
  if (origin.protocol !== "https:") return false;
  try {
    const { user } = await withAuth();
    return !!user;
  } catch {
    return false;
  }
}

export async function POST(req: Request) {
  const apiKey = process.env.MONID_API_KEY?.trim();
  if (process.env.DOORKNOCK_MONID !== "1" || !apiKey)
    return json({ error: "Public source lookup is not configured." }, 503);
  if (!(await authorized(req))) return json({ error: "Not allowed." }, 403);
  if ((req.headers.get("content-type") ?? "").split(";")[0].trim() !== "application/json")
    return json({ error: "Expected application/json." }, 400);
  const len = req.headers.get("content-length");
  if (len !== null && (!/^\d+$/.test(len) || Number(len) > MAX_BYTES))
    return json({ error: "Payload too large." }, 400);
  let raw: string;
  try {
    raw = await req.text();
  } catch {
    return json({ error: "Bad request." }, 400);
  }
  if (new TextEncoder().encode(raw).byteLength > MAX_BYTES)
    return json({ error: "Payload too large." }, 400);
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return json({ error: "Bad request." }, 400);
  }
  const lookup = PublicLookup.safeParse(parsed);
  if (!lookup.success) return json({ error: "Bad request." }, 400);
  if (limited()) return json({ error: "Rate limit exceeded — try again in a minute." }, 429);
  try {
    const result = await lookupPublicSource(lookup.data, apiKey);
    return json(result, 200);
  } catch (e) {
    if (e instanceof MonidError) return json({ error: e.message }, e.status === 403 ? 403 : 502);
    return json({ error: "Lookup unavailable." }, 502);
  }
}
