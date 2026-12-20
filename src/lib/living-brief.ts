// The Living Brief — pure operations. No React, no network, no host calls:
// meeting-model typing, agenda rebalancing, the OpenUI Lang composer and the
// fictional intake example. Consumed by src/app/living-brief.tsx and tests.

import * as Bundle from "../../anna/bundle/meeting.js";
import { parseMeeting } from "./intake";

// ── meeting v1 model (mirrors anna/bundle/meeting.js createMeeting) ────────

export interface AgendaItem {
  text: string;
  minutes: number;
  /** optional link back to evidence[index] when a row was pinned */
  evidenceIndex?: number;
}
export interface QuestionItem {
  text: string;
  done: boolean;
  /** provenance links for questions raised from a comparison — safe https URLs only */
  sourceUrls?: string[];
}
export type SeatId = "statement" | "experience" | "technical";
export interface EvidenceRow {
  claim: string;
  url: string;
  excerpt: string;
  quote: string;
  published: string;
  /** which table seat this row speaks for, when classified */
  seat?: SeatId;
  /** how the row arrived — sample fixture, pasted source, (future) caption/post lookup */
  origin?: "caption" | "post" | "sample";
  /** caption timestamp in ms when the source is a video segment */
  startMs?: number;
}
export interface ActionItem {
  text: string;
  owner: string;
  due: string;
  done: boolean;
}
export interface LivingMeeting {
  v: 1;
  id: string;
  subject: string;
  meetingAt: string; // datetime-local string, may be ""
  kind: string;
  duration: number;
  people: string;
  objective: string;
  opening: string;
  agenda: AgendaItem[];
  questions: QuestionItem[];
  evidence: EvidenceRow[];
  notes: string;
  decisions: string;
  actions: ActionItem[];
  importNotice?: boolean;
  /** advisory panel order suggested by research — names only, never prose */
  livingLayout?: string[];
  /** advisory comparison plan from the same research pass — indexes only */
  tablePlan?: { left: number; right: number; question: number; tool: "scope" | "budget" | "blocker" };
  /** synthetic demo content — never grafted onto arbitrary meetings */
  livingExample?: boolean;
}

export interface EvidenceCheck {
  url: string;
  issues: string[];
  freshness: "fresh" | "aging" | "stale" | "undated" | "future" | string;
  duplicate: boolean;
}

const bundle = Bundle as unknown as {
  createMeeting(seed?: Partial<LivingMeeting>): LivingMeeting;
  validMeeting(value: unknown): boolean;
  checkEvidence(rows: EvidenceRow[], today?: string): EvidenceCheck[];
  safeUrlKey(url: string): string | null;
  playbook(kind: string, duration: number): {
    agenda: AgendaItem[];
    questions: QuestionItem[];
    opening: string;
  };
  formatMeeting(doc: LivingMeeting, format: "text" | "markdown" | "followup"): string;
};

export const {
  createMeeting,
  validMeeting,
  checkEvidence,
  safeUrlKey,
  playbook,
  formatMeeting,
} = bundle;

export const clone = <T>(o: T): T => JSON.parse(JSON.stringify(o));

// ── living layout sanitisation ─────────────────────────────────────────────

export const LIVING_COMPONENTS = [
  "EvidenceRail",
  "SourceLens",
  "QuestionDeck",
  "AgendaPreview",
] as const;
export type LivingComponentName = (typeof LIVING_COMPONENTS)[number];

/** Accept only allowlisted names, dedupe, cap at 4 — model prose, URLs and
 *  arbitrary strings can never reach the Lang program through this. */
export function sanitizeLayout(value: unknown): LivingComponentName[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<LivingComponentName>();
  for (const v of value) {
    if (typeof v === "string" && (LIVING_COMPONENTS as readonly string[]).includes(v)) {
      seen.add(v as LivingComponentName);
      if (seen.size >= 4) break;
    }
  }
  return [...seen];
}

// ── agenda rebalancing ────────────────────────────────────────────────────

/** Rebalance agenda minutes to `total` while keeping locked rows exact.
 *  Every unlocked row keeps ≥1 minute; the remainder is distributed
 *  proportionally to current minutes by largest remainder (ties by index).
 *  Returns null when the constraints are impossible — never drops a topic,
 *  never mutates the input. */
export function rebalance(
  agenda: AgendaItem[],
  total: number,
  locks: Iterable<number> = [],
): AgendaItem[] | null {
  const lock = new Set(locks);
  if (!agenda.length || !Number.isInteger(total) || total < 5 || total > 480) return null;
  if ([...lock].some((i) => !Number.isInteger(i) || i < 0 || i >= agenda.length)) return null;
  const lockedSum = agenda.reduce((s, a, i) => s + (lock.has(i) ? a.minutes : 0), 0);
  const unlocked = agenda.map((a, i) => ({ a, i })).filter(({ i }) => !lock.has(i));
  if (lockedSum > total) return null;
  if (!unlocked.length) return lockedSum === total ? agenda.map((a) => ({ ...a })) : null;
  const minEach = 1;
  if (lockedSum + unlocked.length * minEach > total) return null;
  const budget = total - lockedSum - unlocked.length * minEach;
  const weights = unlocked.map(({ a }) => Math.max(0, a.minutes - minEach));
  const wSum = weights.reduce((s, w) => s + w, 0);
  const shares = unlocked.map((_, j) => {
    const exact = wSum === 0 ? budget / unlocked.length : (budget * weights[j]) / wSum;
    return { floor: Math.floor(exact), rem: exact - Math.floor(exact) };
  });
  let leftover = budget - shares.reduce((s, sh) => s + sh.floor, 0);
  const order = unlocked
    .map(({ i }, j) => ({ i, j }))
    .sort((x, y) => shares[y.j].rem - shares[x.j].rem || x.i - y.i);
  for (const { j } of order) {
    if (leftover <= 0) break;
    shares[j].floor += 1;
    leftover -= 1;
  }
  const out = agenda.map((a) => ({ ...a }));
  unlocked.forEach(({ i }, j) => {
    out[i].minutes = minEach + shares[j].floor;
  });
  return out;
}

// ── pinning ────────────────────────────────────────────────────────────────

/** Append a topic and rebalance to the meeting's duration. If the agenda can
 *  no longer fit (every row needs ≥1 min), the honest over-budget list is
 *  kept — never silently dropped. First topic fills the whole duration. */
export function appendTopic(m: LivingMeeting, topic: AgendaItem): LivingMeeting {
  const agenda = [...m.agenda, topic];
  return { ...m, agenda: rebalance(agenda, m.duration) ?? agenda };
}

/** Move an evidence row onto the agenda once (idempotent by evidenceIndex).
 *  Flagged rows are refused — resolve review issues first.
 *  Returns a new meeting; callers decide when to persist. */
export function pinEvidenceToAgenda(m: LivingMeeting, index: number): LivingMeeting {
  if (!Number.isInteger(index) || index < 0 || index >= m.evidence.length) return m;
  if (checkEvidence(m.evidence)[index].issues.length) return m;
  if (m.agenda.some((a) => a.evidenceIndex === index)) return m;
  const claim = m.evidence[index].claim.trim();
  return appendTopic(m, {
    text: claim || `Source ${index + 1}`,
    minutes: m.agenda.length ? 5 : m.duration,
    evidenceIndex: index,
  });
}

/** Pin a question onto the agenda once (idempotent by exact text). */
export function pinQuestionToAgenda(m: LivingMeeting, index: number): LivingMeeting {
  const q = m.questions[index];
  if (!q) return m;
  const text = q.text.trim();
  if (!text) return m;
  if (m.agenda.some((a) => a.text === text)) return m;
  return appendTopic(m, { text, minutes: m.agenda.length ? 5 : m.duration });
}

/** Edit one allocation while compensating across unlocked peers — the slider
 *  math for the time composer. `i` is clamped between 1 and the largest
 *  share that still leaves every unlocked peer ≥1 minute and every locked
 *  row exact. Returns the rebalanced agenda (locked at i too, so the sum is
 *  exact) or null when the edit is impossible. */
export function adjustSlot(
  agenda: AgendaItem[],
  total: number,
  locks: Set<number>,
  i: number,
  value: number,
): AgendaItem[] | null {
  if (locks.has(i) || !agenda[i]) return null;
  const max = total - agenda.reduce((s, a, j) => s + (i === j ? 0 : locks.has(j) ? a.minutes : 1), 0);
  if (max < 1) return null;
  const minutes = Math.max(1, Math.min(max, Math.round(value)));
  return rebalance(
    agenda.map((a, j) => (i === j ? { ...a, minutes } : a)),
    total,
    [...locks, i],
  );
}

// ── OpenUI Lang composition ────────────────────────────────────────────────

export type LivingStage = "table" | "brief" | "plan" | "meet" | "followup";

/** Compose the Lang program for the current record + stage. Only component
 *  names from the library and in-range integer indexes ever reach the
 *  program — no user or model prose is interpolated. */
export function composeLiving(
  m: Pick<LivingMeeting, "evidence" | "questions" | "agenda" | "livingLayout">,
  stage: LivingStage,
  selected: { lens?: number } = {},
): string {
  const panels: string[] = [];
  let n = 0;
  const add = (name: string, arg = "") => {
    const ref = `p${n++}`;
    panels.push(`${ref} = ${name}(${arg})`);
    return ref;
  };
  const evCount = m.evidence.length;
  const evIdx = m.evidence.map((_, i) => i);
  const lens =
    Number.isInteger(selected.lens) && (selected.lens as number) >= 0 && (selected.lens as number) < evCount
      ? (selected.lens as number)
      : evCount > 0
        ? 0
        : -1;

  const refs: string[] = [];
  if (stage === "brief") {
    const suggested = sanitizeLayout(m.livingLayout);
    const want = new Set<LivingComponentName>(suggested);
    want.add("EvidenceRail"); // always — renders the add-source affordance when empty
    if (evCount) want.add("SourceLens");
    if (m.questions.some((q) => q.text.trim())) want.add("QuestionDeck");
    if (m.agenda.length) want.add("AgendaPreview");
    const ordered = [
      ...suggested.filter((x) => want.has(x)),
      ...LIVING_COMPONENTS.filter((x) => want.has(x) && !suggested.includes(x)),
    ];
    for (const name of ordered) {
      if (name === "EvidenceRail") refs.push(add("EvidenceRail", `[${evIdx.join(", ")}]`));
      else if (name === "SourceLens") { if (lens >= 0) refs.push(add("SourceLens", String(lens))); }
      else refs.push(add(name));
    }
    if (!refs.length) refs.push(add("QuestionDeck"));
  } else if (stage === "plan") {
    refs.push(add("TimeComposer"));
    if (m.questions.some((q) => q.text.trim())) refs.push(add("QuestionDeck"));
  } else if (stage === "meet") {
    refs.push(add("MeetingClock"));
    refs.push(add("DecisionBoard"));
  } else {
    refs.push(add("FollowThrough"));
  }
  return [`root = Canvas([${refs.join(", ")}])`, ...panels].join("\n");
}

// ── intake ─────────────────────────────────────────────────────────────────

export const EXAMPLE_SENTENCE =
  "Partnership meeting with Northwind tomorrow at 10am to agree a 30-day onboarding pilot.";

const KINDS = ["sales", "partnership", "investor", "bizdev", "general"] as const;

/** Draft from a parsed natural-language sentence — never contains demo
 *  evidence. Unknown fields stay blank. */
export function draftFromIntake(parsed: {
  subject?: string;
  meetingAt?: string;
  kind?: string;
  notes?: string;
}): LivingMeeting {
  const kind = KINDS.includes(parsed.kind as (typeof KINDS)[number]) ? (parsed.kind as string) : "general";
  const plan = playbook(kind, 45);
  return createMeeting({
    subject: parsed.subject ?? "",
    meetingAt: parsed.meetingAt ?? "",
    kind,
    duration: 45,
    objective: (parsed.notes ?? "").replace(/^to\s+/i, ""),
    ...plan,
  });
}

/** The fictional Northwind example — explicit opt-in only, clearly labelled
 *  via `livingExample`, relative dates so freshness bands stay stable. */
export function exampleLiving(now = new Date()): LivingMeeting {
  const day = (offset: number) => {
    const d = new Date(now);
    d.setDate(d.getDate() + offset);
    return d.toISOString().slice(0, 10);
  };
  // parse the intake sentence so the date is local "tomorrow", not a UTC guess
  const m = draftFromIntake(parseMeeting(EXAMPLE_SENTENCE, now));
  m.opening = "Let's start with what the pilot would need to prove for your team.";
  m.evidence = [
    {
      claim: "Setup time fell 40%",
      url: "https://example.com/northwind-setup",
      excerpt: "Setup time fell 40% across pilot accounts last quarter.",
      quote: "Setup time fell 40%",
      published: day(-2),
      seat: "technical",
    },
    {
      claim: "Three teams volunteer for the pilot",
      url: "https://example.com/northwind-teams",
      excerpt: "Three teams volunteer for the pilot programme, the memo says.",
      quote: "Three teams volunteer for the pilot",
      published: day(-8),
    },
    {
      claim: "Adoption grew 50% last quarter",
      url: "https://example.com/northwind-adoption",
      excerpt: "Internal metrics show adoption grew 30% last quarter.",
      quote: "",
      published: day(-18),
    },
    {
      seat: "statement",
      origin: "sample",
      startMs: 767000,
      claim: "Standard setup takes an afternoon",
      quote: "Most teams finish standard setup in an afternoon.",
      excerpt:
        "We start with the standard connector. Most teams finish standard setup in an afternoon. Custom integrations follow a different process.",
      url: "https://example.com/northwind-interview?t=767",
      published: day(-6),
    },
    {
      seat: "experience",
      origin: "sample",
      claim: "One team needed two weeks",
      quote: "Our approval step alone took two weeks.",
      excerpt:
        "We needed a custom connector. Our approval step alone took two weeks. The import itself ran overnight.",
      url: "https://example.com/northwind-field-note",
      published: day(-4),
    },
  ];
  m.livingExample = true;
  return m;
}
