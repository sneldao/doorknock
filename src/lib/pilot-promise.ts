export const TEAM_IDS = ["alpha", "beacon", "compass"] as const;
export const QUESTION_IDS = ["approvalOwner", "compassTiming", "alphaInstall"] as const;
export const PROMISE_CHOICES = ["all", "two", "conditional", "defer", "question"] as const;

export type TeamId = "alpha" | "beacon" | "compass";
export type PromiseChoice = "all" | "two" | "conditional" | "defer" | "question";
export type QuestionId = "approvalOwner" | "compassTiming" | "alphaInstall";

export const TEAM_LIBRARY: Record<TeamId, { id: TeamId; name: string; hours: number; note: string }> = {
  alpha: {
    id: "alpha",
    name: "Alpha",
    hours: 32,
    note: "Standard install; sponsor says the team is ready Monday.",
  },
  beacon: {
    id: "beacon",
    name: "Beacon",
    hours: 28,
    note: "Waited 14 days for approval in a prior rollout.",
  },
  compass: {
    id: "compass",
    name: "Compass",
    hours: 36,
    note: "Only 24 of its 36 hours can happen before day 20.",
  },
};

export const QUESTION_LIBRARY: Record<QuestionId, string> = {
  approvalOwner: "Who owns the approval Beacon waited on?",
  compassTiming: "Can Compass shift or compress its 36 hours?",
  alphaInstall: "Does Alpha truly fit the standard install?",
};

export const PROMISE_LABELS: Record<PromiseChoice, string> = {
  all: "Promise all three teams as asked",
  two: "Start two teams now and hold one back",
  conditional: "Promise all three only with approval confirmation as a named precondition",
  defer: "Defer the answer until the approval owner is named",
  question: "Ask one more question before committing",
};

export interface CapacityStatus {
  planned: number;
  available: number;
  remaining: number;
  fits: boolean;
  teams: TeamId[];
}

export interface PilotPromiseState {
  firstChoice: PromiseChoice | null;
  finalChoice: PromiseChoice | null;
  selectedTeams: TeamId[];
  availableHours: number;
  questions: QuestionId[];
  role?: string;
  frequency?: string;
  reflection?: string;
}

const teamIds = [...TEAM_IDS] as TeamId[];

export function cleanTeamIds(ids: readonly string[]): TeamId[] {
  const out: TeamId[] = [];
  for (const id of ids) {
    if ((teamIds as string[]).includes(id) && !out.includes(id as TeamId)) out.push(id as TeamId);
  }
  return out;
}

export function capacityStatus(availableHours: number, ids: readonly string[]): CapacityStatus {
  const teams = cleanTeamIds(ids);
  const planned = teams.reduce((sum, id) => sum + TEAM_LIBRARY[id].hours, 0);
  const available = Math.max(0, Math.round(availableHours));
  return {
    planned,
    available,
    remaining: available - planned,
    fits: planned <= available,
    teams,
  };
}

export function promiseLabel(choice: PromiseChoice | null): string {
  return choice ? PROMISE_LABELS[choice] : "Not chosen";
}

export function questionList(ids: readonly QuestionId[]): string[] {
  const order: QuestionId[] = ["approvalOwner", "compassTiming", "alphaInstall"];
  return order.filter((id) => ids.includes(id)).map((id) => QUESTION_LIBRARY[id]);
}

export function approvalResolution(state: Pick<PilotPromiseState, "finalChoice" | "questions">): string {
  if (state.finalChoice === "conditional") {
    return "Conditionally resolved — approval confirmation is part of the promise.";
  }
  if (state.finalChoice === "defer") {
    return "Unresolved by design — the answer waits for a named approval owner.";
  }
  if (state.questions.includes("approvalOwner")) {
    return "Still unresolved — the right question is identified, but no owner has answered yet.";
  }
  return "Unresolved — no approval owner is named.";
}

export function capacityLine(capacity: CapacityStatus): string {
  const base = `${capacity.planned}h planned / ${capacity.available}h available`;
  if (capacity.planned === 0) return `${base} — no teams selected.`;
  if (capacity.fits) return `${base} — fits the hours entered.`;
  return `${base} — over by ${Math.abs(capacity.remaining)}h.`;
}

export function outcomeTitle(state: PilotPromiseState): string {
  const capacity = capacityStatus(state.availableHours, state.selectedTeams);
  if (!capacity.fits) return "Over capacity";
  if (state.finalChoice === "conditional") return "Conditional commitment";
  if (state.finalChoice === "defer") return "Reversible answer";
  if (state.finalChoice === "question") return "Evidence-first answer";
  if (state.questions.includes("approvalOwner")) return "Constraint visible";
  return "Commitment written";
}

export function buildReceipt(state: PilotPromiseState): string {
  const capacity = capacityStatus(state.availableHours, state.selectedTeams);
  const names = capacity.teams.map((id) => TEAM_LIBRARY[id].name);
  const questions = questionList(state.questions);
  const reflection = (state.reflection ?? "").replace(/\s+/g, " ").trim();
  const lines = [
    "PILOT PROMISE RECEIPT — fictional Northwind test",
    "",
    `First instinct: ${promiseLabel(state.firstChoice)}`,
    `After the evidence: ${promiseLabel(state.finalChoice)}`,
    `Teams in scope: ${names.length ? names.join(", ") : "none"}`,
    `Capacity: ${capacityLine(capacity)}`,
    `Approval/dependency: ${approvalResolution(state)}`,
    "",
    "Questions worth asking before the customer call:",
    ...(questions.length ? questions.map((q) => `- ${q}`) : ["- none selected"]),
    "",
    "Checklist to steal:",
    "- Write capacity separately from approval.",
    "- Name the owner of every unresolved dependency.",
    "- Say what evidence would change the scope.",
    "- Record what remains unknown.",
  ];
  if (state.role) lines.push("", `Role: ${state.role}`);
  if (state.frequency) lines.push(`Pilot/scoping frequency: ${state.frequency}`);
  if (reflection) lines.push("", `What felt most or least real: ${reflection}`);
  return lines.join("\n");
}
