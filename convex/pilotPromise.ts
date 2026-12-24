import { env, mutation, query } from "./_generated/server";
import { v } from "convex/values";

function requireServer(key: string) {
  const expected = env.DOORKNOCK_RUN_KEY?.trim();
  if (!expected || key !== expected) throw new Error("Feedback store access denied");
}

const FEEDBACK_DOC = v.object({
  firstChoice: v.string(),
  finalChoice: v.string(),
  selectedTeams: v.array(v.string()),
  availableHours: v.number(),
  plannedHours: v.number(),
  fits: v.boolean(),
  questions: v.array(v.string()),
  role: v.optional(v.string()),
  frequency: v.optional(v.string()),
  reflection: v.optional(v.string()),
  channel: v.optional(v.string()),
  createdAt: v.number(),
});

export const saveFeedback = mutation({
  args: { doc: FEEDBACK_DOC, serverKey: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    requireServer(args.serverKey);
    await ctx.db.insert("pilotPromiseFeedback", args.doc);
    return null;
  },
});

export const listFeedback = query({
  args: { serverKey: v.string() },
  returns: v.array(FEEDBACK_DOC),
  handler: async (ctx, args) => {
    requireServer(args.serverKey);
    const docs = await ctx.db
      .query("pilotPromiseFeedback")
      .withIndex("by_createdAt")
      .order("desc")
      .take(200);
    return docs.map((doc) => {
      const rest: Record<string, unknown> = { ...doc };
      delete rest._id;
      delete rest._creationTime;
      return rest as (typeof docs)[number];
    });
  },
});
