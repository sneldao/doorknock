import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Replaces the old process-local TTL eviction in src/lib/runs.ts.
crons.interval("cleanup old briefs", { hours: 6 }, internal.runs.cleanupOldRuns, {});

export default crons;
