import { describe, expect, test } from "bun:test";
import {
  createMeeting,
  exampleLiving,
  pinEvidenceToAgenda,
  type LivingMeeting,
} from "@/lib/living-brief";
import {
  BUDGET_DEFAULTS,
  PILOT_DEFAULTS,
  assignSeat,
  commitCheck,
  commitOutcome,
  compareQuestion,
  compareReady,
  composeTable,
  initialTable,
  pilotHours,
  pinCompareQuestion,
  seatLabels,
  validPlan,
  type TableState,
} from "@/lib/table";

const st = (over: Partial<TableState> = {}, m?: LivingMeeting): TableState => ({
  ...(m ? initialTable(m) : ({} as TableState)),
  seats: { statement: null, experience: null, technical: null },
  sel: 0,
  compare: null,
  question: "",
  questionPinned: false,
  rehearsing: false,
  branch: null,
  pilot: { ...PILOT_DEFAULTS },
  budget: { ...BUDGET_DEFAULTS },
  blocker: "",
  owner: "",
  due: "",
  committed: false,
  planSource: "none",
  ...over,
});

const base = (): LivingMeeting =>
  createMeeting({ subject: "Acme", kind: "partnership", duration: 45 });

describe("initialTable", () => {
  test("example seats: statement/experience/technical assigned, ask rehearses", () => {
    const m = exampleLiving();
    const t = initialTable(m);
    expect(t.seats.statement).toBe(3);
    expect(t.seats.experience).toBe(4);
    expect(t.seats.technical).toBe(0);
    expect(t.sel).toBe(0);
  });
  test("empty meeting: all seats empty, still usable", () => {
    const t = initialTable(base());
    expect(t.seats.statement).toBeNull();
    expect(t.sel).toBe(0);
    expect(composeTable(base(), t)).toContain("PerspectiveTable");
    expect(composeTable(base(), t)).toContain("EmptySeat");
  });
  test("untrusted tablePlan: out-of-range refs rejected, same index rejected", () => {
    const m = base();
    m.tablePlan = { left: 0, right: 9, question: 0, tool: "scope" };
    expect(validPlan(m)).toBeNull();
    m.tablePlan = { left: 1, right: 1, question: 0, tool: "scope" };
    expect(validPlan(m)).toBeNull();
    m.tablePlan = { left: 0, right: 1, question: 0, tool: "hack" as never };
    expect(validPlan(m)).toBeNull();
  });
});

describe("composeTable — Lang safety", () => {
  test("hostile subject/claims/indexes never enter the program", () => {
    const m = base();
    m.subject = "Northwind'); root = Evil(";
    m.evidence.push({
      claim: 'x = Hack([root]); $("inject")',
      url: "https://example.com/a",
      excerpt: "e",
      quote: "q",
      published: "2026-12-01",
    });
    const p = composeTable(m, st({ sel: 0, seats: { statement: 0, experience: null, technical: null } }));
    expect(p).not.toContain("Evil");
    expect(p).not.toContain("Hack");
    expect(p).not.toContain(m.subject);
    expect(p).not.toContain(m.evidence[0].claim);
    // out-of-range compare index dropped silently, falls back to seat clip
    const p2 = composeTable(m, st({ compare: [0, 77] }));
    expect(p2).not.toContain("CompareSources");
  });
  test("self-comparison and out-of-range seats are refused", () => {
    const m = exampleLiving();
    expect(compareReady(m, 3, 3).ok).toBe(false);
    expect(compareReady(m, 0, 99).ok).toBe(false);
    expect(composeTable(m, st({ sel: 9 }))).toContain("PerspectiveTable(-1)");
  });
  test("fictional pair compares clean; flagged mismatch excluded", () => {
    const m = exampleLiving();
    // rows 3 (statement) + 4 (experience): distinct sources, clean
    expect(compareReady(m, 3, 4).ok).toBe(true);
    // row 2 is the deliberate 50%-vs-30% mismatch
    expect(compareReady(m, 3, 2).ok).toBe(false);
    // same normalized URL blocked
    m.evidence[4].url = m.evidence[3].url;
    expect(compareReady(m, 3, 4).ok).toBe(false);
  });
  test("rehearsing emits fork + branch tool with $variables, no prose", () => {
    const m = exampleLiving();
    const t = st({ rehearsing: true, branch: "interested", pilot: { teams: 2, setup: 20, support: 5, capacity: 100 } });
    const p = composeTable(m, t);
    expect(p).toContain("ConversationFork()");
    expect(p).toContain("PilotLab($teams, $setup, $support, $capacity)");
    expect(p).toContain("$teams = 2");
    const b = composeTable(m, st({ rehearsing: true, branch: "expensive" }));
    expect(b).toContain("BudgetLab($teams, $setup, $support, $capacity, $rate, $budget)");
    const n = composeTable(m, st({ rehearsing: true, branch: "notready" }));
    expect(n).toContain("BlockerPlan()");
    expect(n).not.toContain("PilotLab");
  });
  test("compare program uses selected pair ids", () => {
    const m = exampleLiving();
    const p = composeTable(m, st({ compare: [3, 4] }));
    expect(p).toContain("CompareSources(3, 4)");
  });
});

describe("compareQuestion + pinCompareQuestion", () => {
  test("fictional sample pair gets the fixed question", () => {
    const m = exampleLiving();
    const q = compareQuestion(m, 3, 4, initialTable(m));
    expect(q).toBe("Does our pilot use the standard connector, or will we need custom approval?");
  });
  test("non-sample pair derives a neutral question from both claims", () => {
    const m = exampleLiving();
    m.livingExample = false;
    const q = compareQuestion(m, 3, 4, st());
    expect(q).toContain("Standard setup takes an afternoon");
    expect(q).toContain("One team needed two weeks");
    expect(q.startsWith("How do")).toBe(true);
  });
  test("pin once, carries source backlinks, adds agenda topic", () => {
    const m = exampleLiving();
    const q = "Does our pilot use the standard connector, or will we need custom approval?";
    const n1 = pinCompareQuestion(m, 3, 4, q);
    const n2 = pinCompareQuestion(n1, 3, 4, q);
    expect(n2.questions.filter((x) => x.text === q)).toHaveLength(1);
    const item = n1.questions.find((x) => x.text === q)!;
    expect(item.sourceUrls).toEqual([
      "https://example.com/northwind-interview?t=767",
      "https://example.com/northwind-field-note",
    ]);
    expect(n2.agenda.filter((a) => a.text === q)).toHaveLength(1);
  });
});

describe("pilot math + commit", () => {
  test("defaults 120h vs 100 capacity", () => {
    expect(pilotHours(PILOT_DEFAULTS)).toBe(120);
  });
  test("two teams at 20h setup + 5h support = 80h, $8,000 @100/h", () => {
    const p = { teams: 2, setup: 20, support: 5, capacity: 320 };
    expect(pilotHours(p)).toBe(80);
    expect(pilotHours(p) * 100).toBe(8000);
  });
  test("capacity and ceiling both enforced; owner required; bad numbers rejected", () => {
    const s = st({ branch: "interested", owner: "Sam" });
    // 120 > 100 default capacity
    expect(commitCheck(s).ok).toBe(false);
    s.pilot = { teams: 2, setup: 20, support: 5, capacity: 100 };
    expect(commitCheck(s).ok).toBe(true); // 80 <= 100
    s.owner = "  ";
    expect(commitCheck(s).ok).toBe(false);
    s.owner = "Sam";
    s.pilot = { teams: 0, setup: 20, support: 5, capacity: 100 };
    expect(commitCheck(s).ok).toBe(false);
    // budget ceiling
    const b = st({ branch: "expensive", owner: "Sam", pilot: { teams: 2, setup: 20, support: 5, capacity: 320 }, budget: { rate: 100, ceiling: 500 } });
    expect(commitCheck(b).ok).toBe(false); // 8000 > 500
    b.budget = { rate: 100, ceiling: 10000 };
    expect(commitCheck(b).ok).toBe(true);
    b.budget = { rate: 0, ceiling: 10000 };
    expect(commitCheck(b).ok).toBe(false);
  });
  test("commit writes one decision + one owned action, idempotent, input untouched", () => {
    const m = base();
    m.decisions = "Earlier decision stays.";
    const s = st({ branch: "interested", owner: "Sam", due: "2026-12-31", pilot: { teams: 2, setup: 20, support: 5, capacity: 100 } });
    const n1 = commitOutcome(m, s)!;
    expect(n1).not.toBeNull();
    expect(m.decisions).toBe("Earlier decision stays."); // no mutation
    expect(n1.decisions).toContain("Earlier decision stays.");
    expect(n1.decisions).toContain("80h over 4 working weeks");
    expect(n1.actions).toHaveLength(1);
    expect(n1.actions[0].owner).toBe("Sam");
    expect(n1.actions[0].due).toBe("2026-12-31");
    const n2 = commitOutcome(n1, s)!;
    expect(n2.actions).toHaveLength(1); // retry idempotent
    expect(n2.decisions.split("\n")).toHaveLength(2);
    // blocker branch writes only an action
    const b = commitOutcome(m, st({ branch: "notready", owner: "Jo", blocker: "Legal approval pending" }))!;
    expect(b.decisions).toBe("Earlier decision stays.");
    expect(b.actions[0].text).toBe("Legal approval pending");
  });
  test("seatLabels vary by kind", () => {
    expect(seatLabels("investor").statement).toBe("Thesis");
    expect(seatLabels("sales").technical).toBe("Rollout");
    expect(seatLabels("partnership").statement).toBe("Their words");
  });
});

describe("assignSeat — persisted seating", () => {
  test("one row per seat; moving a row clears its old seat; null clears", () => {
    const m = exampleLiving(); // statement=3, experience=4, technical=0
    // move row 4 onto the statement seat — row 3 loses it
    const ev = assignSeat(m, "statement", 4);
    expect(ev.filter((r) => r.seat === "statement")).toHaveLength(1);
    expect(ev[4].seat).toBe("statement");
    expect(ev[3].seat).toBeUndefined();
    // and its old experience seat is gone too
    expect(ev.filter((r) => r.seat === "experience")).toHaveLength(0);
    // clearing a seat
    const cleared = assignSeat({ ...m, evidence: ev }, "statement", null);
    expect(cleared.every((r) => r.seat !== "statement")).toBe(true);
    // input untouched
    expect(m.evidence[3].seat).toBe("statement");
    expect(m.evidence[4].seat).toBe("experience");
  });
});

describe("changed pairs and backlinks", () => {
  test("two timestamps of one video count as the same source", () => {
    const m = base();
    m.evidence.push(
      { claim: "a", url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10", excerpt: "it took us a week", quote: "a week", published: "2026-12-01" },
      { claim: "b", url: "https://youtu.be/dQw4w9WgXcQ?t=99", excerpt: "it took us a week", quote: "a week", published: "2026-12-01" },
      { claim: "c", url: "https://youtu.be/dQw4w9WgXcR", excerpt: "it took us a week", quote: "a week", published: "2026-12-01" },
    );
    expect(compareReady(m, 0, 1).ok).toBe(false); // same video, different t
    expect(compareReady(m, 0, 2).ok).toBe(true); // different video
  });
  test("pin refuses an unready pair even when the UI is bypassed", () => {
    const m = exampleLiving();
    const before = m.questions.length;
    const n = pinCompareQuestion(m, 3, 3, "Self comparison?");
    expect(n.questions).toHaveLength(before);
    const flagged = pinCompareQuestion(m, 3, 2, "Flagged pair?");
    expect(flagged.questions.some((q) => q.text === "Flagged pair?")).toBe(false);
  });
  test("existing question gains merged sourceUrls and one agenda pin", () => {
    const m = exampleLiving();
    const q = "Does our pilot use the standard connector, or will we need custom approval?";
    m.questions.push({ text: q, done: false, sourceUrls: ["https://example.com/other-note"] });
    const n = pinCompareQuestion(m, 3, 4, q);
    const item = n.questions.find((x) => x.text === q)!;
    expect(item.sourceUrls).toEqual([
      "https://example.com/other-note",
      "https://example.com/northwind-interview?t=767",
      "https://example.com/northwind-field-note",
    ]);
    // identical repeat returns the same object — nothing re-pinned
    expect(pinCompareQuestion(n, 3, 4, q)).toBe(n);
    expect(n.agenda.filter((a) => a.text === q)).toHaveLength(1);
  });
  test("unrecognized branch is refused; plan indexes beyond 5 stay valid", () => {
    expect(commitCheck(st({ branch: "sideways" as never, owner: "Sam" })).ok).toBe(false);
    expect(commitOutcome(base(), st({ branch: "sideways" as never, owner: "Sam" }))).toBeNull();
    // evidence rows can exceed 5 — a remapped suggestion past index 5 is valid
    const m = exampleLiving();
    for (let i = 0; i < 4; i++)
      m.evidence.push({ claim: `extra ${i}`, url: `https://example.com/e${i}`, excerpt: "e", quote: "q", published: "2026-12-01" });
    m.questions.push({ text: "q?", done: false });
    m.tablePlan = { left: 6, right: 7, question: 0, tool: "budget" };
    expect(validPlan(m)).toMatchObject({ left: 6, right: 7, tool: "budget" });
    m.tablePlan = { left: 6, right: 40, question: 0, tool: "budget" };
    expect(validPlan(m)).toBeNull();
  });
});

describe("existing behaviour intact", () => {
  test("flagged example row still cannot pin", () => {
    const m = exampleLiving();
    expect(pinEvidenceToAgenda(m, 2)).toBe(m);
    expect(pinEvidenceToAgenda(m, 0)).not.toBe(m);
  });
});
