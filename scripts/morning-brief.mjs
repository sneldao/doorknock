import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { BriefUnavailable, baseOrigin, briefLinks, readBrief } from "./brief-client.mjs";

const agendaPath = process.argv[2] || "agenda.json";
const baseUrl = baseOrigin(process.env.DOORKNOCK_BASE_URL || "http://127.0.0.1:3000");
// Links in digests point at the public desk, which may differ from the
// (possibly internal) API origin used to run the brief.
const publicBase = baseOrigin(process.env.DOORKNOCK_PUBLIC_URL || baseUrl);
const outRoot = process.env.BRIEF_OUT_DIR || "briefs";
const maxMeetings = 2;

function slug(value) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "meeting";
}

/** Robust SSE frame parse — tolerates CRLF or LF framing. */
function parseSse(raw) {
  const events = [];
  for (const block of raw.split(/\r?\n\r?\n/)) {
    const event = block.match(/^event: (.+?)\r?$/m)?.[1];
    const dataLines = [...block.matchAll(/^data: (.*?)\r?$/gm)].map((m) => m[1]);
    if (!event) continue;
    if (!dataLines.length) {
      events.push({ event, data: null });
      continue;
    }
    try {
      events.push({ event, data: JSON.parse(dataLines.join("\n")) });
    } catch {
      events.push({ event, data: null });
    }
  }
  return events;
}

/** Deliverability gate, applied to SSE `done` AND the canonical stored run:
 *  retained developments must exist, the gate must PASS or be REPAIRED, and
 *  no receipt mismatch. Returns whether the draft was repaired. */
function validateBrief(done) {
  const retained = done?.briefing?.keyDevelopments;
  if (!Array.isArray(retained) || !retained.length) throw new Error("no retained source-traced developments");
  const repaired = /^REPAIRED\b/.test(done?.gate?.verdictLine ?? "");
  if (!(done?.gate?.pass === true || repaired)) {
    throw new Error(`gate did not pass: ${done?.gate?.verdictLine || "unknown verdict"}`);
  }
  if (done?.trust?.receiptStatus === "mismatch") {
    throw new Error("receipt mismatch — contents may have been edited after sealing");
  }
  return repaired;
}

/**
 * Canonicalize one finished run's SSE transcript against the stored run:
 * reject on any error frame (even a malformed one) or a non-terminal
 * `done`, validate the done payload, then — when a runId exists — prefer
 * the canonical GET, which must itself pass validation and match the
 * streamed id/receipt. Only transport failures (BriefUnavailable) fall
 * back to content without a link; integrity failures always propagate.
 * Links are built against `linkBase` (the public desk origin), which may
 * differ from the API `base`.
 */
export async function resolveDigest(raw, base, fetchImpl = fetch, linkBase = base) {
  const events = parseSse(raw);
  const error = events.find((e) => e.event === "error");
  if (error) throw new Error(error.data?.message || "brief run failed");
  const doneEvent = events.at(-1);
  const done = doneEvent?.event === "done" ? doneEvent.data : null;
  if (!done?.briefing || !done?.gate) throw new Error("brief run ended without a terminal done event");
  const repaired = validateBrief(done);

  if (!done.runId) return { done, runId: null, links: null, repaired };
  let stored;
  try {
    stored = await readBrief(base, done.runId, fetchImpl);
  } catch (err) {
    // Only an unreachable desk degrades to linkless content; id, shape and
    // receipt mismatches are integrity failures and must propagate.
    if (err instanceof BriefUnavailable) return { done, runId: null, links: null, repaired };
    throw err;
  }
  if (done.receipt && stored.receipt !== done.receipt) {
    throw new Error("Stored receipt missing or differs from the streamed run");
  }
  return {
    done: { ...stored, runId: done.runId, type: "done" },
    runId: done.runId,
    links: briefLinks(linkBase, done.runId),
    repaired: validateBrief(stored),
  };
}

function list(items) {
  return items.map((item) => `- ${item}`).join("\n");
}

export function digestMarkdown(meeting, resolved) {
  const { done, links, repaired } = resolved;
  const b = done.briefing;
  const uncertainCount = done.uncertain?.length ?? 0;
  const lines = [
    `# ${b.masthead}`,
    "",
    `**Meeting:** ${meeting.subject} — ${meeting.meetingAt}`,
    `**Gate:** ${done.gate.verdictLine}`,
  ];
  if (repaired) {
    lines.push(
      `**Audit:** repaired draft — ${b.keyDevelopments.length} development(s) retained, ${uncertainCount} moved to uncertain`,
    );
  }
  if (links) {
    lines.push(
      `[Ask this brief](${links.askUrl}) · [Open full brief](${links.briefUrl})`,
      `Try asking: "What should I ask?"`,
    );
  }
  lines.push(
    "",
    `## ${b.headline}`,
    "",
    b.tldr || b.situation,
    "",
    "## Situation",
    "",
    b.situation,
    "",
    "## Key developments",
  );
  const freshnessByHeadline = new Map((done.freshness ?? []).map((f) => [f.headline, f]));
  for (const d of b.keyDevelopments) {
    const f = freshnessByHeadline.get(d.headline);
    lines.push("", `### ${d.headline}${f ? ` — ${f.label}` : ""}`, "", d.summary, "", `**Why it matters:** ${d.whyItMatters}`, "", "Sources:");
    for (const url of d.sourceUrls) lines.push(`- ${url}`);
  }
  lines.push("", "## Discussion points", "", list(b.discussionPoints), "", "## Open questions", "", list(b.openQuestions));
  if (b.talkTrack?.length) lines.push("", "## First minute", "", list(b.talkTrack));
  if (done.uncertain?.length) {
    lines.push("", "## Uncertain / not delivered as fact");
    for (const d of done.uncertain) lines.push("", `### ${d.headline}`, "", d.summary);
  }
  lines.push("", "---", `Generated by Doorknock at ${new Date().toISOString()}.${done.receipt ? ` Run receipt sha256:${done.receipt}` : ""}`);
  return `${lines.join("\n")}\n`;
}

async function runOne(meeting, index) {
  const started = new Date();
  const res = await fetch(`${baseUrl}/api/brief`, {
    method: "POST",
    redirect: "error",
    credentials: "omit",
    signal: AbortSignal.timeout(330_000),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      subject: meeting.subject,
      meetingAt: meeting.meetingAt,
      kind: meeting.kind || "general",
      notes: meeting.notes || "",
    }),
  });
  const raw = await res.text();
  // Unique subdir per run — a failed rerun can never shadow a prior digest.
  const stamp = started.toISOString().slice(11, 23).replace(/[:.]/g, "");
  const day = started.toISOString().slice(0, 10);
  const dir = path.join(
    outRoot,
    day,
    `${String(index + 1).padStart(2, "0")}-${slug(meeting.subject)}-${stamp}`,
  );
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, "run.sse"), raw);
  if (!res.ok) throw new Error(`brief API ${res.status}`);
  const resolved = await resolveDigest(raw, baseUrl, fetch, publicBase).catch((err) => {
    throw new Error(`${meeting.subject}: ${err.message}`);
  });
  const { done, runId, links } = resolved;
  const resultJson = JSON.stringify(done, null, 2);
  const digest = digestMarkdown(meeting, resolved);
  await writeFile(path.join(dir, "result.json"), resultJson);
  await writeFile(path.join(dir, "digest.md"), digest);
  const sha256 = (value) => createHash("sha256").update(value).digest("hex");
  const metadata = {
    createdAt: new Date().toISOString(),
    runId,
    receipt: done.receipt ?? null,
    freshness: done.freshness ?? [],
    briefUrl: links?.briefUrl ?? null,
    askUrl: links?.askUrl ?? null,
    subject: meeting.subject,
    model: process.env.BRIEF_MODEL || "service-configured",
    connectorMode: {
      tavily: process.env.TAVILY_BASE_URL ? "sprites-gateway" : "direct-or-service-configured",
      model: process.env.LLM_BASE_URL?.includes("api.sprites.dev/v1/gateway/") ? "sprites-gateway" : "service-configured",
    },
    artifactSha256: {
      digest: sha256(digest),
      result: sha256(resultJson),
      sse: sha256(raw),
    },
  };
  await writeFile(path.join(dir, "metadata.json"), JSON.stringify(metadata, null, 2));
  return { dir, runId, gate: done.gate.verdictLine, briefUrl: links?.briefUrl ?? null, askUrl: links?.askUrl ?? null };
}

/** Convex watchlist source (preferred when configured): enabled entries
 *  from the watchlist table. Returns null to fall back to agenda.json. */
async function convexWatchlist() {
  const url = (process.env.CONVEX_URL || process.env.NEXT_PUBLIC_CONVEX_URL || "").trim();
  if (!url) return null;
  try {
    const { ConvexHttpClient } = await import("convex/browser");
    const { api } = await import("../convex/_generated/api.js");
    const client = new ConvexHttpClient(url);
    const docs = await client.query(api.watchlist.listEnabled, {});
    if (!docs?.length) return null;
    return docs.map((d) => ({ subject: d.subject, kind: d.kind || "general", notes: d.notes || "", watchId: d._id }));
  } catch (err) {
    console.warn(`watchlist query failed (${err.message}); falling back to ${agendaPath}`);
    return null;
  }
}

async function markWatchRun(meeting) {
  if (!meeting.watchId) return;
  try {
    const url = (process.env.CONVEX_URL || process.env.NEXT_PUBLIC_CONVEX_URL || "").trim();
    const { ConvexHttpClient } = await import("convex/browser");
    const { api } = await import("../convex/_generated/api.js");
    await new ConvexHttpClient(url).mutation(api.watchlist.markRun, { id: meeting.watchId });
  } catch {
    // Stamping is best-effort; the brief artifacts are already written.
  }
}

async function main() {
  const fromConvex = await convexWatchlist();
  const parsed = fromConvex ? null : JSON.parse(await readFile(agendaPath, "utf8"));
  const meetings = (fromConvex || (Array.isArray(parsed) ? parsed : parsed.meetings || [])).slice(0, maxMeetings);
  if (!meetings.length) throw new Error(`${agendaPath} contains no meetings`);
  const results = [];
  for (const [index, meeting] of meetings.entries()) {
    if (!meeting.subject || !meeting.meetingAt) throw new Error(`meeting ${index + 1} needs subject and meetingAt`);
    console.log(`briefing ${meeting.subject}…`);
    results.push(await runOne(meeting, index));
    await markWatchRun(meeting);
    console.log(`wrote ${results.at(-1).dir}`);
  }
  console.log(JSON.stringify({ ok: true, results }, null, 2));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
