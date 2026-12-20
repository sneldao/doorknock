"use client";

import { useState } from "react";
import { parseMeeting } from "@/lib/intake";
import type { BriefRequest } from "@/lib/types";

const EXAMPLE =
  "I have a partnership meeting with Stripe tomorrow at 10am to discuss a pilot.";

const MAX_SUBJECT = 120;

/**
 * Natural-language intake strip above the manual fields. Parses on click
 * only — it fills the editable fields below and never submits.
 */
export function MeetingIntake({
  onApply,
}: {
  onApply: (draft: Partial<BriefRequest>) => void;
}) {
  const [text, setText] = useState("");
  const [announcement, setAnnouncement] = useState("");

  function fill(value: string) {
    const draft = parseMeeting(value);
    if (draft.subject && draft.subject.length > MAX_SUBJECT) {
      setAnnouncement(`That name is over ${MAX_SUBJECT} characters — shorten it and try again.`);
      return;
    }
    if (!draft.subject && !draft.meetingAt) {
      // Nothing usable parsed — don't erase whatever is already in the
      // manual fields.
      setAnnouncement(
        "Couldn't read a meeting cue — try “meeting with …”, “brief me on …” or “research …” with a day and time.",
      );
      return;
    }
    const filled = [
      draft.subject ? "subject" : null,
      draft.meetingAt ? "time" : null,
      draft.kind ? "type" : null,
      draft.notes ? "notes" : null,
    ].filter(Boolean);
    const missing = [
      draft.subject ? null : "subject",
      draft.meetingAt ? null : "time",
    ].filter(Boolean);
    setAnnouncement(
      `Filled ${filled.join(", ")}` +
        (missing.length ? `. Check the fields below — still missing ${missing.join(" and ")}` : "."),
    );
    onApply(draft);
  }

  return (
    <div className="sm:col-span-2 border border-[var(--color-rule)] bg-[var(--color-paper-deep)] px-4 py-3">
      <label>
        <span className="mono-label">Describe the meeting</span>
        <textarea
          className="field mt-2 bg-[var(--color-paper)]"
          rows={2}
          maxLength={600}
          placeholder={EXAMPLE}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setAnnouncement("");
          }}
        />
      </label>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
        <button
          type="button"
          className="knock !min-h-9 !px-4 !py-2 !text-[11px]"
          onClick={() => fill(text)}
        >
          Fill details
        </button>
        <button
          type="button"
          className="!min-h-9 font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--color-ink-soft)] underline decoration-dotted underline-offset-4"
          onClick={() => {
            setText(EXAMPLE);
            fill(EXAMPLE);
          }}
        >
          Use example
        </button>
        <span className="font-mono text-[11px] text-[var(--color-ink-soft)]">
          Filling replaces the fields below — edit them after.
        </span>
      </div>
      <p className="mt-2 font-mono text-[11px] text-[var(--color-ink-soft)]" role="status">
        {announcement}
      </p>
    </div>
  );
}
