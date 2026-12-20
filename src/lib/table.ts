// The Other Side of the Table — pure operations: table state, the Lang
// composer for the table stage, feasibility math and commit helpers.
// No React, no network. Imports types from living-brief (one direction).

import {
  checkEvidence,
  pinQuestionToAgenda,
  safeUrlKey,
  type EvidenceRow,
  type LivingMeeting,
  type SeatId,
} from "./living-brief";
import { youtubeId } from "./public-sources";

// ── ephemeral table state ──────────────────────────────────────────────────

export type TableTool = "scope" | "budget" | "blocker";
export type ForkBranch = "interested" | "expensive" | "notready";
export type SeatSlot = SeatId | "ask";
export const SEAT_SLOTS: SeatSlot[] = ["statement", "experience", "technical", "ask"];

export interface PilotInput {
  teams: number;
  setup: number;   // one-off setup hours per team
  support: number; // weekly support hours per team
  capacity: number; // available hours across the window
}
export interface BudgetInput {
  rate: number;    // hourly rate
  ceiling: number; // spend ceiling
}

export interface TableState {
  /** evidence index assigned to each evidence seat (null = empty seat) */
  seats: Record<SeatId, number | null>;
  /** focused seat slot (0..3, index into SEAT_SLOTS) or -1 */
  sel: number;
  /** active comparison pair (distinct evidence indexes) or null */
  compare: [number, number] | null;
  /** editable meeting question derived from the pair */
  question: string;
  questionPinned: boolean;
  /** fork view */
  rehearsing: boolean;
  branch: ForkBranch | null;
  pilot: PilotInput;
  budget: BudgetInput;
  blocker: string; // dependency text for the not-ready branch
  owner: string;
  due: string;
  committed: boolean;
  /** validated advisory plan provenance, for the View OpenUI footer */
  planSource: "suggested" | "local" | "none";
}

export const PILOT = {
  weeks: 4,
  teams: [1, 8],
  setup: [1, 40],
  support: [0, 10],
  capacity: [20, 320],
} as const;
export const BUDGET = {
  rate: [10, 250],
  ceiling: [500, 50000],
} as const;

export const PILOT_DEFAULTS: PilotInput = { teams: 3, setup: 20, support: 5, capacity: 100 };
export const BUDGET_DEFAULTS: BudgetInput = { rate: 100, ceiling: 10000 };

const TOOLS: TableTool[] = ["scope", "budget", "blocker"];
const SEATS: SeatId[] = ["statement", "experience", "technical"];

const intIn = (v: unknown, [lo, hi]: readonly [number, number]) =>
  typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi;

/** Read the stored advisory plan defensively — bounds-checked, allowlisted.
 *  left/right are evidence indexes and can grow past 5 when a development
 *  cites several sources; only the question index stays within the schema's
 *  0..5 openQuestions window. */
export function validPlan(m: LivingMeeting): { left: number; right: number; question: number; tool: TableTool } | null {
  const p = m.tablePlan;
  if (!p || typeof p !== "object") return null;
  const last = m.evidence.length - 1;
  if (!intIn(p.left, [0, last]) || !intIn(p.right, [0, last]) || p.left === p.right) return null;
  if (!intIn(p.question, [0, 5]) || p.question >= m.questions.length) return null;
  if (!TOOLS.includes(p.tool)) return null;
  return { left: p.left, right: p.right, question: p.question, tool: p.tool };
}

/** Build the initial table state: explicit seat assignments win, then a
 *  validated research-suggested plan fills statement/experience, everything
 *  else stays an honestly empty seat. */
export function initialTable(m: LivingMeeting): TableState {
  const seats: Record<SeatId, number | null> = { statement: null, experience: null, technical: null };
  m.evidence.forEach((row, i) => {
    if (row.seat && SEATS.includes(row.seat) && seats[row.seat] === null) seats[row.seat] = i;
  });
  const plan = validPlan(m);
  if (plan) {
    if (seats.statement === null) seats.statement = plan.left;
    if (seats.experience === null) seats.experience = plan.right;
  }
  const sel = seats.statement !== null ? 0 : seats.experience !== null ? 1 : seats.technical !== null ? 2 : 0;
  return {
    seats,
    sel,
    compare: null,
    question: "",
    questionPinned: false,
    rehearsing: false,
    branch: plan?.tool === "blocker" ? "notready" : plan?.tool === "budget" ? "expensive" : null,
    pilot: { ...PILOT_DEFAULTS },
    budget: { ...BUDGET_DEFAULTS },
    blocker: "",
    owner: "",
    due: "",
    committed: false,
    planSource: plan ? "suggested" : "none",
  };
}

/** Assign an evidence row to a seat. Returns a NEW evidence array: exactly
 *  one row may hold a given seat tag (any prior holder is cleared), and the
 *  chosen row replaces whatever seat it previously held. `index: null`
 *  clears the seat. Does not mutate the input. */
export function assignSeat(
  m: Pick<LivingMeeting, "evidence">,
  seat: SeatId,
  index: number | null,
): EvidenceRow[] {
  return m.evidence.map((r, i) => {
    const row = { ...r };
    if (row.seat === seat && i !== index) delete row.seat;
    if (index !== null && i === index) row.seat = seat;
    return row;
  });
}

/** Per-kind seat labels — seats represent evidence angles, not people. */
export function seatLabels(kind: string): Record<SeatId, string> {
  switch (kind) {
    case "investor":
      return { statement: "Thesis", experience: "Portfolio", technical: "Diligence" };
    case "sales":
      return { statement: "Priorities", experience: "Buyer experience", technical: "Rollout" };
    default:
      return { statement: "Their words", experience: "Field notes", technical: "Delivery" };
  }
}

export function seatTag(row: EvidenceRow | undefined): string {
  if (!row) return "";
  if (row.origin === "sample") return "Fictional sample";
  if (row.origin === "caption") return "Public captions";
  if (row.origin === "post") return "Individual report";
  return "Provided excerpt";
}

export function captionStamp(row: EvidenceRow): string {
  if (typeof row.startMs !== "number" || !Number.isFinite(row.startMs)) return "";
  const s = Math.floor(row.startMs / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

// ── comparison ────────────────────────────────────────────────────────────

/** Canonical identity of a source for equality checks: a YouTube video id
 *  when the URL is one (different ?t= timestamps are the same source),
 *  otherwise the safe-URL key. */
const sourceKey = (u: string) => youtubeId(u) ?? safeUrlKey(u) ?? "";

/** Can these two rows be put side by side? Distinct rows, distinct safe
 *  sources, no unresolved flags. */
export function compareReady(
  m: Pick<LivingMeeting, "evidence">,
  a: number,
  b: number,
): { ok: true } | { ok: false; reason: string } {
  if (a === b) return { ok: false, reason: "Pick two different sources." };
  const rows = m.evidence;
  if (!Number.isInteger(a) || !Number.isInteger(b) || !rows[a] || !rows[b])
    return { ok: false, reason: "Source out of range." };
  if (!safeUrlKey(rows[a].url) || !safeUrlKey(rows[b].url))
    return { ok: false, reason: "Both sources need a safe https link." };
  if (sourceKey(rows[a].url) === sourceKey(rows[b].url))
    return { ok: false, reason: "These two point at the same source." };
  const checks = checkEvidence(rows);
  const issues = [...checks[a].issues, ...checks[b].issues];
  if (issues.length) return { ok: false, reason: `Needs review first: ${issues[0]}` };
  return { ok: true };
}

/** Editable meeting question for a pair — the fixed text only for the
 *  labelled fictional sample pair; otherwise a validated suggested question
 *  or a neutral question built from both claim texts. Never empty. */
export function compareQuestion(m: LivingMeeting, a: number, b: number, st: TableState): string {
  const ra = m.evidence[a];
  const rb = m.evidence[b];
  if (m.livingExample && ra?.origin === "sample" && rb?.origin === "sample")
    return "Does our pilot use the standard connector, or will we need custom approval?";
  const plan = validPlan(m);
  const samePair =
    plan && ((plan.left === a && plan.right === b) || (plan.left === b && plan.right === a));
  if (plan && samePair && st.planSource === "suggested") {
    const q = m.questions[plan.question]?.text.trim();
    if (q) return q;
  }
  const clip = (s: string) => {
    const t = (s || "").trim() || "this source";
    return t.length > 80 ? `${t.slice(0, 77)}…` : t;
  };
  return `How do “${clip(ra?.claim ?? "")}” and “${clip(rb?.claim ?? "")}” apply to our situation?`;
}

/** Pin the comparison question once — refuses unsafe pairs, adds the
 *  question (with source backlinks) if missing or merges validated
 *  sourceUrls onto an existing identical question, then pins it to the
 *  agenda. Returns the identical object when nothing would change. */
export function pinCompareQuestion(m: LivingMeeting, a: number, b: number, text: string): LivingMeeting {
  const q = text.trim();
  if (!q) return m;
  if (!compareReady(m, a, b).ok) return m;
  const urls = [...new Set(
    [m.evidence[a]?.url, m.evidence[b]?.url].filter(
      (u): u is string => !!u && !!safeUrlKey(u),
    ),
  )];
  const idx = m.questions.findIndex((x) => x.text.trim() === q);
  if (idx >= 0) {
    // merge validated sourceUrls onto the existing question — keep
    // attribution without losing whatever was already recorded
    const existing = m.questions[idx];
    const prior = Array.isArray(existing.sourceUrls) ? existing.sourceUrls : [];
    const merged = [...new Set([...prior.filter((u) => !!safeUrlKey(u)), ...urls])];
    const sameUrls = merged.length === prior.length && merged.every((u) => prior.includes(u));
    const alreadyPinned = m.agenda.some((x) => x.text === q);
    if (sameUrls && alreadyPinned) return m; // identical — preserve identity
    const questions = m.questions.map((x, i) =>
      i === idx ? { ...x, sourceUrls: merged } : x,
    );
    return pinQuestionToAgenda({ ...m, questions }, idx);
  }
  const next = { ...m, questions: [...m.questions, { text: q, done: false, sourceUrls: urls }] };
  return pinQuestionToAgenda(next, next.questions.length - 1);
}

// ── feasibility math — computed locally, assumptions visible ──────────────

export function validPilot(p: PilotInput): boolean {
  return (
    intIn(p.teams, PILOT.teams) &&
    intIn(p.setup, PILOT.setup) &&
    intIn(p.support, PILOT.support) &&
    intIn(p.capacity, PILOT.capacity)
  );
}

/** Hours required: teams × (setup + 4 working weeks × weekly support). */
export function pilotHours(p: PilotInput): number {
  return p.teams * (p.setup + PILOT.weeks * p.support);
}

export function validBudget(b: BudgetInput): boolean {
  return intIn(b.rate, BUDGET.rate) && intIn(b.ceiling, BUDGET.ceiling);
}

// ── commit — nothing becomes a decision until the user records it ──────────

export interface CommitCheck {
  ok: boolean;
  reason?: string;
  decision?: string;
  action?: { text: string; owner: string; due: string; done: boolean };
}

/** What would "Record agreement" / "Assign blocker" write? Validated here so
 *  the UI can disable honestly before the user clicks. */
export function commitCheck(st: TableState): CommitCheck {
  const owner = st.owner.trim();
  const due = /^\d{4}-\d{2}-\d{2}$/.test(st.due) ? st.due : "";
  if (!st.branch) return { ok: false, reason: "Choose a hypothetical response first." };
  if (st.committed) return { ok: false, reason: "Already recorded." };
  if (!owner) return { ok: false, reason: "An owner is required." };
  if (st.branch === "notready") {
    const blocker = st.blocker.trim();
    if (!blocker) return { ok: false, reason: "Name the dependency that blocks this." };
    return { ok: true, action: { text: blocker, owner, due, done: false } };
  }
  if (st.branch !== "interested" && st.branch !== "expensive")
    return { ok: false, reason: "Unrecognized branch." };
  if (!validPilot(st.pilot)) return { ok: false, reason: "Pilot numbers are outside their bounds." };
  const p = st.pilot;
  const required = pilotHours(p);
  if (required > p.capacity)
    return { ok: false, reason: `${required}h needed but only ${p.capacity}h is available — reduce scope or raise capacity.` };
  const scope = `${p.teams} team${p.teams === 1 ? "" : "s"}, ${p.setup}h setup each, ${p.support}h weekly support — ${required}h over ${PILOT.weeks} working weeks (capacity ${p.capacity}h)`;
  if (st.branch === "interested") {
    return {
      ok: true,
      decision: `Agreed pilot scope — ${scope}.`,
      action: { text: `Confirm pilot plan — ${p.teams} team${p.teams === 1 ? "" : "s"} · ${required}h`, owner, due, done: false },
    };
  }
  // expensive → budget
  if (!validBudget(st.budget)) return { ok: false, reason: "Budget numbers are outside their bounds." };
  const cost = required * st.budget.rate;
  if (cost > st.budget.ceiling)
    return { ok: false, reason: `Cost $${cost.toLocaleString()} exceeds the $${st.budget.ceiling.toLocaleString()} ceiling — reduce scope or raise the cap.` };
  return {
    ok: true,
    decision: `Agreed pilot scope — ${scope}; about $${cost.toLocaleString()} at $${st.budget.rate}/h (ceiling $${st.budget.ceiling.toLocaleString()}).`,
    action: { text: `Confirm pilot plan — ${p.teams} team${p.teams === 1 ? "" : "s"} · ${required}h · $${cost.toLocaleString()}`, owner, due, done: false },
  };
}

/** Apply a validated commit to the record — appends one decision line and
 *  one owned action, idempotent by exact text. Never mutates the input. */
export function commitOutcome(m: LivingMeeting, st: TableState): LivingMeeting | null {
  const c = commitCheck(st);
  if (!c.ok) return null;
  const next = { ...m };
  if (c.decision) {
    const lines = next.decisions.split("\n").map((l) => l.trim());
    if (!lines.includes(c.decision))
      next.decisions = next.decisions.trim() ? `${next.decisions.trim()}\n${c.decision}` : c.decision;
  }
  if (c.action) {
    // field-wise identity — no string concatenation collisions, and an
    // already-closed twin still counts as the same record
    const exists = next.actions.some(
      (a) => a.text === c.action!.text && a.owner === c.action!.owner && a.due === c.action!.due,
    );
    if (!exists) next.actions = [...next.actions, { ...c.action }];
  }
  return next;
}

// ── Lang composition — allowlisted names + in-range integers only ──────────

export const TABLE_COMPONENTS = [
  "PerspectiveTable",
  "SourceMoment",
  "CompareSources",
  "ConversationFork",
  "PilotLab",
  "BudgetLab",
  "BlockerPlan",
  "EmptySeat",
] as const;
export type TableComponentName = (typeof TABLE_COMPONENTS)[number];

const inRange = (i: unknown, n: number) => Number.isInteger(i) && (i as number) >= 0 && (i as number) < n;

/** Compose the table-stage program. `sel` is a seat slot index (0..3, -1 for
 *  none); evidence indexes are validated against the record. Numbers only —
 *  no prose, claims or URLs ever reach the program text. */
export function composeTable(
  m: Pick<LivingMeeting, "evidence">,
  st: Pick<TableState, "sel" | "seats" | "compare" | "rehearsing" | "branch" | "pilot" | "budget">,
): string {
  const panels: string[] = [];
  let n = 0;
  const add = (name: TableComponentName, arg = "") => {
    const ref = `t${n++}`;
    panels.push(`${ref} = ${name}(${arg})`);
    return ref;
  };
  const ev = m.evidence.length;
  const sel = Number.isInteger(st.sel) && (st.sel as number) >= 0 && (st.sel as number) < SEAT_SLOTS.length ? st.sel : -1;
  const seatRow = sel >= 0 && sel < 3 ? st.seats[SEATS[sel]] : null;
  const seatIdx = inRange(seatRow, ev) ? (seatRow as number) : -1;
  const p = st.pilot;
  const b = st.budget;
  const vars = [
    `$teams = ${intIn(p.teams, PILOT.teams) ? p.teams : PILOT_DEFAULTS.teams}`,
    `$setup = ${intIn(p.setup, PILOT.setup) ? p.setup : PILOT_DEFAULTS.setup}`,
    `$support = ${intIn(p.support, PILOT.support) ? p.support : PILOT_DEFAULTS.support}`,
    `$capacity = ${intIn(p.capacity, PILOT.capacity) ? p.capacity : PILOT_DEFAULTS.capacity}`,
    `$rate = ${intIn(b.rate, BUDGET.rate) ? b.rate : BUDGET_DEFAULTS.rate}`,
    `$budget = ${intIn(b.ceiling, BUDGET.ceiling) ? b.ceiling : BUDGET_DEFAULTS.ceiling}`,
  ];

  const refs: string[] = [];
  if (st.rehearsing) {
    refs.push(add("ConversationFork"));
    if (st.branch === "interested")
      refs.push(add("PilotLab", "$teams, $setup, $support, $capacity"));
    else if (st.branch === "expensive")
      refs.push(add("BudgetLab", "$teams, $setup, $support, $capacity, $rate, $budget"));
    else if (st.branch === "notready") refs.push(add("BlockerPlan"));
    return [`root = Canvas([${refs.join(", ")}])`, ...panels, ...vars].join("\n");
  }
  refs.push(add("PerspectiveTable", String(sel)));
  const cmp = st.compare;
  if (cmp && inRange(cmp[0], ev) && inRange(cmp[1], ev) && cmp[0] !== cmp[1]) {
    refs.push(add("CompareSources", `${cmp[0]}, ${cmp[1]}`));
  } else if (seatIdx >= 0) {
    refs.push(add("SourceMoment", String(seatIdx)));
  } else if (sel >= 0) {
    refs.push(add("EmptySeat", String(sel)));
  }
  return [`root = Canvas([${refs.join(", ")}])`, ...panels].join("\n");
}
