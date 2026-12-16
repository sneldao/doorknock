import { internalMutation, mutation, query } from "./_generated/server";
import { v } from "convex/values";

// Finished briefing runs — the Convex replacement for the old in-memory
// store (src/lib/runs.ts). All reads go through indexes; no table scans.

const CONVEX_DOC = v.object({
  runId: v.string(),
  request: v.any(),
  briefing: v.any(),
  uncertain: v.any(),
  gate: v.any(),
  sources: v.array(v.string()),
  sourceMeta: v.any(),
  freshness: v.optional(v.any()),
  receipt: v.optional(v.string()),
  userId: v.optional(v.string()),
  rounds: v.any(),
  context: v.string(),
  today: v.string(),
  createdAt: v.number(),
});

/** Upsert a finished run by its public runId (the `?run=` id in URLs). */
export const saveRun = mutation({
  args: { doc: CONVEX_DOC },
  returns: v.string(),
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("briefs")
      .withIndex("by_runId", (q) => q.eq("runId", args.doc.runId))
      .unique();
    if (existing) {
      await ctx.db.replace(existing._id, args.doc);
    } else {
      await ctx.db.insert("briefs", args.doc);
    }
    return args.doc.runId;
  },
});

/** One run by public runId, or null. Index-backed, never a scan. */
export const getRun = query({
  args: { runId: v.string() },
  returns: v.union(CONVEX_DOC, v.null()),
  handler: async (ctx, args) => {
    const doc = await ctx.db
      .query("briefs")
      .withIndex("by_runId", (q) => q.eq("runId", args.runId))
      .unique();
    if (!doc) return null;
    const rest: Record<string, unknown> = { ...doc };
    delete rest._id;
    delete rest._creationTime;
    return rest as typeof doc;
  },
});

/** Recent runs for the desk library (bounded — caller sorts/maps). */
export const listRuns = query({
  args: {},
  returns: v.array(CONVEX_DOC),
  handler: async (ctx) => {
    const docs = await ctx.db
      .query("briefs")
      .withIndex("by_createdAt")
      .order("desc")
      .take(100);
    return docs.map((doc) => {
      const rest: Record<string, unknown> = { ...doc };
      delete rest._id;
      delete rest._creationTime;
      return rest as (typeof docs)[number];
    });
  },
});

/** Delete runs older than the old 24h in-memory TTL. Called by cron. */
export const cleanupOldRuns = internalMutation({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    const stale = await ctx.db
      .query("briefs")
      .withIndex("by_createdAt", (q) => q.lt("createdAt", cutoff))
      .take(100);
    for (const doc of stale) {
      await ctx.db.delete(doc._id);
    }
    return stale.length;
  },
});
