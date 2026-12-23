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

/**
 * Kane browser verification in the send path — the winners' enforced-loop
 * pattern (Dailies/DappSentinel: the agent cannot finish while the verifier
 * is red). A digest is not deliverable on the deterministic auditor's word
 * alone: PROOF must open the rendered brief in a real browser and pass it,
 * with one FIXER repair round allowed. The verify endpoint streams SSE and
 * ends with `verifyDone` carrying the final run id — after a repair that id
 * differs from the one the brief was created under, and all links and
 * artifacts must follow the repaired run, never the rejected original.
 *
 * Returns the verifyDone payload plus the raw stream (for the evidence
 * artifact); pass/fail enforcement is the caller's delivery decision, so
 * a red verdict can be archived as evidence of refusal. Throws only when
 * no verdict was possible — transport failure, a stream error, a missing
 * terminal event, or Kane unavailable on a host where verification is
 * required. BRIEF_KANE_VERIFY=off is the explicit, audited escape hatch
 * and is recorded as such in the digest metadata.
 */
export async function verifyWithKane(base, runId, fetchImpl = fetch) {
  let res;
  try {
    res = await fetchImpl(`${base}/api/verify`, {
      method: "POST",
      redirect: "error",
      credentials: "omit",
      signal: AbortSignal.timeout(840_000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ runId, repair: true }),
    });
  } catch (err) {
    throw new Error(`Kane verification unreachable: ${err.message}`);
  }
  const raw = await res.text();
  if (!res.ok) {
    let detail = "";
    try {
      detail = JSON.parse(raw)?.error ?? "";
    } catch {
      detail = "";
    }
    if (res.status === 503) {
      throw new Error(
        `Kane verification is required for delivery but unavailable on this host (${detail || "kane-cli missing"}). ` +
          "Run the pipeline against a Kane-capable host, or explicitly bypass with BRIEF_KANE_VERIFY=off — the digest will record the bypass.",
      );
    }
    throw new Error(`Kane verify API ${res.status}${detail ? `: ${detail}` : ""}`);
  }
  const events = parseSse(raw);
  const error = events.find((e) => e.event === "error");
  if (error) throw new Error(`Kane verification errored: ${error.data?.message || "unknown"}`);
  const done = events.at(-1);
  if (done?.event !== "verifyDone" || !done.data?.verdict) {
    throw new Error("Kane verification ended without a terminal verdict");
  }
  return { terminal: done.data, raw };
}

/**
 * The canonical deliverable for a finished, Kane-passed run: fetch the
 * stored run and apply the same validation resolveDigest applies. Used
 * after verification — the run Kane passed (possibly a repaired re-filing)
 * is the only version a digest may carry.
 */
export async function loadDeliverable(base, runId, fetchImpl = fetch, linkBase = base) {
  const stored = await readBrief(base, runId, fetchImpl);
  const done = { ...stored, runId, type: "done" };
  const repaired = validateBrief(done);
  return { done, runId, links: briefLinks(linkBase, runId), repaired };
}

export function digestMarkdown(meeting, resolved) {
  const { done, links, repaired, kane } = resolved;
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
  if (kane) {
    const cost = [
      kane.durationSec ? `${kane.durationSec}s` : "",
      typeof kane.credits === "number" ? `${kane.credits} credits` : "",
    ].filter(Boolean).join(", ");
    lines.push(
      `**Browser verification:** Kane ${kane.status === "passed" ? "PASS" : kane.status.toUpperCase()}${cost ? ` (${cost})` : ""}${kane.repairs ? ` — after ${kane.repairs} repair(s)` : ""}`,
    );
  }
  if (links) {
    lines.push(
      `[Ask this brief](${links.askUrl}) · [Open full brief](${links.briefUrl})${links.evidenceUrl ? ` · [Evidence](${links.evidenceUrl})` : ""}`,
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
  let resolved = await resolveDigest(raw, baseUrl, fetch, publicBase).catch((err) => {
    throw new Error(`${meeting.subject}: ${err.message}`);
  });

  // Enforced verification loop: the deterministic auditor passing is not
  // enough to ship. Unless the operator explicitly bypassed it, Kane must
  // open the rendered brief in a real browser and pass it — one FIXER
  // repair allowed — or the digest is not deliverable. A red verdict is
  // archived as evidence of refusal before the throw.
  let kane = null;
  if (process.env.BRIEF_KANE_VERIFY !== "off" && resolved.runId) {
    let verification;
    try {
      verification = await verifyWithKane(baseUrl, resolved.runId, fetch);
    } catch (err) {
      throw new Error(`${meeting.subject}: ${err.message}`);
    }
    await writeFile(path.join(dir, "verify.sse"), verification.raw);
    const { terminal } = verification;
    if (terminal.verdict.status !== "passed") {
      throw new Error(
        `${meeting.subject}: Kane browser verification ${terminal.verdict.status} — digest refused. ` +
          (terminal.verdict.oneLiner || terminal.verdict.summary || ""),
      );
    }
    kane = { ...terminal.verdict, repairs: terminal.repairs };
    // The run Kane passed may be a repaired re-filing; the digest must
    // carry exactly that version, never the rejected original.
    if (terminal.runId !== resolved.runId) {
      resolved = await loadDeliverable(baseUrl, terminal.runId, fetch, publicBase).catch((err) => {
        throw new Error(`${meeting.subject}: repaired run failed validation: ${err.message}`);
      });
    }
    resolved = { ...resolved, kane };
  }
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
    evidenceUrl: links?.evidenceUrl ?? null,
    // Browser-verification record — cost transparency included, because a
    // trust claim that hides its price invites disbelief (winner pattern:
    // Dailies and ReturnTrip both published per-check costs).
    kane: kane
      ? {
          status: kane.status,
          oneLiner: kane.oneLiner ?? null,
          durationSec: kane.durationSec ?? null,
          credits: kane.credits ?? null,
          repairs: kane.repairs ?? 0,
          testUrl: kane.testUrl ?? null,
          policy: kane.policy ?? null,
        }
      : process.env.BRIEF_KANE_VERIFY === "off"
        ? { status: "bypassed", reason: "BRIEF_KANE_VERIFY=off — browser verification explicitly disabled" }
        : { status: "not-run", reason: "run carried no runId" },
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
  return { dir, runId, gate: done.gate.verdictLine, briefUrl: links?.briefUrl ?? null, askUrl: links?.askUrl ?? null, evidenceUrl: links?.evidenceUrl ?? null };
}

function watchServerKey() {
  return (process.env.DOORKNOCK_RUN_KEY || "").trim();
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
    const docs = await client.query(api.watchlist.listEnabled, { serverKey: watchServerKey() });
    if (!docs?.length) return null;
    return docs.map((d) => ({
      subject: d.subject,
      kind: d.kind || "general",
      notes: d.notes || "",
      watchId: d._id,
      lastRunAt: typeof d.lastRunAt === "number" ? d.lastRunAt : undefined,
    }));
  } catch (err) {
    console.warn(`watchlist query failed (${err.message}); falling back to ${agendaPath}`);
    return null;
  }
}

/** Items due for briefing, capped. Watchlist entries are recurring
 *  subjects: one brief per item per ~20h (lastRunAt dedup — without it a
 *  cron re-briefs the same subjects every run and the cost caps become the
 *  only thing standing between the operator and a daily max-spend loop).
 *  Watchlist entries carry no meetingAt (they are not one-time meetings);
 *  a presentational timestamp is synthesised so the digest header and the
 *  brief API contract stay intact. File-agenda entries pass through as-is. */
export function selectDueMeetings(meetings, now = Date.now(), max = 2) {
  const DEDUP_MS = 20 * 60 * 60 * 1000;
  const due = [];
  for (const m of meetings) {
    if (m.watchId && typeof m.lastRunAt === "number" && now - m.lastRunAt < DEDUP_MS) continue;
    due.push(
      m.watchId && !m.meetingAt
        ? { ...m, meetingAt: new Date(now).toISOString().slice(0, 16) }
        : m,
    );
  }
  return due.slice(0, max);
}

async function markWatchRun(meeting) {
  if (!meeting.watchId) return;
  try {
    const url = (process.env.CONVEX_URL || process.env.NEXT_PUBLIC_CONVEX_URL || "").trim();
    const { ConvexHttpClient } = await import("convex/browser");
    const { api } = await import("../convex/_generated/api.js");
    await new ConvexHttpClient(url).mutation(api.watchlist.markRun, { serverKey: watchServerKey(), id: meeting.watchId });
  } catch {
    // Stamping is best-effort; the brief artifacts are already written.
  }
}

async function main() {
  // Cron mode (BRIEF_WATCHLIST_ONLY=1): the Convex watchlist is the only
  // legitimate unattended source. Never fall back to a hand-edited agenda
  // file — a stale demo agenda under a daily cron is a cost leak, not a
  // briefing. Empty or unreachable watchlist means nothing to do.
  const watchlistOnly = !!process.env.BRIEF_WATCHLIST_ONLY;
  const fromConvex = await convexWatchlist();
  if (watchlistOnly && !fromConvex?.length) {
    console.log("watchlist empty or unreachable — nothing to brief");
    return;
  }
  const parsed = fromConvex ? null : JSON.parse(await readFile(agendaPath, "utf8"));
  const raw = fromConvex || (Array.isArray(parsed) ? parsed : parsed.meetings || []);
  const meetings = selectDueMeetings(raw, Date.now(), maxMeetings);
  if (!meetings.length) {
    if (watchlistOnly) {
      console.log("nothing due — every watchlist item was briefed in the last 20h");
      return;
    }
    throw new Error(`${agendaPath} contains no meetings`);
  }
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
