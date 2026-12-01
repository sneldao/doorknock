// Copy builders — pure functions of a saved brief record, no DOM. Extracted
// from app.js so the deterministic audit-consistency tests can exercise the
// exact text a user carries out of the app (Anna v0.2.0 review P1: the
// copied talk track repeated a rejected financing claim with no caveat).

export function citedUrls(record) {
  const { briefing: b, sources = [] } = record;
  const used = new Set((b.keyDevelopments ?? []).flatMap((d) => d.sourceUrls ?? []));
  return {
    cited: sources.filter((u) => used.has(u)),
    fetched: sources.filter((u) => !used.has(u)),
  };
}

function auditLine(verdict, uncertain) {
  if (!verdict?.verdictLine) return null;
  const n = uncertain?.length ?? 0;
  return `Audit: ${verdict.verdictLine}${n ? ` — ${n} claim${n === 1 ? "" : "s"} under Uncertain below` : ""}`;
}

function pushUncertain(lines, uncertain) {
  if (!uncertain?.length) return;
  lines.push("", "UNCERTAIN — treat with caution (could not be source-traced)");
  for (const d of uncertain) {
    lines.push(`\n* ${d.headline}`, `  ${d.summary}`);
  }
}

/** The standalone talk track — what a user pastes into their notes and
 *  reads at the door. The audit verdict and any Uncertain claims travel
 *  with it: a copy must never present the brief as more certain than the
 *  auditor found it. */
export function briefAsTalkTrack(record) {
  const { briefing: b, uncertain = [], verdict, request } = record;
  const lines = [
    `${b.masthead} — ${request?.subject ?? ""}`.trim(),
    ...(auditLine(verdict, uncertain) ? [auditLine(verdict, uncertain)] : []),
    "",
    "60-SECOND TALK TRACK",
    b.headline,
    "",
    ...b.discussionPoints.slice(0, 3).map((p) => `- ${p}`),
    "",
    "ASK",
    ...b.openQuestions.slice(0, 3).map((q) => `- ${q}`),
  ];
  pushUncertain(lines, uncertain);
  return lines.join("\n");
}

export function briefAsText(record) {
  const { briefing: b, uncertain = [], verdict, sources = [] } = record;
  const lines = [
    b.masthead,
    "=".repeat(40),
    ...(auditLine(verdict, uncertain) ? [auditLine(verdict, uncertain), ""] : []),
    b.headline,
    "",
    b.situation,
    "",
    "KEY DEVELOPMENTS — last 30 days",
  ];
  for (const d of b.keyDevelopments) {
    lines.push(`\n* ${d.headline}`, `  ${d.summary}`, `  Why it matters: ${d.whyItMatters}`, `  Sources: ${d.sourceUrls.join(", ")}`);
  }
  if (uncertain.length) {
    pushUncertain(lines, uncertain);
  }
  lines.push("", "DISCUSSION POINTS");
  for (const p of b.discussionPoints) lines.push(`- ${p}`);
  lines.push("", "OPEN QUESTIONS");
  for (const q of b.openQuestions) lines.push(`- ${q}`);
  const { cited, fetched } = citedUrls(record);
  lines.push("", `CITED SOURCES (${cited.length})`, ...cited.map((u) => `- ${u}`));
  if (fetched.length) {
    lines.push("", `ALSO FETCHED, NOT USED (${fetched.length})`, ...fetched.map((u) => `- ${u}`));
  }
  return lines.join("\n");
}
