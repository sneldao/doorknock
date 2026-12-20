// Meeting workspace model — pure functions, no DOM, no host imports, no
// network. Shared between the Anna bundle and the web app (imported directly
// by Next). All evidence is user-supplied: nothing here fetches, verifies or
// asserts a source is true — checks only internal consistency between what
// the user pasted and what they claim it supports.

import { figures } from "./gate.js";

export const MEETING_KINDS = ["general", "sales", "partnership", "bizdev", "investor"];

export function createMeeting(seed = {}) {
  return {
    v: 1,
    id: crypto.randomUUID(),
    subject: "",
    meetingAt: "",
    kind: "general",
    people: "",
    objective: "",
    duration: 30,
    opening: "",
    agenda: [],
    questions: [],
    evidence: [],
    notes: "",
    decisions: "",
    actions: [],
    ...seed,
  };
}

/** The next meeting in a series: identity, people and defaults carry over;
 *  only unresolved questions and open actions come forward. Nothing else is
 *  copied — resolved work stays behind, and the new meeting gets a fresh id
 *  and no time. */
export function nextMeeting(doc) {
  return createMeeting({
    subject: doc.subject,
    people: doc.people,
    kind: doc.kind,
    duration: doc.duration,
    questions: doc.questions.filter((q) => q.text.trim() && !q.done).map((q) => ({ ...q })),
    actions: doc.actions.filter((a) => a.text.trim() && !a.done).map((a) => ({ ...a })),
  });
}

/** A timed agenda whose items sum exactly to `duration`, plus open questions
 *  and a suggested opening line. Five distinct playbooks. */
export function playbook(kind, duration) {
  const total = Math.min(480, Math.max(5, Math.round(duration) || 30));
  const plans = {
    general: {
      opening: "Thanks for the time — I want to make sure we cover what matters most to you.",
      agenda: ["Intros and context", "Current priorities", "Discussion", "Agree next steps"],
      questions: ["What is the single most important outcome for you today?", "What should we prepare before the next conversation?"],
    },
    sales: {
      opening: "Before I show anything, I'd like to hear how you're handling this today.",
      agenda: ["Discovery — current process and pains", "Relevant walkthrough", "Fit and concerns", "Pricing and procurement path", "Mutual action plan"],
      questions: ["What prompted looking at this now?", "Who else weighs in on the decision?", "What would make this an obvious yes — or a no?", "What is the timeline and budget process?"],
    },
    partnership: {
      opening: "I think there's a real fit here — let me start with where we see the overlap.",
      agenda: ["Goals on both sides", "Where we overlap", "Integration or joint scope", "Ownership and resourcing", "Pilot and next steps"],
      questions: ["What does success look like for your team in the first quarter?", "What has blocked partnerships like this before?", "Who owns the integration on your side?", "What is a small, reversible first step?"],
    },
    bizdev: {
      opening: "I'd like to spend most of our time on what's actually workable for both sides.",
      agenda: ["Mutual context", "Opportunity and value exchange", "Commercial shape", "Risks and constraints", "Next steps"],
      questions: ["What would make this worth your team's time?", "Are there exclusivity or channel conflicts we should surface now?", "What does the path to a signed agreement look like?", "What should we send over afterwards?"],
    },
    investor: {
      opening: "I'll keep the framing short — happy to go deep wherever you want.",
      agenda: ["What we do and why now", "Traction and evidence", "Market and model", "The ask and use of funds", "Q&A and process"],
      questions: ["What do you need to believe to take this further?", "What concerns should I address head-on?", "How do you like to see follow-ups — metrics, customer calls?", "What does your process look like from here?"],
    },
  };
  const plan = plans[kind] ?? plans.general;
  const weights = plan.agenda.map((_, i) => (i === plan.agenda.length - 1 ? 1.5 : i === 0 ? 1 : 2));
  const sum = weights.reduce((a, b) => a + b, 0);
  // Every slot gets at least 1 minute and the last stays positive — for very
  // short meetings the agenda is exactly `count` minutes.
  const total2 = Math.max(total, plan.agenda.length);
  let remaining = total2;
  const agenda = plan.agenda.map((text, i) => {
    const slotsLeft = plan.agenda.length - i - 1;
    const share = Math.round((weights[i] / sum) * total2);
    const minutes = slotsLeft === 0
      ? remaining
      : Math.max(1, Math.min(remaining - slotsLeft, share));
    remaining -= minutes;
    return { text, minutes };
  });
  return {
    opening: plan.opening,
    agenda,
    questions: plan.questions.map((text) => ({ text, done: false })),
  };
}

function normalizeWhitespace(s) {
  return String(s ?? "").replace(/\s+/g, " ");
}

/** Absolute http(s) only, no embedded credentials. Returns the normalized
 *  comparison key (lowercase host, hash stripped, path case preserved) or
 *  null for an unsafe/missing URL. */
export function safeUrlKey(raw) {
  const value = String(raw ?? "").trim();
  if (!value) return null;
  let url;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  url.hash = "";
  url.hostname = url.hostname.toLowerCase();
  return url.href;
}

/** Per-row consistency report for user-supplied evidence. Never asserts a
 *  claim is true — only that the pasted excerpt actually supports it.
 *  Figure matching compares numbers verbatim; it does not understand
 *  currency or semantics. */
export function checkEvidence(evidence, today = new Date().toISOString().slice(0, 10)) {
  const rows = Array.isArray(evidence) ? evidence : [];
  const urlKeys = rows.map((r) => safeUrlKey(r?.url));
  return rows.map((row, i) => {
    const issues = [];
    const claim = String(row?.claim ?? "").trim();
    const excerpt = String(row?.excerpt ?? "").trim();
    const quote = String(row?.quote ?? "").trim();
    const rawUrl = String(row?.url ?? "").trim();
    if (!claim) issues.push("missing claim");
    if (!rawUrl) issues.push("missing source");
    else if (!urlKeys[i]) issues.push("unsafe source URL — only absolute http(s) links without credentials");
    if (!excerpt) issues.push("missing excerpt");
    const duplicate = urlKeys[i] !== null && urlKeys.indexOf(urlKeys[i]) !== i;
    if (duplicate) issues.push("duplicate source URL");
    if (quote && excerpt) {
      if (!normalizeWhitespace(excerpt).includes(normalizeWhitespace(quote))) {
        issues.push("quoted text does not appear verbatim in the excerpt");
      }
    } else if (quote && !excerpt) {
      issues.push("quote given but no excerpt to check it against");
    }
    if (claim && excerpt) {
      const missing = figures(claim).filter((f) => !figures(excerpt).includes(f));
      if (missing.length) {
        issues.push(`figure(s) not found in the excerpt: ${missing.join(", ")}`);
      }
    }
    let freshness = "undated";
    const published = String(row?.published ?? "").trim();
    if (published) {
      const when = new Date(`${published}T00:00:00Z`);
      const now = new Date(`${today}T00:00:00Z`);
      if (Number.isNaN(when.getTime())) {
        issues.push("unreadable publication date");
      } else {
        const days = Math.round((now - when) / 86400000);
        if (days < 0) {
          freshness = "future";
          issues.push("publication date is in the future");
        } else if (days <= 7) freshness = "fresh";
        else if (days <= 30) freshness = "aging";
        else freshness = "stale";
      }
    }
    return { url: rawUrl, issues, freshness, duplicate };
  });
}

function openQuestions(doc) {
  return (doc.questions ?? []).filter((q) => q.text.trim() && !q.done);
}

function openActions(doc) {
  return (doc.actions ?? []).filter((a) => a.text.trim() && !a.done);
}

function actionLine(a) {
  const bits = [a.text.trim()];
  if (a.owner?.trim()) bits.push(`owner: ${a.owner.trim()}`);
  if (a.due?.trim()) bits.push(`due: ${a.due.trim()}`);
  return bits.join(" — ");
}

function topicWords(s) {
  return normalizeWhitespace(s)
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 2 && !STOP.has(w));
}

const STOP = new Set([
  "the", "and", "for", "with", "what", "changed", "about", "tell", "show",
  "that", "this", "did", "does", "any", "are", "was", "were", "how", "who",
  "when", "where", "which", "from", "into", "our", "your", "their",
]);

/** Bounded, deterministic answers over THIS meeting only — no model, no
 *  network, no other meetings' data. Returns a string; unsupported questions
 *  get an explicit refusal rather than a guess. */
export function askMeeting(doc, question) {
  const q = normalizeWhitespace(question).toLowerCase().replace(/[?.!]+$/, "");
  const ask = (re, fn) => (re.test(q) ? fn() : null);
  const checked = checkEvidence(doc.evidence);
  const refusal =
    "I can only answer from this meeting's own contents — its agenda, questions, evidence, notes, decisions and actions. Try \"What should I ask?\" or \"What is outstanding?\"";
  const reply =
    ask(/what should (i|we) (say|open|start)|opening/, () =>
      doc.opening?.trim()
        ? `Opening: ${doc.opening.trim()}`
        : doc.agenda?.[0]?.text
          ? `No opening line yet — the agenda starts with "${doc.agenda[0].text}".`
          : "No opening line or agenda yet — add one in Prepare.") ??
    ask(/what should (i|we) ask|questions? to ask|what (are|is) (the|our|my) questions?/, () => {
      const open = openQuestions(doc);
      if (!open.length) return "No open questions — the playbook is clear.";
      return `Open questions:\n${open.map((x, i) => `${i + 1}. ${x.text}`).join("\n")}`;
    }) ??
    ask(/objective|goal of (this|the) meeting|why are we meeting/, () =>
      doc.objective?.trim() ? `Objective: ${doc.objective.trim()}` : "No objective recorded yet.") ??
    ask(/what did we decide|decisions?/, () =>
      doc.decisions?.trim() ? `Decisions:\n${doc.decisions.trim()}` : "No decisions recorded yet.") ??
    ask(/\b(?:outstanding|open items?|follow.?ups?|actions?)\b/, () => {
      const acts = openActions(doc);
      const qs = openQuestions(doc);
      if (!acts.length && !qs.length) return "Nothing outstanding — no open actions or unanswered questions.";
      const parts = [];
      if (acts.length) parts.push(`Open actions:\n${acts.map((a) => `- ${actionLine(a)}`).join("\n")}`);
      if (qs.length) parts.push(`Unanswered questions:\n${qs.map((x) => `- ${x.text}`).join("\n")}`);
      return parts.join("\n\n");
    }) ??
    ask(/sources? need|needs? review|review|uncertain|flagged/, () => {
      const flagged = checked
        .map((c, i) => ({ c, i, row: doc.evidence[i] }))
        .filter(({ c }) => c.issues.length || c.freshness === "stale" || c.freshness === "future");
      if (!checked.length) return "No evidence recorded yet — sources are user-supplied; add them in Evidence.";
      if (!flagged.length) return "No sources flagged for review.";
      return `Sources needing review (user-supplied — not verified):\n${flagged
        .map(({ i, row, c }) => `#${i + 1} ${row.claim || "(no claim)"} — ${row.url || "no URL"}: ${c.issues.join("; ") || c.freshness}`)
        .join("\n")}`;
    }) ??
    ask(/(?:show|evidence|source|citation)\s*(?:for\s*)?#?(\d+)/, () => {
      const n = Number(q.match(/#?(\d+)/)?.[1]);
      const row = doc.evidence?.[n - 1];
      if (!row) return `No evidence item ${n} — this meeting has ${doc.evidence?.length ?? 0}.`;
      const c = checked[n - 1];
      const parts = [
        `Evidence ${n} (user-supplied): ${row.claim || "(no claim)"}`,
        `Source: ${row.url || "none"}`,
      ];
      if (row.excerpt) parts.push(`Excerpt: "${row.excerpt}"`);
      if (row.quote) parts.push(`Quote: "${row.quote}"`);
      if (row.published) parts.push(`Published: ${row.published} (${c.freshness})`);
      if (c.issues.length) parts.push(`Needs review: ${c.issues.join("; ")}`);
      return parts.join("\n");
    }) ??
    ask(/what changed|about ([a-z0-9][a-z0-9 .&'-]+)/, () => {
      const topic = q.replace(/^(what changed|tell me|show me)\s*(about|at|on|in)?\s*/, "");
      const words = topicWords(topic);
      if (!words.length) return refusal;
      const hits = (doc.evidence ?? [])
        .map((row, i) => ({ row, i, c: checked[i] }))
        .filter(({ row }) => {
          const hay = normalizeWhitespace(`${row.claim} ${row.excerpt} ${row.url}`).toLowerCase();
          return words.every((w) => hay.includes(w));
        });
      if (!hits.length) {
        return `Nothing stored about "${topic}" in this meeting — evidence is user-supplied and not fetched, so check the cited sources directly.`;
      }
      return hits
        .map(({ row, i, c }) => {
          const warn = c.issues.length ? `\n  Needs review: ${c.issues.join("; ")}` : "";
          return `${row.claim}\n  Source: ${row.url || "none"} (${row.published ? `${row.published}, ${c.freshness}` : c.freshness})${warn}`;
        })
        .join("\n\n");
    }) ??
    refusal;
  return reply;
}

const MD_SAFE = /([\\`*_[\]{}()#+.!|>~])/g;
function escMd(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(MD_SAFE, "\\$1");
}

/** Format the meeting for carry-out. 'text' — plain copy; 'markdown' —
 *  escaped, citations as code spans so no untrusted link is clickable;
 *  'followup' — an email skeleton built ONLY from decisions and open
 *  actions (nothing is sent automatically). */
export function formatMeeting(doc, format = "text") {
  const checked = checkEvidence(doc.evidence);
  const flagged = checked.filter((c) => c.issues.length);
  const stale = checked.filter((c) => c.freshness === "stale" || c.freshness === "future");
  const header = [
    `${doc.livingExample ? "Example · " : ""}${doc.subject?.trim() || "Untitled meeting"}`,
    [doc.meetingAt?.trim(), doc.kind, doc.people?.trim() ? `with ${doc.people.trim()}` : ""].filter(Boolean).join(" · "),
  ];
  const agendaLines = (doc.agenda ?? [])
    .filter((a) => a.text.trim())
    .map((a, i) => `${i + 1}. ${a.text.trim()} (${a.minutes} min)`);
  const budget = (doc.agenda ?? []).reduce((s, a) => s + (Number(a.minutes) || 0), 0);
  const qLines = (doc.questions ?? [])
    .filter((q) => q.text.trim())
    .map((q) => `- [${q.done ? "x" : " "}] ${q.text.trim()}`);
  const evLines = (doc.evidence ?? []).map((row, i) => {
    const c = checked[i];
    const warn = c.issues.length ? ` — NEEDS REVIEW: ${c.issues.join("; ")}` : "";
    const fresh = c.freshness !== "undated" ? `, ${c.freshness}` : "";
    return { n: i + 1, row, text: `${i + 1}. ${row.claim || "(no claim)"}${warn}\n   Source: ${row.url || "none"}${row.published ? ` (${row.published}${fresh})` : fresh ? ` (${fresh})` : ""}` };
  });
  const aLines = (doc.actions ?? [])
    .filter((a) => a.text.trim())
    .map((a) => `- [${a.done ? "x" : " "}] ${actionLine(a)}`);
  const summary = `${checked.length} source(s), ${flagged.length} needing review, ${stale.length} stale or future-dated. Evidence is selected for this meeting, not independently verified.`;

  if (format === "followup") {
    const open = openActions(doc);
    return [
      `Subject: Follow-up — ${doc.livingExample ? "Example · " : ""}${doc.subject?.trim() || "our meeting"}`,
      "",
      `Thanks for the conversation${doc.people?.trim() ? `, ${doc.people.trim()}` : ""}.`,
      "",
      "What we decided:",
      doc.decisions?.trim() || "(no decisions recorded)",
      "",
      "Open actions:",
      ...(open.length ? open.map((a) => `- ${actionLine(a)}`) : ["- (none)"]),
      "",
      "—",
      "Prepared with Doorknock; review before sending. Nothing is sent automatically.",
    ].join("\n");
  }

  if (format === "markdown") {
    const md = [
      `# ${escMd(header[0])}`,
      header[1] ? `*${escMd(header[1])}* · ${doc.duration} min` : `${doc.duration} min`,
      "",
      `> Evidence: ${summary}`,
      "",
    ];
    if (doc.objective?.trim()) md.push(`**Objective:** ${escMd(doc.objective.trim())}`, "");
    if (doc.opening?.trim()) md.push(`**Opening:** ${escMd(doc.opening.trim())}`, "");
    if (agendaLines.length) md.push(`## Agenda (${budget}/${doc.duration} min)`, "", ...agendaLines.map(escMd), "");
    if (qLines.length) md.push("## Questions", "", ...qLines.map(escMd), "");
    if (evLines.length) {
      md.push("## Evidence — user-supplied, not verified", "");
      doc.evidence.forEach((row, i) => {
        const c = checked[i];
        const warn = c.issues.length ? ` — NEEDS REVIEW: ${c.issues.join("; ")}` : "";
        const fresh = c.freshness !== "undated" ? `, ${c.freshness}` : "";
        md.push(`${i + 1}\\. ${escMd(row.claim || "(no claim)")}${escMd(warn)}`);
        md.push(`   Source: ${escMd(row.url || "none")}${row.published ? escMd(` (${row.published}${fresh})`) : fresh ? escMd(` (${fresh})`) : ""}`);
        if (row.excerpt) md.push(`   > ${escMd(row.excerpt)}`);
        if (row.quote) md.push(`   Quote: "${escMd(row.quote)}"`);
        md.push("");
      });
    }
    if (doc.notes?.trim()) md.push("## Notes", "", escMd(doc.notes.trim()), "");
    if (doc.decisions?.trim()) md.push("## Decisions", "", escMd(doc.decisions.trim()), "");
    if (aLines.length) md.push("## Actions", "", ...aLines.map(escMd), "");
    return md.join("\n");
  }

  // plain text
  const t = [...header, "", `Evidence: ${summary}`];
  if (doc.objective?.trim()) t.push("", `Objective: ${doc.objective.trim()}`);
  if (doc.opening?.trim()) t.push("", `Opening: ${doc.opening.trim()}`);
  if (agendaLines.length) t.push("", `Agenda (${budget}/${doc.duration} min)`, ...agendaLines);
  if (qLines.length) t.push("", "Questions", ...qLines);
  if (evLines.length) {
    t.push("", "EVIDENCE — user-supplied, not verified");
    for (const { row, text } of evLines) {
      t.push(text);
      if (row.excerpt) t.push(`   Excerpt: "${row.excerpt}"`);
      if (row.quote) t.push(`   Quote: "${row.quote}"`);
    }
  }
  if (doc.notes?.trim()) t.push("", "Notes", doc.notes.trim());
  if (doc.decisions?.trim()) t.push("", "Decisions", doc.decisions.trim());
  if (aLines.length) t.push("", "Actions", ...aLines);
  return t.join("\n");
}

/** Structural validation for a persisted meeting — used on load so bad
 *  storage is never overwritten by a silently-repaired document. */
export function validMeeting(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  if (value.v !== 1) return false;
  if (typeof value.id !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(value.id)) return false;
  const str = (k) => typeof value[k] === "string";
  if (!["subject", "meetingAt", "kind", "people", "objective", "opening", "notes", "decisions"].every(str)) return false;
  if (!MEETING_KINDS.includes(value.kind)) return false;
  if (!Number.isInteger(value.duration) || value.duration < 5 || value.duration > 480) return false;
  const items = (k, fields) =>
    Array.isArray(value[k]) &&
    value[k].every(
      (it) => it && typeof it === "object" && fields.every(([f, ty]) => typeof it[f] === ty),
    );
  if (!items("agenda", [["text", "string"], ["minutes", "number"]])) return false;
  if (!value.agenda.every((a) => Number.isInteger(a.minutes) && a.minutes >= 1 && a.minutes <= 480)) return false;
  if (!items("questions", [["text", "string"], ["done", "boolean"]])) return false;
  if (!items("evidence", [["claim", "string"], ["url", "string"], ["excerpt", "string"], ["quote", "string"], ["published", "string"]])) return false;
  if (!items("actions", [["text", "string"], ["owner", "string"], ["due", "string"], ["done", "boolean"]])) return false;
  return true;
}
