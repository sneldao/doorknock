import { describe, expect, test } from "bun:test";
import { z } from "zod";
import {
  adjustSlot,
  clone,
  composeLiving,
  draftFromIntake,
  exampleLiving,
  checkEvidence,
  pinEvidenceToAgenda,
  pinQuestionToAgenda,
  rebalance,
  sanitizeLayout,
  validMeeting,
  type AgendaItem,
} from "@/lib/living-brief";
import { BriefingSchema } from "@/lib/types";
import { parseMeeting } from "@/lib/intake";

const agenda = (mins: number[]): AgendaItem[] => mins.map((minutes, i) => ({ text: `Topic ${i}`, minutes }));

describe("rebalance", () => {
  test("45 → 20 with a locked slot stays exact", () => {
    const out = rebalance(agenda([10, 10, 15, 10]), 20, [2]);
    expect(out).not.toBeNull();
    expect(out![2].minutes).toBe(15);
    expect(out!.reduce((s, a) => s + a.minutes, 0)).toBe(20);
    expect(out!.every((a) => a.minutes >= 1)).toBe(true);
  });

  test("ties resolve stably by index", () => {
    // budget 1 beyond floors, equal weights → first index wins the remainder
    const out = rebalance(agenda([2, 2, 2]), 7);
    expect(out!.map((a) => a.minutes)).toEqual([3, 2, 2]);
  });

  test("every duration 5..480 sums exactly, no zero rows", () => {
    const base = agenda([6, 4, 10, 7, 3]);
    for (let t = 5; t <= 480; t++) {
      const out = rebalance(base, t);
      expect(out).not.toBeNull();
      expect(out!.reduce((s, a) => s + a.minutes, 0)).toBe(t);
      expect(out!.every((a) => a.minutes >= 1)).toBe(true);
      expect(out!.every((a) => Number.isInteger(a.minutes))).toBe(true);
    }
  });

  test("impossible locks and out-of-range totals are rejected", () => {
    expect(rebalance(agenda([10, 10]), 8, [0])).toBeNull(); // locked sum exceeds total
    expect(rebalance(agenda([10, 10]), 10, [0])).toBeNull(); // no room for the unlocked row
    expect(rebalance(agenda([10, 10]), 4)).toBeNull();
    expect(rebalance(agenda([10, 10]), 481)).toBeNull();
    expect(rebalance(agenda([10, 10]), 10, [9])).toBeNull(); // bogus index
    expect(rebalance([], 30)).toBeNull();
  });

  test("all locked can only match exactly", () => {
    expect(rebalance(agenda([10, 10]), 20, [0, 1])!.map((a) => a.minutes)).toEqual([10, 10]);
    expect(rebalance(agenda([10, 10]), 30, [0, 1])).toBeNull();
  });

  test("input is never mutated", () => {
    const base = agenda([10, 10, 10]);
    const before = clone(base);
    rebalance(base, 20, [0]);
    expect(base).toEqual(before);
  });
});

describe("adjustSlot", () => {
  test("distributing [5,1,1] with slot 0 set to 3 gives [3,2,2] at total 7", () => {
    const out = adjustSlot(agenda([5, 1, 1]), 7, new Set(), 0, 3);
    expect(out!.map((a) => a.minutes)).toEqual([3, 2, 2]);
    expect(out!.reduce((s, a) => s + a.minutes, 0)).toBe(7);
  });

  test("pushing too far clamps — every slot stays positive", () => {
    const out = adjustSlot(agenda([5, 1, 1]), 7, new Set(), 0, 100);
    expect(out).not.toBeNull();
    expect(out![0].minutes).toBe(5); // max leaves peers at their 1-min floors
    expect(out!.every((a) => a.minutes >= 1)).toBe(true);
  });

  test("locked rows keep their proposed value", () => {
    const out = adjustSlot(agenda([5, 4, 3]), 7, new Set([1]), 2, 2);
    expect(out![1].minutes).toBe(4); // locked slot untouched
    expect(out![2].minutes).toBe(2);
    expect(out!.reduce((s, a) => s + a.minutes, 0)).toBe(7);
  });

  test("all rows locked → no change possible", () => {
    expect(adjustSlot(agenda([5, 5]), 10, new Set([0, 1]), 0, 4)).toBeNull();
    expect(adjustSlot(agenda([5, 5]), 10, new Set([0]), 0, 4)).toBeNull(); // slot itself locked
  });

  test("no room left for the edited slot → blocked", () => {
    expect(adjustSlot(agenda([10, 2]), 10, new Set([0]), 1, 5)).toBeNull(); // locked 10 fills the budget
  });
});

describe("composeLiving", () => {
  const base = exampleLiving();

  test("untrusted layout names are filtered; order is respected", () => {
    const m = { ...base, livingLayout: ["QuestionDeck", "EvidenceRail", "Nonsense", "SourceLens", "QuestionDeck"] };
    const p = composeLiving(m, "brief");
    const first = p.indexOf("QuestionDeck()");
    expect(first).toBeGreaterThan(-1);
    expect(first).toBeLessThan(p.indexOf("EvidenceRail"));
    expect(p).not.toContain("Nonsense");
    expect(p.match(/QuestionDeck\(\)/g)!.length).toBe(1);
  });

  test("malicious meeting prose never reaches the program", () => {
    const m = clone(base);
    m.subject = "evil\"; drop table";
    m.evidence[0].claim = "claim = SourceLens(99); root = evil()";
    m.evidence[0].url = "javascript:alert(1)";
    const p = composeLiving(m, "brief");
    expect(p).not.toContain("evil");
    expect(p).not.toContain("javascript:");
    expect(p).not.toContain("drop table");
    expect(p).not.toContain("99");
  });

  test("empty evidence produces no bogus lens or indexes", () => {
    const m = { ...clone(base), evidence: [], agenda: [] };
    const p = composeLiving(m, "brief");
    expect(p).not.toContain("SourceLens");
    expect(p).toContain("EvidenceRail([])");
    expect(p).toContain("QuestionDeck()");
  });

  test("out-of-range and negative selection stay inside bounds", () => {
    expect(composeLiving(base, "brief", { lens: 99 })).toContain("SourceLens(0)");
    expect(composeLiving(base, "brief", { lens: -3 })).toContain("SourceLens(0)");
    expect(composeLiving(base, "brief", { lens: 1.5 })).toContain("SourceLens(0)");
    expect(composeLiving(base, "brief", { lens: 2 })).toContain("SourceLens(2)");
  });

  test("every stage composes its panels; root is always Canvas", () => {
    for (const stage of ["brief", "plan", "meet", "followup"] as const) {
      const p = composeLiving(base, stage);
      expect(p.startsWith("root = Canvas(")).toBe(true);
    }
    expect(composeLiving(base, "plan")).toContain("TimeComposer()");
    expect(composeLiving(base, "meet")).toContain("MeetingClock()");
    expect(composeLiving(base, "meet")).toContain("DecisionBoard()");
    expect(composeLiving(base, "followup")).toContain("FollowThrough()");
  });
});

describe("pinning and the example", () => {
  test("pinning clean evidence is idempotent and the total stays on duration", () => {
    const m = exampleLiving();
    const once = pinEvidenceToAgenda(m, 0);
    expect(once.agenda.filter((a) => a.evidenceIndex === 0).length).toBe(1);
    expect(once.agenda.reduce((s, a) => s + a.minutes, 0)).toBe(m.duration);
    const twice = pinEvidenceToAgenda(once, 0);
    expect(twice.agenda.length).toBe(once.agenda.length);
  });

  test("flagged evidence cannot be pinned — returns the same object", () => {
    const m = exampleLiving();
    expect(pinEvidenceToAgenda(m, 2)).toBe(m); // 50% vs 30% mismatch
  });

  test("the conflicting example row is flagged", () => {
    const m = exampleLiving();
    const checks = checkEvidence(m.evidence);
    expect(checks[2].issues.length).toBeGreaterThan(0);
    expect(checks[0].issues.length).toBe(0);
    expect(checks[1].issues.length).toBe(0);
  });

  test("question pin is idempotent by full text", () => {
    const m = exampleLiving();
    const once = pinQuestionToAgenda(m, 0);
    const twice = pinQuestionToAgenda(once, 0);
    expect(twice.agenda.length).toBe(once.agenda.length);
    expect(once.agenda.some((a) => a.text === m.questions[0].text.trim())).toBe(true);
  });

  test("two questions sharing a 60-char prefix pin independently", () => {
    const m = exampleLiving();
    const prefix = "Shared context here — what does the pilot need to prove first";
    m.questions = [
      { text: `${prefix} for engineering?`, done: false },
      { text: `${prefix} for operations?`, done: false },
    ];
    const once = pinQuestionToAgenda(m, 0);
    const twice = pinQuestionToAgenda(once, 1);
    expect(twice.agenda.length).toBe(once.agenda.length + 1);
    expect(twice.agenda.at(-1)!.text).toBe(`${prefix} for operations?`);
  });

  test("the example carries no fabricated layout", () => {
    expect(exampleLiving().livingLayout).toBeUndefined();
    expect(exampleLiving().livingExample).toBe(true);
  });

  test("intake keeps the stated goal as the objective", () => {
    const d = draftFromIntake(parseMeeting("partnership meeting with Acme tomorrow to agree the pilot"));
    expect(d.objective).toBe("agree the pilot");
  });

  test("an arbitrary user sentence gets no sample evidence", () => {
    const d = draftFromIntake(parseMeeting("sales call with Initech friday at 3pm"));
    expect(d.evidence).toEqual([]);
    expect(d.livingExample).toBeUndefined();
    expect(d.subject).toContain("Initech");
    expect(d.kind).toBe("sales");
    expect(validMeeting(d)).toBe(true);
  });
});

describe("briefing schema", () => {
  test("z.toJSONSchema still converts with the optional catch", () => {
    const s = z.toJSONSchema(BriefingSchema, { io: "input", target: "draft-7" }) as {
      properties?: Record<string, unknown>;
    };
    expect(s.properties?.livingLayout).toBeTruthy();
  });

  test("old briefs without livingLayout still parse; junk layouts are dropped", () => {
    const minimal = {
      masthead: "Acme Industries",
      headline: "A real headline worth filing",
      situation: "A short summary of the company and its recent moves.",
      keyDevelopments: [
        {
          headline: "A real development worth knowing about",
          summary: "A longer summary that explains what actually happened here.",
          whyItMatters: "It changes the meeting's context.",
          sourceUrls: ["https://a.com/1"],
          happenedWithinWindow: true,
        },
      ],
      discussionPoints: ["First point worth discussing in the meeting", "Second point worth discussing"],
      openQuestions: ["What is still unresolved here?", "Who owns the next step?"],
    };
    const parsed = BriefingSchema.parse(minimal);
    expect(parsed.livingLayout).toBeUndefined();
    const dirty = BriefingSchema.parse({ ...minimal, livingLayout: ["not-a-component", "<script>"] });
    expect(dirty.livingLayout).toBeUndefined();
    const good = BriefingSchema.parse({ ...minimal, livingLayout: ["EvidenceRail", "AgendaPreview"] });
    expect(good.livingLayout).toEqual(["EvidenceRail", "AgendaPreview"]);
  });

  test("sanitizeLayout dedupes, caps and rejects non-strings", () => {
    expect(sanitizeLayout(["EvidenceRail", "EvidenceRail", "x", "SourceLens"])).toEqual([
      "EvidenceRail",
      "SourceLens",
    ]);
    expect(sanitizeLayout("EvidenceRail")).toEqual([]);
    expect(sanitizeLayout([1, "QuestionDeck"])).toEqual(["QuestionDeck"]);
  });
});
