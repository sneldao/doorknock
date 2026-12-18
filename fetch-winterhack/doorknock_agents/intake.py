import json
import re

MEETING_KINDS = {"sales", "partnership", "investor", "bizdev", "general"}
TIME_MARKERS = (
    "tomorrow", "today", "tonight", "next week", "next monday", "next tuesday",
    "next wednesday", "next thursday", "next friday", "this afternoon", "this morning",
    "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday",
)


def _clean_subject(value: str) -> str:
    value = re.sub(r"\s+", " ", value).strip(" .,!?:;'\"")
    value = re.sub(r"^(?:a|an|the)\s+", "", value, flags=re.I)
    # Remove trailing meeting-time language accidentally captured with the subject.
    markers = "|".join(re.escape(m) for m in TIME_MARKERS)
    value = re.sub(rf"\s+(?:{markers})\b.*$", "", value, flags=re.I).strip(" .,!?:;'\"")
    value = re.sub(r"\s+at\s+\d{1,2}(:\d{2})?\s*(am|pm)?.*$", "", value, flags=re.I).strip(" .,!?:;'\"")
    return value[:120]


def extract_meeting_request(text: str) -> dict:
    original = " ".join(text.split())
    lower = original.lower()

    kind = "general"
    if "partnership" in lower or "partner meeting" in lower:
        kind = "partnership"
    elif "sales" in lower or "selling" in lower:
        kind = "sales"
    elif "investor" in lower or "funding" in lower or "vc" in lower:
        kind = "investor"
    elif "bizdev" in lower or "business development" in lower or "bd meeting" in lower:
        kind = "bizdev"

    subject = ""
    patterns = [
        r"(?:meeting|call|chat|catchup|discussion|briefing)\s+(?:with|about|on)\s+(.+?)(?:\s+(?:tomorrow|today|tonight|next|this|monday|tuesday|wednesday|thursday|friday|saturday|sunday|at|on)\b|[,.!?]|$)",
        r"(?:prepare me for|prep me for|brief me for)\s+(?:a|an|the)?\s*(?:\w+\s+){0,2}?(?:meeting|call|chat|discussion)\s+(?:with|about|on)\s+(.+?)(?:\s+(?:tomorrow|today|tonight|next|this|monday|tuesday|wednesday|thursday|friday|saturday|sunday|at|on)\b|[,.!?]|$)",
        r"(?:brief me on|research|look into)\s+(.+?)(?:\s+(?:tomorrow|today|tonight|next|this|monday|tuesday|wednesday|thursday|friday|saturday|sunday|at|on)\b|[,.!?]|$)",
    ]
    for pattern in patterns:
        match = re.search(pattern, original, flags=re.I)
        if match:
            subject = _clean_subject(match.group(1))
            if subject:
                break

    # Fallbacks for direct-object phrasing such as "I am meeting Davel Radindra next Friday".
    if not subject:
        match = re.search(
            r"\bmeeting\s+([A-Z][A-Za-z0-9&.'-]*(?:\s+[A-Z][A-Za-z0-9&.'-]*){0,3})(?=\s+(?:next|tomorrow|today|tonight|at|for|on)\b)",
            original,
        )
        if match:
            subject = _clean_subject(match.group(1))

    # Fallback: a short capitalized company/person-like phrase after "with".
    if not subject:
        match = re.search(r"\bwith\s+([A-Z][A-Za-z0-9&.'-]*(?:\s+[A-Z][A-Za-z0-9&.'-]*){0,3})", original)
        if match:
            subject = _clean_subject(match.group(1))

    meeting_at = ""
    time_patterns = [
        r"\b(tomorrow(?:\s+(?:morning|afternoon|evening))?\s+at\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\b",
        r"\b(today\s+at\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\b",
        r"\b((?:next\s+)?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)(?:\s+at\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?)?)\b",
        r"\b(this\s+(?:morning|afternoon|evening))\b",
        r"\b(tonight)\b",
    ]
    for pattern in time_patterns:
        match = re.search(pattern, lower, flags=re.I)
        if match:
            meeting_at = match.group(1)
            break

    assumptions = []
    if not meeting_at:
        meeting_at = "today"
        assumptions.append("No meeting time was supplied, so the brief assumes the meeting is today.")

    missing = []
    if not subject:
        missing.append("subject")

    return {
        "subject": subject,
        "meetingAt": meeting_at,
        "kind": kind if kind in MEETING_KINDS else "general",
        "notes": original[:600],
        "missing": missing,
        "assumptions": assumptions,
    }


def intake_text_report(parsed: dict) -> str:
    return json.dumps(parsed, indent=2, sort_keys=True)
