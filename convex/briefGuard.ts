import { DAY, HOUR, RateLimiter } from "@convex-dev/rate-limiter";
import { components } from "./_generated/api";
import { internalMutation, mutation, type MutationCtx } from "./_generated/server";
import { v } from "convex/values";

// Cost-exposure guard (@convex-dev/rate-limiter component).
//
// Two independent layers:
// - per-IP budgets (UX control — stops honest accidents, shapes abuse)
// - global daily circuit breakers keyed on a shared "global" counter
//   (cost control — immune to IP rotation; when a breaker trips every
//   caller gets 429 until the window resets, so worst-case daily spend
//   is a known constant: cap x unit cost)
//
// The Next.js routes reserve before starting work; the in-process
// MAX_CONCURRENT caps in the routes are unchanged. Fails closed inside
// Convex (component semantics); the Next client treats an unreachable
// Convex as unlimited so local dev keeps working.
//
// The server key matters here beyond privacy: without it anyone who
// knows the deployment URL could call these mutations directly and burn
// the global budget — a denial of service on the cap itself.
const limiter = new RateLimiter(components.rateLimiter, {
  brief: { kind: "fixed window", rate: 10, period: HOUR },
  briefGlobal: { kind: "fixed window", rate: 30, period: DAY },
  verify: { kind: "fixed window", rate: 5, period: HOUR },
  verifyGlobal: { kind: "fixed window", rate: 8, period: DAY },
  messagingBrief: { kind: "fixed window", rate: 3, period: DAY },
});

const env = process.env;

function requireServer(key: string) {
  const expected = env.DOORKNOCK_RUN_KEY?.trim();
  if (!expected || key !== expected) throw new Error("Run store access denied");
}

type Reservation = {
  ok: boolean;
  retryAfter?: number;
  scope?: "ip" | "global";
};

// Reserve one unit of the per-IP budget AND one of the global breaker in
// a single mutation so a caller cannot consume one without the other.
// Per-IP is checked first: a tripped global breaker must not eat the
// honest user's per-IP budget on every attempt.
async function reservePair(
  ctx: MutationCtx,
  ipKey: string,
  perIp: "brief" | "verify",
  global: "briefGlobal" | "verifyGlobal",
): Promise<Reservation> {
  const shared = await limiter.limit(ctx, global, { key: "global", throws: false });
  if (!shared.ok) return { ok: false, retryAfter: shared.retryAfter, scope: "global" };
  const mine = await limiter.limit(ctx, perIp, { key: ipKey, throws: false });
  if (!mine.ok) return { ok: false, retryAfter: mine.retryAfter, scope: "ip" };
  return { ok: true };
}

export const reserveBrief = mutation({
  args: { key: v.string(), serverKey: v.string() },
  returns: v.object({
    ok: v.boolean(),
    retryAfter: v.optional(v.number()),
    scope: v.optional(v.union(v.literal("ip"), v.literal("global"))),
  }),
  handler: async (ctx, args): Promise<Reservation> => {
    requireServer(args.serverKey);
    return reservePair(ctx, args.key, "brief", "briefGlobal");
  },
});

export const reserveVerify = mutation({
  args: { key: v.string(), serverKey: v.string() },
  returns: v.object({
    ok: v.boolean(),
    retryAfter: v.optional(v.number()),
    scope: v.optional(v.union(v.literal("ip"), v.literal("global"))),
  }),
  handler: async (ctx, args): Promise<Reservation> => {
    requireServer(args.serverKey);
    return reservePair(ctx, args.key, "verify", "verifyGlobal");
  },
});

export const reserveMessagingBrief = internalMutation({
  args: { key: v.string() },
  returns: v.object({ ok: v.boolean(), retryAfter: v.optional(v.number()) }),
  handler: async (ctx, args) => {
    const status = await limiter.limit(ctx, "messagingBrief", { key: args.key, throws: false });
    return status.ok
      ? { ok: true }
      : { ok: false, retryAfter: status.retryAfter };
  },
});
