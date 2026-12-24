import { z } from "zod";
import {
  PROMISE_CHOICES,
  QUESTION_IDS,
  TEAM_IDS,
  capacityStatus,
  cleanTeamIds,
} from "@/lib/pilot-promise";

export const PilotFeedbackSchema = z.strictObject({
  firstChoice: z.enum(PROMISE_CHOICES),
  finalChoice: z.enum(PROMISE_CHOICES),
  selectedTeams: z.array(z.enum(TEAM_IDS)).max(TEAM_IDS.length),
  availableHours: z.number().int().min(0).max(500),
  questions: z.array(z.enum(QUESTION_IDS)).max(QUESTION_IDS.length),
  role: z.string().trim().min(1).max(80).optional(),
  frequency: z.string().trim().min(1).max(80).optional(),
  reflection: z.string().trim().min(1).max(500).optional(),
  channel: z.string().trim().min(1).max(32).regex(/^[a-z0-9-]+$/).optional(),
});

export type PilotFeedbackInput = z.infer<typeof PilotFeedbackSchema>;

export function normalizePilotFeedback(input: unknown) {
  const parsed = PilotFeedbackSchema.safeParse(input);
  if (!parsed.success) return null;
  const data = parsed.data;
  const teams = cleanTeamIds(data.selectedTeams);
  const capacity = capacityStatus(data.availableHours, teams);
  const questions = [...new Set(data.questions)];
  return {
    firstChoice: data.firstChoice,
    finalChoice: data.finalChoice,
    selectedTeams: teams,
    availableHours: capacity.available,
    plannedHours: capacity.planned,
    fits: capacity.fits,
    questions,
    ...(data.role ? { role: data.role } : {}),
    ...(data.frequency ? { frequency: data.frequency } : {}),
    ...(data.reflection ? { reflection: data.reflection } : {}),
    ...(data.channel ? { channel: data.channel } : {}),
  };
}
