// Calendar interop — pure functions, no DOM, no host, no network. The
// platform constraint is a feature here: `external_origins: []` means no
// OAuth flow is even possible inside the bundle, so calendar connectivity
// is files and text the USER moves — zero credentials ever touch the app.
//
// Timezone honesty: floating times and TZID-tagged times are kept as the
// wall time written in the file (correct for the dominant case — an export
// of the user's own calendar in their own zone); only explicit UTC ("Z")
// values are converted, because that conversion is exact. Expanding RRULE
// recurrence into every occurrence is deliberately out of scope — the
// series hint is what matters, and same-subject events group into series
// automatically.

import { createMeeting } from "./meeting.js";

/** Unfold continuation lines per RFC 5545: a line starting with a space or
 *  tab is a continuation of the previous one. */
function unfold(text) {
  const raw = String(text ?? "").split(/\r\n|\r|\n/);
  const lines = [];
  for (const line of raw) {
    if (/^[ \t]/.test(line) && lines.length) lines[lines.length - 1] += line.slice(1);
    else lines.push(line);
  }
  return lines;
}

function parseProps(lines) {
  return lines.map((line) => {
    const colon = line.indexOf(":");
    if (colon === -1) return { name: line.toUpperCase(), params: {}, value: "" };
    const head = line.slice(0, colon);
    const semi = head.split(";");
    const name = semi[0].toUpperCase();
    const params = {};
    for (const p of semi.slice(1)) {
      const eq = p.indexOf("=");
      if (eq === -1) continue;
      params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1);
    }
    return { name, params, value: line.slice(colon + 1) };
  });
}

function unescapeText(value) {
  return String(value ?? "")
    .replace(/\\n/gi, "\n")
    .replace(/\\,/g, ",")
    .replace(/\\;/g, ";")
    .replace(/\\\\/g, "\\");
}

/** Parse an iCalendar DATE or DATE-TIME into local wall time. Returns
 *  { local: "YYYY-MM-DDTHH:mm", allDay } or null when unreadable. */
export function parseIcsDate(value, params = {}) {
  const v = String(value ?? "").trim();
  const dateOnly = /^(\d{4})(\d{2})(\d{2})$/.exec(v);
  if (dateOnly || params.VALUE === "DATE") {
    const m = dateOnly ?? /^(\d{4})(\d{2})(\d{2})T/.exec(v);
    if (!m) return null;
    return { local: `${m[1]}-${m[2]}-${m[3]}T09:00`, allDay: true };
  }
  const dt = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/.exec(v);
  if (!dt) return null;
  if (dt[7] === "Z") {
    // exact: UTC values convert to the viewer's local wall time
    const utc = new Date(Date.UTC(+dt[1], +dt[2] - 1, +dt[3], +dt[4], +dt[5], +(dt[6] ?? 0)));
    if (Number.isNaN(utc.getTime())) return null;
    const pad = (n) => String(n).padStart(2, "0");
    return {
      local: `${utc.getFullYear()}-${pad(utc.getMonth() + 1)}-${pad(utc.getDate())}T${pad(utc.getHours())}:${pad(utc.getMinutes())}`,
      allDay: false,
    };
  }
  // floating or TZID-tagged: the wall time as written (see module header)
  return { local: `${dt[1]}-${dt[2]}-${dt[3]}T${dt[4]}:${dt[5]}`, allDay: false };
}

function parseRrule(value) {
  const out = {};
  for (const part of String(value ?? "").split(";")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    out[part.slice(0, eq).toUpperCase()] = part.slice(eq + 1);
  }
  if (!out.FREQ) return null;
  return {
    freq: out.FREQ,
    interval: out.INTERVAL ? Number(out.INTERVAL) || 1 : 1,
    count: out.COUNT ? Number(out.COUNT) || null : null,
    until: out.UNTIL ?? null,
    byday: out.BYDAY ?? null,
    raw: String(value),
  };
}

/** Parse an iCalendar document into events plus a skip report. Never
 *  throws — malformed input yields partial results and honest errors. */
export function parseIcs(text) {
  const lines = unfold(text);
  const events = [];
  const errors = [];
  let current = null;
  let inAlarm = 0;
  for (const line of lines) {
    const upper = line.trim().toUpperCase();
    if (upper === "BEGIN:VALARM") { inAlarm += 1; continue; }
    if (upper === "END:VALARM") { inAlarm = Math.max(0, inAlarm - 1); continue; }
    if (inAlarm) continue;
    if (upper === "BEGIN:VEVENT") { current = []; continue; }
    if (upper === "END:VEVENT") {
      if (current) {
        const props = parseProps(current);
        const get = (name) => props.find((p) => p.name === name);
        const getAll = (name) => props.filter((p) => p.name === name);
        const start = get("DTSTART");
        const summary = unescapeText(get("SUMMARY")?.value ?? "").trim();
        if (!start || !summary) {
          errors.push(`skipped an event ${summary ? `"${summary}" ` : ""}missing ${!start ? "a start time" : "a title"}`);
        } else {
          const startParsed = parseIcsDate(start.value, start.params);
          const endProp = get("DTEND");
          const endParsed = endProp ? parseIcsDate(endProp.value, endProp.params) : null;
          const attendees = getAll("ATTENDEE").map((p) => {
            const email = p.value.replace(/^mailto:/i, "").trim();
            const cn = p.params.CN?.replace(/^"|"$/g, "").trim();
            return { name: cn || "", email };
          }).filter((a) => a.email || a.name);
          events.push({
            uid: get("UID")?.value ?? "",
            summary,
            start: startParsed?.local ?? "",
            end: endParsed?.local ?? "",
            allDay: startParsed?.allDay ?? false,
            location: unescapeText(get("LOCATION")?.value ?? "").trim(),
            description: unescapeText(get("DESCRIPTION")?.value ?? "").trim(),
            url: get("URL")?.value?.trim() ?? "",
            attendees,
            organizer: (() => {
              const o = get("ORGANIZER");
              if (!o) return "";
              return o.params.CN?.replace(/^"|"$/g, "").trim() || o.value.replace(/^mailto:/i, "").trim();
            })(),
            recurrence: (() => { const r = get("RRULE"); return r ? parseRrule(r.value) : null; })(),
          });
          if (!startParsed) errors.push(`"${summary}": start time was unreadable — date left blank`);
        }
        current = null;
      }
      continue;
    }
    if (current) current.push(line);
  }
  return { events, errors };
}

/** Map parsed events to UNSAVED meeting drafts. Import never writes —
 *  every draft is reviewed on the desk before anything is stored. People
 *  come from attendees (organizer first when present); the description,
 *  location and url fold into notes; recurring events get a series hint
 *  line because same-subject meetings group automatically. */
export function icsToMeetings(events) {
  return (events ?? []).map((ev) => {
    const durationMinutes = (() => {
      if (!ev.start || !ev.end) return 30;
      const a = new Date(ev.start);
      const b = new Date(ev.end);
      if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return 30;
      const mins = Math.round((b - a) / 60000);
      return Math.min(480, Math.max(5, mins || 30));
    })();
    const people = [
      ...(ev.organizer ? [ev.organizer] : []),
      ...ev.attendees.map((a) => (a.name ? `${a.name} (${a.email})` : a.email).trim()),
    ]
      .filter(Boolean)
      .filter((v, i, arr) => arr.indexOf(v) === i)
      .join(", ");
    const noteParts = [];
    if (ev.description) noteParts.push(ev.description);
    if (ev.location) noteParts.push(`Location: ${ev.location}`);
    if (ev.url) noteParts.push(`Link: ${ev.url}`);
    if (ev.recurrence) {
      const units = { daily: "day", weekly: "week", monthly: "month", yearly: "year", hourly: "hour" };
      const unit = units[ev.recurrence.freq.toLowerCase()] ?? ev.recurrence.freq.toLowerCase();
      const every = ev.recurrence.interval > 1
        ? `every ${ev.recurrence.interval} ${unit}s`
        : `every ${unit}`;
      noteParts.push(`Repeats ${every} in the calendar — meetings on the same subject group into one series here.`);
    }
    if (ev.allDay) noteParts.push("All-day calendar event — time defaulted to 09:00; adjust as needed.");
    const draft = createMeeting({
      subject: ev.summary.slice(0, 120),
      meetingAt: ev.start,
      kind: "general",
      people,
      duration: durationMinutes,
      notes: noteParts.join("\n\n"),
    });
    // The calendar's own stable identity — additive, schema-compatible, and
    // the basis for re-import merge: the same event re-exported later must
    // update this meeting, not duplicate it.
    if (ev.uid) draft.icsUid = ev.uid;
    return {
      draft,
      uid: ev.uid ?? "",
      recurring: !!ev.recurrence,
      allDay: ev.allDay,
    };
  });
}

// ---------- export: the way out ----------

function escapeIcs(value) {
  return String(value ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

/** Fold content lines at 75 octets per RFC 5545 — continuation lines begin
 *  with a single space. (ASCII-safe approximation: folds on characters,
 *  which is conservative for the ASCII-dominant content meetings hold.) */
function foldLine(line) {
  if (line.length <= 75) return [line];
  const out = [];
  let rest = line;
  while (rest.length > 75) {
    out.push(rest.slice(0, 75));
    rest = ` ${rest.slice(75)}`;
  }
  out.push(rest);
  return out;
}

function icsDateTimeLocal(local) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(local ?? "");
  return m ? `${m[1]}${m[2]}${m[3]}T${m[4]}${m[5]}00` : null;
}

/** A meeting as an importable .ics — the reverse path: work prepared here
 *  can live in the calendar it came from. Returns null when the meeting
 *  has no usable subject or time. */
export function exportIcs(doc, stamp = new Date()) {
  const start = icsDateTimeLocal(doc?.meetingAt);
  if (!start || !doc?.subject?.trim()) return null;
  const pad = (n) => String(n).padStart(2, "0");
  const dtstamp = `${stamp.getUTCFullYear()}${pad(stamp.getUTCMonth() + 1)}${pad(stamp.getUTCDate())}T${pad(stamp.getUTCHours())}${pad(stamp.getUTCMinutes())}${pad(stamp.getUTCSeconds())}Z`;
  const endDate = new Date(new Date(doc.meetingAt).getTime() + (doc.duration || 30) * 60000);
  const end = Number.isNaN(endDate.getTime()) ? null : icsDateTimeLocal(
    `${endDate.getFullYear()}-${pad(endDate.getMonth() + 1)}-${pad(endDate.getDate())}T${pad(endDate.getHours())}:${pad(endDate.getMinutes())}`,
  );
  const descParts = [];
  if (doc.objective?.trim()) descParts.push(`Objective: ${doc.objective.trim()}`);
  const agenda = (doc.agenda ?? []).filter((a) => a.text.trim());
  if (agenda.length) descParts.push(`Agenda: ${agenda.map((a) => a.text.trim()).join(" → ")}`);
  descParts.push("Prepared with Doorknock.");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//doorknock//meeting workspace//EN",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:${doc.id}@doorknock`,
    `DTSTAMP:${dtstamp}`,
    `DTSTART:${start}`,
    ...(end ? [`DTEND:${end}`] : []),
    `SUMMARY:${escapeIcs(doc.subject.trim())}`,
    `DESCRIPTION:${escapeIcs(descParts.join("\n"))}`,
    ...(doc.people?.trim() ? [`X-DOORKNOCK-PEOPLE:${escapeIcs(doc.people.trim())}`] : []),
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.flatMap(foldLine).join("\r\n") + "\r\n";
}

// ---------- structured invite text ----------

/** Heuristic extraction from a pasted calendar-invite email — the common
 *  Google/Outlook shapes carry labelled lines ("When:", "Where:", "Who:").
 *  Everything is a draft prefill the user reviews; unparsed detail lands
 *  in notes rather than being dropped. Never throws, never guesses a date
 *  it cannot read — an unreadable time stays blank. */
export function parseInviteText(text) {
  const lines = String(text ?? "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return null;
  const grab = (...labels) => {
    for (const label of labels) {
      const re = new RegExp(`^${label}\\s*[:：]\\s*(.+)$`, "i");
      const hit = lines.find((l) => re.test(l));
      if (hit) return hit.match(re)[1].trim();
    }
    return "";
  };
  const subject =
    grab("subject", "title", "meeting", "event") ||
    lines.find((l) => l.length > 4 && l.length <= 120 && !/@/.test(l) && !/^(when|where|who|from|to|dear|hi|hello)\b/i.test(l)) ||
    "";
  const when = grab("when", "time", "date", "starts");
  const where = grab("where", "location", "place", "join", "link");
  const who = grab("who", "with", "attendees", "guests", "organizer", "organiser", "from");
  const emails = [...new Set((String(text).match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) ?? []))].slice(0, 12);
  // conservative ISO-ish extraction only — anything fuzzier stays in notes
  // for the user to set themselves.
  let meetingAt = "";
  const isoish = /(\d{4}-\d{2}-\d{2})[T ](\d{1,2}):(\d{2})/.exec(when);
  if (isoish) meetingAt = `${isoish[1]}T${isoish[2].padStart(2, "0")}:${isoish[3]}`;
  const people = [who, ...emails].filter(Boolean).join(", ").replace(/,\s*,/g, ",").slice(0, 300);
  const noteParts = [];
  if (when && !meetingAt) noteParts.push(`Invite said: "${when}" — set the date/time above.`);
  if (where) noteParts.push(`Location: ${where}`);
  if (!who && emails.length) noteParts.push("");
  noteParts.push("— pasted invite —", lines.slice(0, 40).join("\n"));
  if (!subject && !when && !who) return null;
  return { subject: subject.slice(0, 120), meetingAt, people, notes: noteParts.join("\n").trim() };
}
