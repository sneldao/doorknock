import type { BriefRequest, MeetingKind } from "./types";

// Natural-language intake — inherited from Winterhack's intake parser.
// Explicit cues only (meeting/call/discussion/chat with, meeting <name>,
// brief me on, research): arbitrary prose never becomes a subject, and a
// date/time is never invented — ambiguous or incomplete clocks are omitted.

const WEEKDAYS: Record<string, number> = {
  sunday: 0,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6,
};

const DAY_RE =
  /\b(today|tomorrow|next\s+(sunday|monday|tuesday|wednesday|thursday|friday|saturday)|(\d{4})-(\d{1,2})-(\d{1,2}))\b/i;

const KIND_CUES: [RegExp, MeetingKind][] = [
  [/\bbizdev\b|\bbusiness development\b/i, "bizdev"],
  [/\bpartnership\b/i, "partnership"],
  [/\binvestors?\b/i, "investor"],
  [/\bsales\b/i, "sales"],
  [/\bgeneral\b/i, "general"],
];

// Explicit timezone tokens make a clock unsupported rather than local.
const TZ_RE =
  /^\s*(?:utc|gmt|z|[ecmpakhb][sd]t|ist|jst|cet|cest|aest|[ecmp]t|[+-]\d{2}:?\d{2})\b/i;

// First index where the captured subject stops: a day/date/time cue, a
// notes cue, a goal phrase ("to …", "for …"), or punctuation that cannot be
// internal to a name. A bare "." is never a boundary — "Dr. Jane Lee" and
// "Example.com" keep their dots; trailing dots are stripped afterwards.
const CUT_RE =
  /\b(?:on\s+)?(?:today|tomorrow|next|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b|\bon\s+\d|\b(?:at\s+)?\d{1,2}:\d{2}|\bat\s+(?:\d|noon\b)|\bto\s|\bfor\s|\bnotes?\b|\bprepare\b|\bplease\b|[,;!?]/i;

interface Day {
  y: number;
  m: number;
  d: number;
}
interface Clock {
  h: number;
  min: number;
}

function validDay(y: number, m: number, d: number): Day | undefined {
  // Roundtrip through the local calendar so rollovers like 2027-13-40 fail.
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d
    ? { y, m, d }
    : undefined;
}

function parseDay(text: string, now: Date): Day | undefined {
  const m = text.match(DAY_RE);
  if (!m) return undefined;
  if (m[3]) return validDay(+m[3], +m[4], +m[5]);
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const tok = m[1].toLowerCase();
  if (tok === "today") return { y: base.getFullYear(), m: base.getMonth() + 1, d: base.getDate() };
  if (tok === "tomorrow") base.setDate(base.getDate() + 1);
  else {
    const wd = WEEKDAYS[m[2].toLowerCase()];
    if (wd === undefined) return undefined;
    base.setDate(base.getDate() + (((wd - base.getDay() + 7) % 7) || 7)); // strictly upcoming
  }
  return { y: base.getFullYear(), m: base.getMonth() + 1, d: base.getDate() };
}

function parseClock(text: string): Clock | undefined {
  const noon = text.match(/\bat\s+noon\b/i);
  const hm = text.match(/\b(?:at\s+)?(\d{1,2}):(\d{2})\s*(am|pm)?\b/i);
  // Bare 12h clock; (?<!:) keeps the minutes of a prior HH:mm from
  // re-matching as an hour ("9:30am" must read 9:30, never 30).
  const h12 = hm ? null : text.match(/\b(?<!:)(?:at\s+)?(\d{1,2})\s*(am|pm)\b/i);
  const m = hm ?? h12 ?? noon;
  if (!m) return undefined;
  if (TZ_RE.test(text.slice(m.index! + m[0].length))) return undefined;
  if (noon && m === noon) return { h: 12, min: 0 };
  const h = +m[1];
  const min = hm ? +m[2] : 0;
  const ap = (hm ? m[3] : m[2])?.toLowerCase();
  if (min > 59) return undefined;
  if (ap) {
    if (h < 1 || h > 12) return undefined;
    return { h: h % 12 + (ap === "pm" ? 12 : 0), min };
  }
  if (h > 23) return undefined;
  return { h, min };
}

function cutSubject(raw: string): string | undefined {
  const i = raw.search(CUT_RE);
  const s = (i < 0 ? raw : raw.slice(0, i)).replace(/^[.,;!?\s]+|[.,;!?\s]+$/g, "");
  return s.length >= 2 ? s : undefined;
}

function parseSubject(text: string): string | undefined {
  const cues = [
    /\b(?:meeting|meet|call|discussion|chat)\s+with\s+(.+)$/i,
    /\bbrief(?:ing)?\s+me\s+on\s+(.+)$/i,
    /\bresearch\s+(.+)$/i,
    /\bmeeting\s+(?!with\b)(.+)$/i,
  ];
  for (const re of cues) {
    const m = text.match(re);
    if (m) {
      const s = cutSubject(m[1]);
      if (s) return s;
    }
  }
  return undefined;
}

export function parseMeeting(text: string, now = new Date()): Partial<BriefRequest> {
  const input = text.trim().replace(/\s+/g, " ");
  const out: Partial<BriefRequest> = {};

  // Notes come out first: the labeled/goal text must not leak into day,
  // time, kind or subject parsing. "to meet …" is the meeting cue itself,
  // not a goal.
  let notes: string | undefined;
  let body = input;
  const labeled = input.match(/\bnotes?\s*:\s*(.+?)\s*[.!?]*$/i);
  if (labeled) {
    notes = labeled[1].replace(/[.!?]+$/u, "");
    body = input.slice(0, labeled.index);
  } else {
    const goal = input.match(/\bto\s+(?!meet\b|be\b|have\b)(\S(?:.*\S)?)\s*[.!?]*$/i);
    if (goal) {
      notes = `to ${goal[1].replace(/[.!?]+$/u, "")}`;
      body = input.slice(0, goal.index);
    }
  }

  const subject = parseSubject(body);
  if (subject) out.subject = subject;
  for (const [re, kind] of KIND_CUES) {
    if (re.test(body)) {
      out.kind = kind;
      break;
    }
  }

  const day = parseDay(body, now);
  const time = parseClock(body);
  if (day && time) {
    // Format straight from the validated parts — no Date roundtrip, so DST
    // boundaries can't shift the local wall-clock reading.
    const p = (n: number) => String(n).padStart(2, "0");
    out.meetingAt = `${day.y}-${p(day.m)}-${p(day.d)}T${p(time.h)}:${p(time.min)}`;
  }
  if (notes) out.notes = notes;
  return out;
}
