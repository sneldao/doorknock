import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

// One finished briefing run — mirrors StoredRun in src/lib/runs.ts.
// Nested shapes (briefing, gate, rounds…) are stored as validated blobs:
// they are produced by the app's zod schemas server-side, and Convex
// validators guard the table shape + indexes, which is what reads use.
export default defineSchema({
  briefs: defineTable({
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
  })
    .index("by_runId", ["runId"])
    .index("by_createdAt", ["createdAt"]),

  watchlist: defineTable({
    subject: v.string(),
    kind: v.string(),
    notes: v.optional(v.string()),
    enabled: v.boolean(),
    lastRunAt: v.optional(v.number()),
    createdAt: v.number(),
  }).index("by_enabled", ["enabled"]),

  messagingSpaces: defineTable({
    spaceId: v.string(),
    activeRunId: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index("by_spaceId", ["spaceId"]),

  pilotPromiseFeedback: defineTable({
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
  }).index("by_createdAt", ["createdAt"]),
});
