import { env, internalMutation, mutation, query } from "./_generated/server";
import { v } from "convex/values";

// Finished briefing runs — the Convex replacement for the old in-memory
// store (src/lib/runs.ts). All reads go through indexes; no table scans.

// Run documents are private product data: every mutation/query requires the
// server-only run key shared with the Next backend (DOORKNOCK_RUN_KEY on
// both sides). The public surface is deskRevision() below — ids only.
function requireServer(key: string) {
  const expected = env.DOORKNOCK_RUN_KEY?.trim();
  if (!expected || key !== expected) throw new Error("Run store access denied");
}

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
  kane: v.optional(v.any()),
  userId: v.optional(v.string()),
  rounds: v.any(),
  context: v.string(),
  today: v.string(),
  createdAt: v.number(),
});

/** Upsert a finished run by its public runId (the `?run=` id in URLs). */
export const saveRun = mutation({
  args: { doc: CONVEX_DOC, serverKey: v.string() },
  returns: v.string(),
  handler: async (ctx, args) => {
    requireServer(args.serverKey);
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

/** Attach the latest Kane verdict to a run — metadata-only patch, so the
 *  tamper-evident receipt over the brief contents stays valid. */
export const setRunKane = mutation({
  args: { runId: v.string(), kane: v.any(), serverKey: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    requireServer(args.serverKey);
    const doc = await ctx.db
      .query("briefs")
      .withIndex("by_runId", (q) => q.eq("runId", args.runId))
      .unique();
    if (doc) await ctx.db.patch(doc._id, { kane: args.kane });
    return null;
  },
});

/** One run by public runId, or null. Index-backed, never a scan. */
export const getRun = query({
  args: { runId: v.string(), serverKey: v.string() },
  returns: v.union(CONVEX_DOC, v.null()),
  handler: async (ctx, args) => {
    requireServer(args.serverKey);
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
  args: { serverKey: v.string() },
  returns: v.array(CONVEX_DOC),
  handler: async (ctx, args) => {
    requireServer(args.serverKey);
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

/** Public invalidation feed: runIds of anonymous (guest) briefs only.
 *  Clients use it to re-fetch the server-filtered list — no documents,
 *  notes or owner ids ever leave this boundary. */
export const deskRevision = query({
  args: {},
  returns: v.array(v.string()),
  handler: async (ctx) => {
    const docs = await ctx.db.query("briefs").withIndex("by_createdAt").order("desc").take(100);
    return docs.filter((doc) => !doc.userId).map((doc) => doc.runId);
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
