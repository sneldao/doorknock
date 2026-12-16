import { mutation, query } from "./_generated/server";
import { v } from "convex/values";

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
  args: {},
  returns: v.array(v.object({ _id: v.id("watchlist"), ...WATCHLIST_DOC.fields })),
  handler: async (ctx) => {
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
    subject: v.string(),
    kind: v.string(),
    notes: v.optional(v.string()),
    enabled: v.optional(v.boolean()),
  },
  returns: v.id("watchlist"),
  handler: async (ctx, args) => {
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
  args: { id: v.id("watchlist") },
  returns: v.null(),
  handler: async (ctx, args) => {
    await ctx.db.patch(args.id, { lastRunAt: Date.now() });
    return null;
  },
});
