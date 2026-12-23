import { mutation, query } from "./_generated/server";
import { v } from "convex/values";

const env = process.env;

// Server-key gated like the run store: unkeyed, anyone could add subjects
// to the watchlist and the morning cron would brief them daily at the
// operator's expense — the cost breakers cap the blast radius, but the
// watchlist itself must not be world-writable. The subjects being watched
// can also be sensitive, so reads are keyed too.
function requireServer(key: string) {
  const expected = env.DOORKNOCK_RUN_KEY?.trim();
  if (!expected || key !== expected) throw new Error("Run store access denied");
}

// Morning-digest watchlist — replaces the hand-edited agenda.json as the
// source for scripts/morning-brief.mjs when Convex is configured.
// The script (operator/cron-triggered on the Sprite) reads enabled
// entries, runs briefs through the normal API, then stamps lastRunAt.

const WATCHLIST_DOC = v.object({
  subject: v.string(),
  kind: v.string(),
  notes: v.optional(v.string()),
  enabled: v.boolean(),
  lastRunAt: v.optional(v.number()),
  createdAt: v.number(),
});

export const listEnabled = query({
  args: { serverKey: v.string() },
  returns: v.array(v.object({ _id: v.id("watchlist"), ...WATCHLIST_DOC.fields })),
  handler: async (ctx, args) => {
    requireServer(args.serverKey);
    const docs = await ctx.db.query("watchlist").withIndex("by_enabled", (q) => q.eq("enabled", true)).collect();
    return docs.map((doc) => {
      const rest: Record<string, unknown> = { ...doc };
      delete rest._creationTime;
      return rest as (typeof docs)[number];
    });
  },
});

export const addWatchlist = mutation({
  args: {
    serverKey: v.string(),
    subject: v.string(),
    kind: v.string(),
    notes: v.optional(v.string()),
    enabled: v.optional(v.boolean()),
  },
  returns: v.id("watchlist"),
  handler: async (ctx, args) => {
    requireServer(args.serverKey);
    return await ctx.db.insert("watchlist", {
      subject: args.subject,
      kind: args.kind,
      notes: args.notes,
      enabled: args.enabled ?? true,
      createdAt: Date.now(),
    });
  },
});

export const markRun = mutation({
  args: { serverKey: v.string(), id: v.id("watchlist") },
  returns: v.null(),
  handler: async (ctx, args) => {
    requireServer(args.serverKey);
    await ctx.db.patch(args.id, { lastRunAt: Date.now() });
    return null;
  },
});

// The way out: an entry that should stop consuming the daily budget.
export const removeWatchlist = mutation({
  args: { serverKey: v.string(), id: v.id("watchlist") },
  returns: v.null(),
  handler: async (ctx, args) => {
    requireServer(args.serverKey);
    await ctx.db.delete(args.id);
    return null;
  },
});
