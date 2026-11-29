import { describe, expect, test } from "bun:test";
import { listRuns, saveRun, type StoredRun } from "../src/lib/runs";
import type { Briefing } from "../src/lib/types";

function stored(id: string, subject: string, meetingAt: string): StoredRun {
  const briefing = {
    masthead: `General briefing — ${subject}`,
    headline: `${subject} is moving`,
    situation: `${subject} has changed materially in the last month.`,
    keyDevelopments: [],
    discussionPoints: ["Ask about the raise.", "Ask about hiring."],
    openQuestions: ["What is next?", "Who decides?"],
  } as unknown as Briefing;
  return {
    id,
    request: { subject, meetingAt, kind: "general", notes: "" },
    briefing,
    uncertain: [],
    gate: { pass: true, score: 1, findings: [], verdictLine: "PASS" },
    sources: [],
    sourceMeta: [],
    rounds: [],
    context: subject,
    today: "2026-11-29",
    createdAt: Date.now(),
  };
}

describe("listRuns", () => {
  test("sorts upcoming meetings first", () => {
    saveRun(stored(`later-${Date.now()}-a`, "Later Co", "2026-12-20T10:00"));
    saveRun(stored(`sooner-${Date.now()}-b`, "Sooner Co", "2026-12-01T10:00"));
    const subjects = listRuns().map((r) => r.subject);
    expect(subjects.indexOf("Sooner Co")).toBeLessThan(subjects.indexOf("Later Co"));
  });
});
