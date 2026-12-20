import { internal } from "./_generated/api";
import { env, internalAction, type ActionCtx } from "./_generated/server";
import { v } from "convex/values";
import { parseMeeting } from "../src/lib/intake";
import { photon } from "./photon";

const TEXT_LIMIT = 3400;
const MEETING_KINDS = ["sales", "partnership", "investor", "bizdev", "general"] as const;

type MeetingKind = (typeof MEETING_KINDS)[number];

type SseEvent = {
  event: string;
  data: string;
};

type AskAnswer = {
  title?: string;
  items?: {
    text?: string;
    citations?: { title?: string; url?: string }[];
    quote?: string;
  }[];
};

type RunDetails = {
  briefing?: { headline?: string; keyDevelopments?: { headline?: string }[]; openQuestions?: string[] };
  trust?: {
    auditPass?: boolean;
    verdict?: string;
    score?: number;
    receiptStatus?: string;
    asOf?: string;
    warnings?: string[];
  };
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function textFromContent(content: unknown): string {
  if (!isRecord(content)) return "";
  if (content.type === "text" && typeof content.text === "string") return content.text;
  if (content.type === "group" && Array.isArray(content.parts)) {
    return content.parts.map(textFromContent).filter(Boolean).join("\n");
  }
  return "";
}

function messageText(message: unknown): string {
  if (!isRecord(message)) return "";
  return textFromContent(message.content).trim();
}

function sentByAgent(message: unknown): boolean {
  if (!isRecord(message) || !isRecord(message.sentBy)) return false;
  return message.sentBy.kind === "agent";
}

function truncate(text: string, limit = TEXT_LIMIT): string {
  if (text.length <= limit) return text;
  return `${text.slice(0, limit - 1)}…`;
}

function appOrigin(): string {
  return (env.DOORKNOCK_APP_ORIGIN?.trim() || "https://doorknock-b3xki.sprites.app").replace(/\/$/, "");
}

function generationAllowed(spaceId: string): boolean {
  const allowed = (env.PHOTON_ALLOWED_SPACES ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return allowed.includes("*") || allowed.includes(spaceId);
}

async function sendText(
  ctx: ActionCtx,
  spaceId: string,
  text: string,
  turnId?: string,
): Promise<void> {
  await photon.sendMessage(ctx, {
    spaceId,
    ...(turnId ? { turnId } : {}),
    content: { type: "text", format: "plain", text: truncate(text) },
  });
}

function helpText(spaceId: string): string {
  const generation = generationAllowed(spaceId)
    ? "Brief generation is enabled for this Space."
    : "Brief generation is not enabled for this Space yet; follow-up Q&A is still available.";
  return [
    "Doorknock messaging pilot",
    "",
    generation,
    "",
    "Start a public demo brief:",
    "brief me on ExampleCo tomorrow at 10am for a partnership discussion",
    "",
    "Then ask follow-ups in this thread: summary, what should I ask them, risks, developments, evidence, or audit.",
    "",
    "Commands:",
    "use <run-id> — select a public brief",
    "use sample — select the archived sample",
    "status — audit and receipt status",
    "space — show this Space id",
    "help — show this again",
    "",
    "Privacy: briefs started here are public demo briefs on Doorknock's shared desk. Do not send confidential meeting details. Include an explicit date and time when timezone matters.",
  ].join("\n");
}

async function readSseEvents(response: Response): Promise<SseEvent[]> {
  if (!response.body) throw new Error("Brief response had no stream body");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const events: SseEvent[] = [];
  const takeBlock = (block: string) => {
    if (!block.trim()) return;
    let event = "message";
    const data: string[] = [];
    for (const line of block.split(/\r?\n/)) {
      if (!line || line.startsWith(":")) continue;
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
    }
    events.push({ event, data: data.join("\n") });
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let index = buffer.search(/\r?\n\r?\n/);
    while (index >= 0) {
      const match = buffer.slice(index).match(/^\r?\n\r?\n/);
      const separatorLength = match?.[0].length ?? 2;
      takeBlock(buffer.slice(0, index));
      buffer = buffer.slice(index + separatorLength);
      index = buffer.search(/\r?\n\r?\n/);
    }
  }
  buffer += decoder.decode();
  takeBlock(buffer);
  return events;
}

function eventJson(event: SseEvent | undefined): Record<string, unknown> | null {
  if (!event) return null;
  try {
    const parsed: unknown = JSON.parse(event.data);
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function formatAnswer(answer: AskAnswer): string {
  const lines = [answer.title?.trim() || "No answer available"];
  const items = (answer.items ?? []).slice(0, 4);
  for (const item of items) {
    if (item.text) lines.push(`• ${item.text}`);
    if (item.quote) lines.push(`  “${item.quote}”`);
    for (const citation of (item.citations ?? []).slice(0, 2)) {
      if (citation.url) lines.push(`  ${citation.title || citation.url}: ${citation.url}`);
    }
  }
  const remaining = (answer.items ?? []).length - items.length;
  if (remaining > 0) lines.push(`+${remaining} more item(s) in the full brief.`);
  return lines.join("\n");
}

async function fetchRunDetails(runId: string): Promise<{ status: number; details?: RunDetails }> {
  const response = await fetch(`${appOrigin()}/api/runs/${encodeURIComponent(runId)}`);
  if (!response.ok) return { status: response.status };
  return { status: response.status, details: (await response.json()) as RunDetails };
}

async function askActiveRun(
  ctx: ActionCtx,
  spaceId: string,
  runId: string,
  question: string,
  turnId?: string,
): Promise<void> {
  const response = await fetch(`${appOrigin()}/api/runs/${encodeURIComponent(runId)}/ask`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ question: question.slice(0, 400) }),
  });
  if (response.status === 404) {
    await sendText(ctx, spaceId, "That brief is expired, inaccessible, or no longer public. Use another public run id or start a new public demo brief.", turnId);
    return;
  }
  if (!response.ok) {
    await sendText(ctx, spaceId, `Doorknock could not answer that right now (HTTP ${response.status}).`, turnId);
    return;
  }
  const body = (await response.json()) as { answer?: AskAnswer };
  await sendText(ctx, spaceId, formatAnswer(body.answer ?? {}), turnId);
}

async function selectRun(
  ctx: ActionCtx,
  spaceId: string,
  runId: string,
  turnId?: string,
): Promise<void> {
  if (runId === "sample") {
    await ctx.runMutation(internal.messagingStore.setActiveRun, { spaceId, runId });
    await sendText(ctx, spaceId, "Archived sample selected. Ask: summary, what should I ask them, risks, developments, evidence, or audit.", turnId);
    return;
  }
  const meta = await ctx.runQuery(internal.messagingStore.publicRunMeta, { runId });
  if (meta) {
    await ctx.runMutation(internal.messagingStore.setActiveRun, { spaceId, runId });
    await sendText(
      ctx,
      spaceId,
      `Selected: ${meta.subject}\n${meta.headline}\nAudit: ${meta.pass ? "PASS" : "did not pass"} (score ${meta.score}). Ask follow-ups here.`,
      turnId,
    );
    return;
  }

  // The messaging Convex deployment may differ from the public app's storage
  // deployment in dev. The unauthenticated read is still safe as a fallback:
  // private signed-in runs are invisible without the owner's session cookie.
  const fetched = await fetchRunDetails(runId);
  if (!fetched.details) {
    await sendText(ctx, spaceId, "I could not find that as a public brief. Private briefs are not linked to messaging in this pilot.", turnId);
    return;
  }
  const trust = fetched.details.trust ?? {};
  if (trust.receiptStatus === "mismatch") {
    await sendText(ctx, spaceId, "I found that run, but its stored receipt does not match its contents. I will not select or present it as trusted.", turnId);
    return;
  }
  await ctx.runMutation(internal.messagingStore.setActiveRun, { spaceId, runId });
  await sendText(
    ctx,
    spaceId,
    `Selected: ${fetched.details.briefing?.headline ?? runId}\nAudit: ${trust.auditPass ? "PASS" : "did not pass"} (score ${trust.score ?? "n/a"}, receipt ${trust.receiptStatus ?? "unknown"}). Ask follow-ups here.`,
    turnId,
  );
}

function briefInput(text: string): string {
  const trimmed = text.trim();
  if (/^\/brief\b/i.test(trimmed)) {
    const rest = trimmed.replace(/^\/brief\s*/i, "");
    return /^me\s+on\b/i.test(rest) ? `brief ${rest}` : `brief me on ${rest}`;
  }
  if (/^brief\s*:/i.test(trimmed)) return trimmed.replace(/^brief\s*:\s*/i, "brief me on ");
  return trimmed;
}

function asMeetingKind(kind: unknown): MeetingKind {
  return MEETING_KINDS.includes(kind as MeetingKind) ? (kind as MeetingKind) : "general";
}

function missingTimeText(subject: string): string {
  return `I found the subject (${subject}), but not a meeting date and time. Try: brief me on ${subject} tomorrow at 10am. Include an explicit numeric date when timezone matters.`;
}

async function startBrief(
  ctx: ActionCtx,
  spaceId: string,
  turnId: string,
  input: string,
): Promise<void> {
  if (!generationAllowed(spaceId)) {
    await sendText(
      ctx,
      spaceId,
      "Brief generation is not enabled for this Space yet. The operator can enroll it for the pilot. You can still use <run-id> for a public brief and ask follow-ups here.",
      turnId,
    );
    return;
  }
  const parsed = parseMeeting(input);
  const subject = parsed.subject;
  const meetingAt = parsed.meetingAt;
  if (!subject || !meetingAt) {
    await sendText(ctx, spaceId, missingTimeText(subject ?? "the meeting subject"), turnId);
    return;
  }
  const reservation = await ctx.runMutation(internal.briefGuard.reserveMessagingBrief, { key: spaceId });
  if (!reservation.ok) {
    const retry = reservation.retryAfter ? ` Try again in about ${Math.max(1, Math.ceil(reservation.retryAfter / 60000))} minute(s).` : "";
    await sendText(ctx, spaceId, `This Space has reached its messaging brief budget.${retry}`, turnId);
    return;
  }
  const request = {
    subject,
    meetingAt,
    kind: asMeetingKind(parsed.kind),
    notes: parsed.notes ?? "",
  };
  await sendText(
    ctx,
    spaceId,
    `Starting a public demo brief on ${subject}. Do not add confidential meeting details here. I will reply in this thread when it is ready.`,
    turnId,
  );
  await ctx.scheduler.runAfter(0, internal.photonAgent.generateBrief, {
    spaceId,
    subject: request.subject,
    meetingAt: request.meetingAt,
    kind: request.kind,
    notes: request.notes,
  });
}

export const respond = internalAction({
  args: {
    spaceId: v.string(),
    turnId: v.string(),
    messages: v.array(v.any()),
    carried: v.array(v.any()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    try {
      await photon.markMessageRead(ctx, args);
      await ctx.runMutation(internal.messagingStore.touchSpace, { spaceId: args.spaceId });
      const receivedMessages = [...args.carried, ...args.messages];
      const allMessages = receivedMessages.filter((message) => !sentByAgent(message));
      if (receivedMessages.length > 0 && allMessages.length === 0) return null;
      const text = allMessages.map(messageText).filter(Boolean).join("\n").trim();
      if (!text) {
        await sendText(ctx, args.spaceId, "I can work with text messages in this pilot. Send help for commands.", args.turnId);
        return null;
      }
      const normalized = text.replace(/\s+/g, " ").trim();
      if (/^(?:\/)?(?:help|start|hi|hello)\b/i.test(normalized)) {
        await sendText(ctx, args.spaceId, helpText(args.spaceId), args.turnId);
        return null;
      }
      if (/^(?:\/)?(?:space|id)\b/i.test(normalized)) {
        await sendText(
          ctx,
          args.spaceId,
          `Space id: ${args.spaceId}\n${generationAllowed(args.spaceId) ? "Generation is enabled." : "Generation is not enabled."}`,
          args.turnId,
        );
        return null;
      }
      const useMatch = normalized.match(/^(?:\/)?use\s+([A-Za-z0-9_-]+)$/i);
      if (useMatch) {
        await selectRun(ctx, args.spaceId, useMatch[1], args.turnId);
        return null;
      }
      const state = await ctx.runQuery(internal.messagingStore.getSpaceState, { spaceId: args.spaceId });
      const activeRunId = state?.activeRunId;
      if (/^(?:\/)?status\b/i.test(normalized)) {
        if (!activeRunId) await sendText(ctx, args.spaceId, "No brief is selected. Use sample or use <run-id> first.", args.turnId);
        else await askActiveRun(ctx, args.spaceId, activeRunId, "audit receipt integrity", args.turnId);
        return null;
      }
      const askMatch = normalized.match(/^\/ask\s+(.+)$/i) ?? normalized.match(/^ask\s*:\s*(.+)$/i);
      if (askMatch) {
        if (!activeRunId) await sendText(ctx, args.spaceId, "No brief is selected. Use sample or use <run-id> first.", args.turnId);
        else await askActiveRun(ctx, args.spaceId, activeRunId, askMatch[1], args.turnId);
        return null;
      }
      const candidate = briefInput(text);
      const parsed = parseMeeting(candidate);
      if (parsed.subject) {
        await startBrief(ctx, args.spaceId, args.turnId, candidate);
        return null;
      }
      if (activeRunId) {
        await askActiveRun(ctx, args.spaceId, activeRunId, text, args.turnId);
        return null;
      }
      await sendText(ctx, args.spaceId, helpText(args.spaceId), args.turnId);
      return null;
    } catch (error) {
      try {
        await sendText(
          ctx,
          args.spaceId,
          `Doorknock hit an unexpected messaging error: ${error instanceof Error ? error.message : "unknown error"}`,
          args.turnId,
        );
      } catch (replyError) {
        console.warn("Photon error reply failed", replyError);
      }
      return null;
    } finally {
      await photon.completeTurn(ctx, args);
    }
  },
});

export const generateBrief = internalAction({
  args: {
    spaceId: v.string(),
    subject: v.string(),
    meetingAt: v.string(),
    kind: v.union(
      v.literal("sales"),
      v.literal("partnership"),
      v.literal("investor"),
      v.literal("bizdev"),
      v.literal("general"),
    ),
    notes: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    try {
      const response = await fetch(`${appOrigin()}/api/brief`, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "text/event-stream" },
        body: JSON.stringify({
          subject: args.subject,
          meetingAt: args.meetingAt,
          kind: args.kind,
          notes: args.notes,
        }),
      });
      if (!response.ok) {
        await sendText(ctx, args.spaceId, `The brief could not start (HTTP ${response.status}).`);
        return null;
      }
      const events = await readSseEvents(response);
      const done = eventJson(events.findLast((event) => event.event === "done"));
      const failure = eventJson(events.findLast((event) => event.event === "error"));
      if (!done || typeof done.runId !== "string") {
        const message = typeof failure?.message === "string" ? failure.message : "the run finished without a usable result";
        await sendText(ctx, args.spaceId, `The brief did not complete: ${message}`);
        return null;
      }
      const runId = done.runId;
      await ctx.runMutation(internal.messagingStore.setActiveRun, { spaceId: args.spaceId, runId });
      const fetched = await fetchRunDetails(runId);
      if (!fetched.details) {
        await sendText(ctx, args.spaceId, `The brief finished as ${runId}, but I could not reopen it safely (HTTP ${fetched.status}). I will not present it as trusted.`);
        return null;
      }
      const details = fetched.details;
      const trust = details.trust ?? {};
      if (trust.receiptStatus === "mismatch") {
        await sendText(ctx, args.spaceId, `The brief finished as ${runId}, but its stored receipt does not match its contents. I will not link or present it as trusted.`);
        return null;
      }
      const developments = (details.briefing?.keyDevelopments ?? [])
        .map((development) => development.headline)
        .filter((headline): headline is string => typeof headline === "string")
        .slice(0, 3);
      const question = details.briefing?.openQuestions?.[0];
      const auditLine = trust.auditPass
        ? `Audit: ${trust.verdict ?? "PASS"} (score ${trust.score ?? "n/a"}, receipt ${trust.receiptStatus ?? "unknown"}).`
        : `Audit did not pass: ${trust.verdict ?? "unknown"} (score ${trust.score ?? "n/a"}). Treat the contents as untrusted.`;
      const warning = trust.warnings?.[0] ? `\nWarning: ${trust.warnings[0]}` : "";
      const link = `${appOrigin()}/?run=${encodeURIComponent(runId)}`;
      await sendText(
        ctx,
        args.spaceId,
        [
          `Brief ready: ${details.briefing?.headline ?? args.subject}`,
          auditLine + warning,
          developments.length ? `Key developments:\n${developments.map((headline, index) => `${index + 1}. ${headline}`).join("\n")}` : "",
          question ? `First question to consider: ${question}` : "",
          `Full brief (expires in about 24 hours): ${link}`,
          "Ask follow-ups here: summary, what should I ask them, risks, developments, evidence, or audit.",
        ].filter(Boolean).join("\n\n"),
      );
      return null;
    } catch (error) {
      await sendText(
        ctx,
        args.spaceId,
        `The brief run failed before completion: ${error instanceof Error ? error.message : "unknown error"}`,
      );
      return null;
    }
  },
});
