import json
import re

from doorknock_agents.formatting import short


def looks_like_new_brief_request(text: str) -> bool:
    lower = text.lower()
    return bool(
        re.search(
            r"\b(?:new|another|different)\b.*\b(?:meeting|brief|research)\b|"
            r"\b(?:meeting|call|chat|discussion|briefing)\s+(?:with|about|on)\b|"
            r"\b(?:prepare|prep|brief)\s+me\b|"
            r"^research\s+",
            lower,
        )
    )


def _lines(items, limit=4, length=210):
    return [f"- {short(item, length)}" for item in items[:limit] if item]


def answer_followup(state, text: str) -> str:
    brief = json.loads(state.brief_json) if state.brief_json else {}
    trust = json.loads(state.trust_json) if state.trust_json else {}
    briefing = brief.get("briefing") or {}
    lower = text.lower()
    subject = state.subject or "the subject"

    if any(word in lower for word in ("risk", "uncertain", "caveat", "concern", "wrong")):
        uncertain = brief.get("uncertain") or []
        questions = briefing.get("openQuestions") or []
        lines = [f"Main caveats for {subject}:"]
        if uncertain:
            for item in uncertain[:3]:
                if isinstance(item, dict):
                    lines.append("- " + short(item.get("headline") or item.get("summary") or str(item), 220))
                else:
                    lines.append("- " + short(item, 220))
        else:
            lines.append("- No untraceable developments were retained in the uncertain section.")
        if questions:
            lines.append("Open questions to validate in the room:")
            lines.extend(_lines(questions, limit=3))
        return "\n".join(lines)

    if any(word in lower for word in ("source", "evidence", "citation", "receipt", "audit", "trust")):
        source_meta = brief.get("sourceMeta") or []
        lines = [
            f"Evidence posture for {subject}: {trust.get('verdict', 'audit verdict unavailable')}",
            f"- Sources retained: {trust.get('sourceCount', len(brief.get('sources') or []))}",
            f"- SHA-256 receipt: `{trust.get('receipt', brief.get('receipt', 'not available'))}`",
        ]
        if source_meta:
            lines.append("Useful starting sources:")
            for item in source_meta[:4]:
                title = item.get("title") or item.get("url")
                url = item.get("url") or ""
                lines.append(f"- {short(title, 110)} — {url}")
        return "\n".join(lines)

    if any(phrase in lower for phrase in ("talk track", "say first", "opening", "what should i say", "soundbite")):
        talk = briefing.get("talkTrack") or []
        if talk:
            return "\n".join([f"Opening talk track for {subject}:"] + _lines(talk, limit=5, length=240))

    if any(word in lower for word in ("ask", "question", "discuss", "agenda")):
        discussion = briefing.get("discussionPoints") or []
        questions = briefing.get("openQuestions") or []
        lines = [f"Best things to use in the room for {subject}:"]
        lines.extend(_lines(discussion, limit=4))
        if questions:
            lines.append("Open questions:")
            lines.extend(_lines(questions, limit=2))
        return "\n".join(lines)

    if any(word in lower for word in ("summary", "summarize", "tldr", "tl;dr", "recap")):
        return short(briefing.get("tldr") or briefing.get("situation") or "No summary is available.", 900)

    return (
        f"I have the verified {subject} brief in this conversation. You can ask for: "
        "summary, talk track, sources/evidence, risks, or questions to ask. "
        "For a different meeting, say: new meeting with <company or public-role person> at <time>."
    )
