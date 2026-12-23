// Node tests for bundle/ics.js — no DOM, no host, no paid calls.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { parseIcs, parseIcsDate, icsToMeetings, exportIcs, parseInviteText } from "../bundle/ics.js";
import { createMeeting } from "../bundle/meeting.js";

const GOOGLE_EXPORT = `BEGIN:VCALENDAR
PRODID:-//Google Inc//Google Calendar 70.9054//EN
VERSION:2.0
CALSCALE:GREGORIAN
BEGIN:VEVENT
DTSTART;TZID=America/Los_Angeles:20261224T100000
DTEND;TZID=America/Los_Angeles:20261224T103000
RRULE:FREQ=WEEKLY;INTERVAL=2;COUNT=8
DTSTAMP:20261223T120000Z
UID:abc123@google.com
ATTENDEE;CN=Priya Sharma:mailto:priya@stripe.example
ATTENDEE;CN=:mailto:ops@stripe.example
ORGANIZER;CN=Rao Merchant:mailto:rao@acme.example
CREATED:20261220T100000Z
DESCRIPTION:Quarterly partnership review.\\nBring the pilot metrics.
LAST-MODIFIED:20261221T100000Z
LOCATION:https://meet.google.com/abc-defg-hij
SEQUENCE:0
STATUS:CONFIRMED
SUMMARY:Stripe partnership review
BEGIN:VALARM
ACTION:DISPLAY
DESCRIPTION:This is an event reminder
TRIGGER:-PT10M
END:VALARM
END:VEVENT
BEGIN:VEVENT
DTSTART:20261229T150000Z
DTEND:20261229T160000Z
DTSTAMP:20261223T120000Z
UID:def456@google.com
SUMMARY:Acme pricing call
DESCRIPTION:Continuation line folds here
END:VEVENT
END:VCALENDAR`;

describe("parseIcs — real-world shapes", () => {
  const { events, errors } = parseIcs(GOOGLE_EXPORT);

  test("parses both events, skips VALARM noise, no errors", () => {
    assert.equal(events.length, 2);
    assert.equal(errors.length, 0);
  });
  test("TZID wall time preserved as written (own-calendar dominant case)", () => {
    assert.equal(events[0].start, "2026-12-24T10:00");
    assert.equal(events[0].end, "2026-12-24T10:30");
  });
  test("UTC times convert to local wall time exactly", () => {
    // exact conversion — compare against a Date computation, tz-independent
    const utc = new Date(Date.UTC(2026, 11, 29, 15, 0));
    const pad = (n) => String(n).padStart(2, "0");
    const expected = `${utc.getFullYear()}-${pad(utc.getMonth() + 1)}-${pad(utc.getDate())}T${pad(utc.getHours())}:${pad(utc.getMinutes())}`;
    assert.equal(events[1].start, expected);
  });
  test("attendees carry CN names and emails; organizer extracted", () => {
    assert.deepEqual(events[0].attendees, [
      { name: "Priya Sharma", email: "priya@stripe.example" },
      { name: "", email: "ops@stripe.example" },
    ]);
    assert.equal(events[0].organizer, "Rao Merchant");
  });
  test("recurrence parsed as a series hint, not expanded", () => {
    assert.deepEqual(events[0].recurrence, {
      freq: "WEEKLY", interval: 2, count: 8, until: null, byday: null,
      raw: "FREQ=WEEKLY;INTERVAL=2;COUNT=8",
    });
    assert.equal(events[1].recurrence, null);
  });
  test("escaped text unescaped; location captured", () => {
    assert.equal(events[0].description, "Quarterly partnership review.\nBring the pilot metrics.");
    assert.equal(events[0].location, "https://meet.google.com/abc-defg-hij");
  });
});

describe("parseIcs — edge cases", () => {
  test("folded continuation lines rejoin", () => {
    const ics = `BEGIN:VCALENDAR\nBEGIN:VEVENT\nDTSTART:20261224T100000\nSUMMARY:Long ti\n tle that folded\nEND:VEVENT\nEND:VCALENDAR`;
    assert.equal(parseIcs(ics).events[0].summary, "Long title that folded");
  });
  test("all-day events default to 09:00 with the allDay flag", () => {
    const ics = `BEGIN:VCALENDAR\nBEGIN:VEVENT\nDTSTART;VALUE=DATE:20261224\nSUMMARY:Conference\nEND:VEVENT\nEND:VCALENDAR`;
    const ev = parseIcs(ics).events[0];
    assert.equal(ev.start, "2026-12-24T09:00");
    assert.equal(ev.allDay, true);
  });
  test("events missing summary or start are skipped with honest errors", () => {
    const ics = `BEGIN:VCALENDAR\nBEGIN:VEVENT\nSUMMARY:No time\nEND:VEVENT\nBEGIN:VEVENT\nDTSTART:20261224T100000\nEND:VEVENT\nEND:VCALENDAR`;
    const { events, errors } = parseIcs(ics);
    assert.equal(events.length, 0);
    assert.equal(errors.length, 2);
    assert.match(errors[0], /start time/);
    assert.match(errors[1], /title/);
  });
  test("CRLF and CR-only line endings both parse", () => {
    const base = `BEGIN:VCALENDAR\nBEGIN:VEVENT\nDTSTART:20261224T100000\nSUMMARY:X\nEND:VEVENT\nEND:VCALENDAR`;
    assert.equal(parseIcs(base.replace(/\n/g, "\r\n")).events.length, 1);
    assert.equal(parseIcs(base.replace(/\n/g, "\r")).events.length, 1);
  });
  test("garbage input never throws", () => {
    assert.deepEqual(parseIcs("").events, []);
    assert.deepEqual(parseIcs("not a calendar at all").events, []);
  });
});

describe("icsToMeetings", () => {
  const { events } = parseIcs(GOOGLE_EXPORT);
  const drafts = icsToMeetings(events);

  test("duration derived from start/end; people dedup organizer+attendees", () => {
    assert.equal(drafts[0].draft.duration, 30);
    assert.match(drafts[0].draft.people, /Rao Merchant/);
    assert.match(drafts[0].draft.people, /Priya Sharma \(priya@stripe\.example\)/);
    assert.match(drafts[0].draft.people, /ops@stripe\.example/);
  });
  test("recurring events carry the series hint in notes", () => {
    assert.equal(drafts[0].recurring, true);
    assert.match(drafts[0].draft.notes, /Repeats every 2 weeks/);
    assert.match(drafts[0].draft.notes, /group into one series/);
    assert.equal(drafts[1].recurring, false);
  });
  test("description and location fold into notes; drafts are unsaved meetings", () => {
    assert.match(drafts[0].draft.notes, /Quarterly partnership review/);
    assert.match(drafts[0].draft.notes, /Location: https:\/\/meet\.google\.com/);
    assert.equal(drafts[0].draft.v, 1);
    assert.equal(drafts[0].draft.kind, "general");
  });
});

describe("exportIcs — the way out", () => {
  const doc = createMeeting({
    id: "mtg1",
    subject: "Stripe partnership, Q1 review",
    meetingAt: "2026-12-24T10:00",
    duration: 45,
    objective: "Agree the pilot; scope, owners",
    people: "Priya (BD)",
    agenda: [
      { text: "Context", minutes: 15 },
      { text: "Next steps", minutes: 30 },
    ],
  });
  const stamp = new Date(Date.UTC(2026, 11, 23, 12, 0, 0));
  const out = exportIcs(doc, stamp);

  test("produces a parseable round trip", () => {
    assert.ok(out);
    const back = parseIcs(out);
    assert.equal(back.errors.length, 0);
    assert.equal(back.events.length, 1);
    assert.equal(back.events[0].summary, "Stripe partnership, Q1 review");
    assert.equal(back.events[0].start, "2026-12-24T10:00");
  });
  test("escapes commas and semicolons in text fields", () => {
    assert.match(out, /SUMMARY:Stripe partnership\\, Q1 review/);
    const back = parseIcs(out);
    assert.match(back.events[0].description, /Agree the pilot; scope, owners/);
  });
  test("CRLF line endings; long lines fold", () => {
    assert.ok(out.includes("\r\n"));
    for (const line of out.split("\r\n")) assert.ok(line.length <= 75, `unfolded long line: ${line.slice(0, 40)}`);
  });
  test("duration drives DTEND; uid stable", () => {
    assert.match(out, /DTEND:20261224T104500/);
    assert.match(out, /UID:mtg1@doorknock/);
  });
  test("missing time or subject returns null rather than a broken file", () => {
    assert.equal(exportIcs(createMeeting({ subject: "X" }), stamp), null);
    assert.equal(exportIcs(createMeeting({ meetingAt: "2026-12-24T10:00" }), stamp), null);
  });
});

describe("parseInviteText", () => {
  test("google-shaped invite extracts labelled fields", () => {
    const text = `Stripe partnership review
When: 2026-12-24 10:00 – 10:30 Pacific Time
Where: https://meet.google.com/abc-defg-hij
Who: priya@stripe.example, rao@acme.example`;
    const out = parseInviteText(text);
    assert.equal(out.subject, "Stripe partnership review");
    assert.equal(out.meetingAt, "2026-12-24T10:00");
    assert.match(out.people, /priya@stripe\.example/);
  });
  test("unreadable times stay blank and are noted, never guessed", () => {
    const text = `Subject: Acme sync\nWhen: next Tuesday morning sometime\nWho: team@acme.example`;
    const out = parseInviteText(text);
    assert.equal(out.meetingAt, "");
    assert.match(out.notes, /set the date\/time above/);
  });
  test("content-free text returns null rather than a hollow draft", () => {
    assert.equal(parseInviteText(""), null);
    assert.equal(parseInviteText("when: \nwhere:\n"), null);
  });
});
