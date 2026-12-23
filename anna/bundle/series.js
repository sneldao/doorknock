// Series memory — pure functions, no DOM, no host, no network. Shared
// between the Anna bundle and the web app.
//
// A "series" is every meeting with the same normalised subject — the
// recurring relationship, not the single event. Nothing here mutates the
// meetings: series are derived, never stored, so no migration is needed
// and a renamed subject simply re-groups.

import { createMeeting } from "./meeting.js";

/** Normalised grouping key for a subject — case, punctuation and whitespace
 *  insensitive so "Acme, Inc." and "acme inc" land in one series. */
export function seriesKey(subject) {
  return String(subject ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Group meetings into series threads. Within a series, meetings sort by
 *  date ascending with undated last; series sort by most recent dated
 *  activity first, then by member count. Display name comes from the most
 *  recent meeting's subject as typed. Meetings with blank subjects are
 *  excluded — a series needs a counterparty. */
export function groupSeries(meetings) {
  const byKey = new Map();
  for (const m of meetings ?? []) {
    const key = seriesKey(m.subject);
    if (!key) continue;
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push(m);
  }
  const dated = (m) => (m.meetingAt ? 0 : 1);
  const series = [...byKey.entries()].map(([key, ms]) => {
    const sorted = [...ms].sort((a, b) =>
      dated(a) - dated(b) || a.meetingAt.localeCompare(b.meetingAt),
    );
    const datedMs = sorted.filter((m) => m.meetingAt);
    const latest = datedMs.length ? datedMs[datedMs.length - 1] : sorted[sorted.length - 1];
    return {
      key,
      subject: latest.subject.trim(),
      meetings: sorted,
      lastActivity: latest.meetingAt || "",
      size: sorted.length,
    };
  });
  return series.sort((a, b) =>
    b.lastActivity.localeCompare(a.lastActivity) || b.size - a.size,
  );
}

function ageDays(meetingAt, today) {
  if (!meetingAt) return null;
  const when = new Date(`${meetingAt.slice(0, 10)}T00:00:00Z`);
  const now = new Date(`${today}T00:00:00Z`);
  if (Number.isNaN(when.getTime()) || Number.isNaN(now.getTime())) return null;
  return Math.round((now - when) / 86400000);
}

function overdueDays(due, today) {
  const d = String(due ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}/.test(d)) return null;
  const days = ageDays(d, today);
  return days !== null && days > 0 ? days : null;
}

/** Everything a series still owes you, aggregated across every meeting in
 *  it. openActions sort overdue-first then oldest-first — the most
 *  expensive loose end is always on top. decisionLog is chronological so
 *  the newest decision is last. All ages are days since the meeting that
 *  produced the item. */
export function seriesDigest(seriesMeetings, today = new Date().toISOString().slice(0, 10)) {
  const ms = [...(seriesMeetings ?? [])].sort((a, b) => a.meetingAt.localeCompare(b.meetingAt));
  const decisionLog = [];
  let held = 0;
  let upcoming = 0;
  // Unresolved work chains forward through a series: an item copied into
  // each follow-up would otherwise count once per meeting. Same normalised
  // text = same logical item — display owner/due from the newest copy but
  // age from the oldest, because "how long has this actually been
  // outstanding" is the honest number.
  const norm = (t) => String(t ?? "").toLowerCase().replace(/\s+/g, " ").trim();
  const actionByText = new Map();
  const questionByText = new Map();
  for (const m of ms) {
    const age = ageDays(m.meetingAt, today);
    const isPast = m.meetingAt && m.meetingAt < today;
    const isFuture = m.meetingAt && m.meetingAt >= today;
    if (isPast) held += 1;
    if (isFuture) upcoming += 1;
    (m.actions ?? []).forEach((a, index) => {
      if (!a.text.trim() || a.done) return;
      const key = norm(a.text);
      const existing = actionByText.get(key);
      if (existing) {
        // newest copy wins display fields; oldest keeps the age
        existing.index = index;
        existing.owner = a.owner ?? "";
        existing.due = a.due ?? "";
        existing.meetingId = m.id;
        existing.meetingAt = m.meetingAt;
        existing.overdueDays = overdueDays(a.due, today);
        if (age !== null && (existing.ageDays === null || age > existing.ageDays)) existing.ageDays = age;
        existing.copies = (existing.copies ?? 1) + 1;
      } else {
        actionByText.set(key, {
          index,
          text: a.text,
          owner: a.owner ?? "",
          due: a.due ?? "",
          meetingId: m.id,
          meetingAt: m.meetingAt,
          ageDays: age,
          overdueDays: overdueDays(a.due, today),
        });
      }
    });
    (m.questions ?? []).forEach((q, index) => {
      if (!q.text.trim() || q.done) return;
      const key = norm(q.text);
      const existing = questionByText.get(key);
      if (existing) {
        existing.index = index;
        existing.meetingId = m.id;
        existing.meetingAt = m.meetingAt;
        if (age !== null && (existing.ageDays === null || age > existing.ageDays)) existing.ageDays = age;
      } else {
        questionByText.set(key, { index, text: q.text, meetingId: m.id, meetingAt: m.meetingAt, ageDays: age });
      }
    });
    if (m.decisions?.trim()) {
      decisionLog.push({ meetingId: m.id, meetingAt: m.meetingAt, decisions: m.decisions.trim() });
    }
  }
  const openActions = [...actionByText.values()];
  const openQuestions = [...questionByText.values()];
  openActions.sort((a, b) =>
    (b.overdueDays ?? 0) - (a.overdueDays ?? 0) || (b.ageDays ?? 0) - (a.ageDays ?? 0),
  );
  return {
    openActions,
    openQuestions,
    decisionLog,
    counts: { total: ms.length, held, upcoming, undated: ms.length - held - upcoming },
  };
}

/** What "next meeting" would carry forward — annotated so the UI can show
 *  it BEFORE creating anything, and so individual items can be opted out
 *  by their original indexes. Pure preview: constructs nothing. */
export function carryoverPreview(doc, today = new Date().toISOString().slice(0, 10)) {
  const age = ageDays(doc?.meetingAt, today);
  const actions = (doc?.actions ?? [])
    .map((a, index) => ({ a, index }))
    .filter(({ a }) => a.text.trim() && !a.done)
    .map(({ a, index }) => ({
      index,
      text: a.text,
      owner: a.owner ?? "",
      due: a.due ?? "",
      ageDays: age,
      overdueDays: overdueDays(a.due, today),
    }));
  const questions = (doc?.questions ?? [])
    .map((q, index) => ({ q, index }))
    .filter(({ q }) => q.text.trim() && !q.done)
    .map(({ q, index }) => ({ index, text: q.text, ageDays: age }));
  return {
    actions,
    questions,
    decisionsRecap: doc?.decisions?.trim() || "",
    empty: !actions.length && !questions.length,
  };
}

/** The next meeting in a series, with optional opt-out: `drop` holds sets
 *  of ORIGINAL item indexes (as reported by carryoverPreview) that should
 *  not come forward. With no drop set, identical to the historical
 *  behaviour. */
export function nextMeetingSelective(doc, drop = null) {
  const dropQ = drop?.questions instanceof Set ? drop.questions : new Set();
  const dropA = drop?.actions instanceof Set ? drop.actions : new Set();
  return createMeeting({
    subject: doc.subject,
    people: doc.people,
    kind: doc.kind,
    duration: doc.duration,
    questions: (doc.questions ?? [])
      .map((q, index) => ({ q, index }))
      .filter(({ q, index }) => q.text.trim() && !q.done && !dropQ.has(index))
      .map(({ q }) => ({ ...q })),
    actions: (doc.actions ?? [])
      .map((a, index) => ({ a, index }))
      .filter(({ a, index }) => a.text.trim() && !a.done && !dropA.has(index))
      .map(({ a }) => ({ ...a })),
  });
}


/** Series-aware follow-up: the carryover pool is the whole thread's
 *  unresolved work, deduped — not just the latest meeting's. Items are
 *  copied from the newest meeting that carries them; `drop` holds sets of
 *  normalised texts the user opted out of. Identity fields come from the
 *  latest dated meeting. */
export function seriesCarryoverPool(seriesMeetings, today = new Date().toISOString().slice(0, 10)) {
  const digest = seriesDigest(seriesMeetings, today);
  return {
    actions: digest.openActions.map((a) => ({ ...a, key: normKey(a.text) })),
    questions: digest.openQuestions.map((q) => ({ ...q, key: normKey(q.text) })),
    empty: !digest.openActions.length && !digest.openQuestions.length,
    decisionsRecap: digest.decisionLog.length ? digest.decisionLog[digest.decisionLog.length - 1].decisions : "",
  };
}

function normKey(t) {
  return String(t ?? "").toLowerCase().replace(/\s+/g, " ").trim();
}

export function nextInSeries(seriesMeetings, drop = null) {
  const ms = [...(seriesMeetings ?? [])].sort((a, b) => (a.meetingAt || "").localeCompare(b.meetingAt || ""));
  if (!ms.length) return null;
  const latest = ms.filter((m) => m.meetingAt).pop() ?? ms[ms.length - 1];
  const pool = seriesCarryoverPool(ms);
  const dropQ = drop?.questions instanceof Set ? drop.questions : new Set();
  const dropA = drop?.actions instanceof Set ? drop.actions : new Set();
  // copy from the newest meeting carrying each item so owner/due survive
  const findLatest = (kind, key) => {
    for (let i = ms.length - 1; i >= 0; i -= 1) {
      const hit = (ms[i][kind] ?? []).find((it) => normKey(it.text) === key && it.text.trim() && !it.done);
      if (hit) return hit;
    }
    return null;
  };
  return createMeeting({
    subject: latest.subject,
    people: latest.people,
    kind: latest.kind,
    duration: latest.duration,
    questions: pool.questions
      .filter((q) => !dropQ.has(q.key))
      .map((q) => ({ ...(findLatest("questions", q.key) ?? { text: q.text, done: false }) })),
    actions: pool.actions
      .filter((a) => !dropA.has(a.key))
      .map((a) => ({ ...(findLatest("actions", a.key) ?? { text: a.text, owner: a.owner ?? "", due: a.due ?? "", done: false }) })),
  });
}

function normalizeWhitespace(s) {
  return String(s ?? "").replace(/\s+/g, " ");
}

/** Series-scoped deterministic answers — same discipline as askMeeting
 *  (no model, no network, explicit refusals) but across every meeting in
 *  the thread. Answers always state their scope. Returns null when the
 *  question isn't series-shaped, so callers can fall back to per-meeting
 *  askMeeting. */
export function askSeries(seriesMeetings, question, today = new Date().toISOString().slice(0, 10)) {
  const q = normalizeWhitespace(question).toLowerCase().replace(/[?.!]+$/, "");
  const ms = seriesMeetings ?? [];
  if (!ms.length) return null;
  const subject = ms[ms.length - 1]?.subject?.trim() || "this series";
  const digest = seriesDigest(ms, today);
  const scope = `Across ${digest.counts.total} meeting${digest.counts.total === 1 ? "" : "s"} with ${subject}:`;
  const dateOf = (m) => (m ? m.slice(0, 10) : "undated");

  if (/what did we decide|decisions?|agreed/.test(q)) {
    if (!digest.decisionLog.length) return `${scope}\nNo decisions recorded in any meeting yet.`;
    return [
      scope,
      ...digest.decisionLog.map((d) => `${dateOf(d.meetingAt)} — ${d.decisions}`),
    ].join("\n\n");
  }
  if (/\b(?:outstanding|open items?|follow.?ups?|actions?|owe|pending)\b/.test(q)) {
    const parts = [];
    if (digest.openActions.length) {
      parts.push(
        "Open actions:\n" +
          digest.openActions
            .map((a) => {
              const bits = [`- ${a.text} (from ${dateOf(a.meetingAt)})`];
              if (a.owner) bits.push(`owner: ${a.owner}`);
              if (a.due) bits.push(`due: ${a.due}${a.overdueDays ? ` — ${a.overdueDays}d overdue` : ""}`);
              return bits.join(" — ");
            })
            .join("\n"),
      );
    }
    if (digest.openQuestions.length) {
      parts.push(
        "Unanswered questions:\n" +
          digest.openQuestions.map((x) => `- ${x.text} (from ${dateOf(x.meetingAt)})`).join("\n"),
      );
    }
    if (!parts.length) return `${scope}\nNothing outstanding — no open actions or unanswered questions.`;
    return `${scope}\n${parts.join("\n\n")}`;
  }
  if (/last (meet|time|conversation)|when did we|previous meeting|since (we|our) last/.test(q)) {
    const held = ms.filter((m) => m.meetingAt && m.meetingAt < today);
    if (!held.length) return `${scope}\nNo past meetings on record.`;
    const last = held[held.length - 1];
    const bits = [`Last meeting: ${dateOf(last.meetingAt)}`];
    if (last.decisions?.trim()) bits.push(`Decided then: ${last.decisions.trim()}`);
    const open = digest.openActions.filter((a) => a.meetingId === last.id);
    if (open.length) bits.push(`Still open from it: ${open.map((a) => a.text).join("; ")}`);
    return `${scope}\n${bits.join("\n")}`;
  }
  return null;
}
