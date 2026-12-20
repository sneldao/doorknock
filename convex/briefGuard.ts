import { DAY, HOUR, RateLimiter } from "@convex-dev/rate-limiter";
import { components } from "./_generated/api";
import { internalMutation, mutation } from "./_generated/server";
import { v } from "convex/values";

// Per-IP brief-creation budget (@convex-dev/rate-limiter component).
// The Next.js route calls reserveBrief before starting a run; the
// in-process MAX_CONCURRENT cap in the route is unchanged. Fails closed
// inside Convex (component semantics); the Next client treats an
// unreachable Convex as unlimited so local dev keeps working.
const limiter = new RateLimiter(components.rateLimiter, {
  brief: { kind: "fixed window", rate: 10, period: HOUR },
  messagingBrief: { kind: "fixed window", rate: 3, period: DAY },
});

export const reserveBrief = mutation({
  args: { key: v.string() },
  returns: v.object({ ok: v.boolean(), retryAfter: v.optional(v.number()) }),
  handler: async (ctx, args) => {
    const status = await limiter.limit(ctx, "brief", { key: args.key, throws: false });
    return status.ok
      ? { ok: true }
      : { ok: false, retryAfter: status.retryAfter };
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
