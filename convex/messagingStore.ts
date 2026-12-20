import { internalMutation, internalQuery } from "./_generated/server";
import { v } from "convex/values";

export const touchSpace = internalMutation({
  args: { spaceId: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const now = Date.now();
    const existing = await ctx.db
      .query("messagingSpaces")
      .withIndex("by_spaceId", (q) => q.eq("spaceId", args.spaceId))
      .unique();
    if (existing) {
      await ctx.db.patch(existing._id, { updatedAt: now });
    } else {
      await ctx.db.insert("messagingSpaces", {
        spaceId: args.spaceId,
        createdAt: now,
        updatedAt: now,
      });
    }
    return null;
  },
});

export const getSpaceState = internalQuery({
  args: { spaceId: v.string() },
  returns: v.union(
    v.object({
      spaceId: v.string(),
      activeRunId: v.optional(v.string()),
      createdAt: v.number(),
      updatedAt: v.number(),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const doc = await ctx.db
      .query("messagingSpaces")
      .withIndex("by_spaceId", (q) => q.eq("spaceId", args.spaceId))
      .unique();
    if (!doc) return null;
    return {
      spaceId: doc.spaceId,
      ...(doc.activeRunId ? { activeRunId: doc.activeRunId } : {}),
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    };
  },
});

export const setActiveRun = internalMutation({
  args: { spaceId: v.string(), runId: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const now = Date.now();
    const existing = await ctx.db
      .query("messagingSpaces")
      .withIndex("by_spaceId", (q) => q.eq("spaceId", args.spaceId))
      .unique();
    if (existing) {
      await ctx.db.patch(existing._id, { activeRunId: args.runId, updatedAt: now });
    } else {
      await ctx.db.insert("messagingSpaces", {
        spaceId: args.spaceId,
        activeRunId: args.runId,
        createdAt: now,
        updatedAt: now,
      });
    }
    return null;
  },
});

export const publicRunMeta = internalQuery({
  args: { runId: v.string() },
  returns: v.union(
    v.object({
      runId: v.string(),
      subject: v.string(),
      headline: v.string(),
      pass: v.boolean(),
      score: v.number(),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const doc = await ctx.db
      .query("briefs")
      .withIndex("by_runId", (q) => q.eq("runId", args.runId))
      .unique();
    if (!doc || doc.userId) return null;
    return {
      runId: doc.runId,
      subject: typeof doc.request?.subject === "string" ? doc.request.subject : "Unknown subject",
      headline: typeof doc.briefing?.headline === "string" ? doc.briefing.headline : "Untitled brief",
      pass: doc.gate?.pass === true,
      score: typeof doc.gate?.score === "number" ? doc.gate.score : 0,
    };
  },
});
