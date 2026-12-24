import { describe, expect, test } from "bun:test";
import {
  approvalResolution,
  buildReceipt,
  capacityLine,
  capacityStatus,
  cleanTeamIds,
  outcomeTitle,
} from "@/lib/pilot-promise";

describe("pilot promise capacity", () => {
  test("deduplicates and ignores unknown teams", () => {
    expect(cleanTeamIds(["alpha", "beacon", "alpha", "bogus"])).toEqual(["alpha", "beacon"]);
  });

  test("all three fictional teams total 96 hours", () => {
    const capacity = capacityStatus(100, ["alpha", "beacon", "compass"]);
    expect(capacity.planned).toBe(96);
    expect(capacity.remaining).toBe(4);
    expect(capacity.fits).toBe(true);
  });

  test("over-capacity is explicit rather than smoothed over", () => {
    const capacity = capacityStatus(90, ["alpha", "beacon", "compass"]);
    expect(capacity.fits).toBe(false);
    expect(capacityLine(capacity)).toContain("over by 6h");
  });
});

describe("pilot promise receipt", () => {
  const base = {
    firstChoice: "all" as const,
    finalChoice: "conditional" as const,
    selectedTeams: ["alpha", "beacon", "compass"],
    availableHours: 100,
    questions: ["approvalOwner" as const],
  };

  test("uses the honesty wording for capacity", () => {
    const receipt = buildReceipt(base);
    expect(receipt).toContain("fits the hours entered");
    expect(receipt).not.toContain("guaranteed delivery");
  });

  test("conditional promises describe approval as part of the promise", () => {
    expect(approvalResolution(base)).toContain("Conditionally resolved");
  });

  test("an unasked approval owner remains unresolved", () => {
    expect(approvalResolution({ finalChoice: "all", questions: [] })).toContain("Unresolved");
  });

  test("the receipt carries the decision trail and optional feedback", () => {
    const receipt = buildReceipt({
      ...base,
      role: "Implementation / delivery",
      frequency: "2–4 per month",
      reflection: "The approval dependency felt real.",
    });
    expect(receipt).toContain("First instinct: Promise all three teams as asked");
    expect(receipt).toContain("After the evidence: Promise all three only with approval confirmation");
    expect(receipt).toContain("Who owns the approval Beacon waited on?");
    expect(receipt).toContain("The approval dependency felt real.");
  });

  test("over-capacity outcomes take precedence", () => {
    expect(outcomeTitle({ ...base, availableHours: 80 })).toBe("Over capacity");
  });
});

describe("pilot promise feedback normalization", () => {
  test("accepts bounded anonymous feedback and derives capacity server-side", async () => {
    const { normalizePilotFeedback } = await import("@/lib/pilot-promise-feedback");
    const out = normalizePilotFeedback({
      firstChoice: "all",
      finalChoice: "conditional",
      selectedTeams: ["alpha", "beacon", "compass"],
      availableHours: 100,
      questions: ["approvalOwner", "approvalOwner"],
      reflection: "Useful",
      channel: "linkedin",
    });
    expect(out).not.toBeNull();
    expect(out!.selectedTeams).toEqual(["alpha", "beacon", "compass"]);
    expect(out!.plannedHours).toBe(96);
    expect(out!.fits).toBe(true);
    expect(out!.questions).toEqual(["approvalOwner"]);
  });

  test("rejects long reflections, unknown fields and malformed channels", async () => {
    const { normalizePilotFeedback } = await import("@/lib/pilot-promise-feedback");
    const base = {
      firstChoice: "all",
      finalChoice: "conditional",
      selectedTeams: ["alpha"],
      availableHours: 100,
      questions: [],
    };
    expect(normalizePilotFeedback({ ...base, reflection: "x".repeat(501) })).toBeNull();
    expect(normalizePilotFeedback({ ...base, unexpected: true })).toBeNull();
    expect(normalizePilotFeedback({ ...base, channel: "LiNkEdIn" })).toBeNull();
  });
});
