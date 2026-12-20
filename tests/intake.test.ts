import { describe, expect, test } from "bun:test";
import { parseMeeting } from "@/lib/intake";

// Fixed local "now" near a year boundary: Thursday 2026-12-31 09:00.
const NOW = new Date(2026, 11, 31, 9, 0, 0);

describe("parseMeeting", () => {
  test("partnership meeting with Stripe tomorrow at 10am", () => {
    const r = parseMeeting("I have a partnership meeting with Stripe tomorrow at 10am. Prepare me.", NOW);
    expect(r).toEqual({ subject: "Stripe", kind: "partnership", meetingAt: "2027-01-01T10:00" });
  });

  test("meeting a person next Friday for a sales call", () => {
    const r = parseMeeting("I'm meeting Dario Amodei next Friday at 2pm for a sales call", NOW);
    expect(r).toEqual({ subject: "Dario Amodei", kind: "sales", meetingAt: "2027-01-01T14:00" });
  });

  test("brief me on OpenAI today at 14:30", () => {
    const r = parseMeeting("Brief me on OpenAI today at 14:30", NOW);
    expect(r).toEqual({ subject: "OpenAI", meetingAt: "2026-12-31T14:30" });
  });

  test("sales call with trailing goal becomes notes", () => {
    const r = parseMeeting("Sales call with Acme Inc tomorrow at 9:30 am to discuss a pilot", NOW);
    expect(r).toEqual({
      subject: "Acme Inc",
      kind: "sales",
      meetingAt: "2027-01-01T09:30",
      notes: "to discuss a pilot",
    });
  });

  test("a weekday preposition is not part of the meeting subject", () => {
    const r = parseMeeting("Meeting with Acme on Friday at 10am to review pilot metrics", NOW);
    expect(r.subject).toBe("Acme");
    expect(r.meetingAt).toBeUndefined();
    expect(parseMeeting("Meeting with Acme on next Friday at 10am", NOW).meetingAt).toBe("2027-01-01T10:00");
    expect(parseMeeting("Meeting with On Track tomorrow at 10am", NOW).subject).toBe("On Track");
  });
  test("ISO date at noon", () => {
    const r = parseMeeting("Meeting with Signal on 2027-01-02 at noon", NOW);
    expect(r).toEqual({ subject: "Signal", meetingAt: "2027-01-02T12:00" });
  });

  test("next weekday is strictly upcoming (same weekday +7)", () => {
    const friday = new Date(2027, 0, 1, 9, 0, 0); // Friday 2027-01-01
    const r = parseMeeting("I'm meeting Dario Amodei next Friday at 2pm for a sales call", friday);
    expect(r.meetingAt).toBe("2027-01-08T14:00");
  });

  test("12am and 12pm boundaries", () => {
    expect(parseMeeting("Meeting with Acme tomorrow at 12am", NOW).meetingAt).toBe("2027-01-01T00:00");
    expect(parseMeeting("Meeting with Acme tomorrow at 12pm", NOW).meetingAt).toBe("2027-01-01T12:00");
    expect(parseMeeting("Meeting with Acme tomorrow at 12:15 pm", NOW).meetingAt).toBe("2027-01-01T12:15");
  });

  test("research cue", () => {
    const r = parseMeeting("research Anthropic", NOW);
    expect(r.subject).toBe("Anthropic");
    expect(r.meetingAt).toBeUndefined();
  });

  test("labeled notes are captured, not the whole prompt", () => {
    const r = parseMeeting("Meeting with Acme tomorrow at 10am. Notes: bring the deck", NOW);
    expect(r.subject).toBe("Acme");
    expect(r.notes).toBe("bring the deck");
  });

  test("unrecognized prose yields nothing", () => {
    expect(parseMeeting("just some random words about nothing", NOW)).toEqual({});
  });

  test("day without time does not invent a clock", () => {
    const r = parseMeeting("Meeting with Stripe tomorrow", NOW);
    expect(r.subject).toBe("Stripe");
    expect(r.meetingAt).toBeUndefined();
  });

  test("time without day does not default to today", () => {
    const r = parseMeeting("Brief me on OpenAI at 14:30", NOW);
    expect(r.subject).toBe("OpenAI");
    expect(r.meetingAt).toBeUndefined();
  });

  test("ambiguous bare clock is not guessed", () => {
    const r = parseMeeting("Meeting with Stripe tomorrow at 3", NOW);
    expect(r.subject).toBe("Stripe");
    expect(r.meetingAt).toBeUndefined();
  });

  test("invalid ISO date is omitted", () => {
    const r = parseMeeting("Meeting with Acme on 2027-13-40 at 10am", NOW);
    expect(r.subject).toBe("Acme");
    expect(r.meetingAt).toBeUndefined();
  });

  test("rollover times are omitted", () => {
    expect(parseMeeting("Meeting with Acme tomorrow at 25:00", NOW).meetingAt).toBeUndefined();
    expect(parseMeeting("Meeting with Acme tomorrow at 10:75", NOW).meetingAt).toBeUndefined();
    expect(parseMeeting("Meeting with Acme tomorrow at 13pm", NOW).meetingAt).toBeUndefined();
  });

  test("explicit timezone is unsupported", () => {
    const r = parseMeeting("Meeting with Acme tomorrow at 10am PST", NOW);
    expect(r.meetingAt).toBeUndefined();
  });

  test("bare PT/ET/CT zones are unsupported too", () => {
    expect(parseMeeting("Meeting with Acme tomorrow at 10am PT", NOW).meetingAt).toBeUndefined();
    expect(parseMeeting("Meeting with Acme tomorrow at 10am ET", NOW).meetingAt).toBeUndefined();
  });

  test("internal dots survive subject capture", () => {
    expect(parseMeeting("Meeting with Example.com tomorrow at 10am", NOW).subject).toBe("Example.com");
    expect(parseMeeting("I'm meeting Dr. Jane Lee tomorrow at 10am", NOW).subject).toBe("Dr. Jane Lee");
  });

  test("bare 12h clock without 'at' still parses; minutes never pose as hours", () => {
    expect(parseMeeting("Meeting with Acme tomorrow 9:30am", NOW).meetingAt).toBe("2027-01-01T09:30");
    expect(parseMeeting("Meeting with Acme tomorrow 30am", NOW).meetingAt).toBeUndefined();
  });

  test("notes never feed day, kind or subject parsing", () => {
    const r = parseMeeting("Meeting with Acme tomorrow at 10am. Notes: investor call friday", NOW);
    expect(r.meetingAt).toBe("2027-01-01T10:00");
    expect(r.kind).toBeUndefined();
    expect(r.notes).toBe("investor call friday");
  });

  test("'meet with' is a subject cue and 'to meet' is not captured as notes", () => {
    const r = parseMeeting("I'd like to meet with Stripe tomorrow at 10am", NOW);
    expect(r.subject).toBe("Stripe");
    expect(r.notes).toBeUndefined();
    expect(r.meetingAt).toBe("2027-01-01T10:00");
  });
});
