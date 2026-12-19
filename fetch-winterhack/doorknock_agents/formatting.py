import json
from typing import Any


def short(text: str, limit: int) -> str:
    text = " ".join(str(text or "").split())
    return text if len(text) <= limit else text[: limit - 1].rstrip() + "…"


def compose_final_response(state) -> str:
    brief = json.loads(state.brief_json) if state.brief_json else {}
    trust = json.loads(state.trust_json) if state.trust_json else {}
    briefing = brief.get("briefing") or {}
    developments = briefing.get("keyDevelopments") or []
    sources = brief.get("sources") or []
    run_id = state.run_id or brief.get("runId") or ""

    lines = [
        f"Doorknock briefing ready: {state.subject} — {state.meeting_kind} meeting, {state.meeting_at}.",
        "",
    ]

    if briefing.get("headline"):
        lines += [f"**{briefing.get('headline')}**", ""]
    if briefing.get("tldr"):
        lines += ["**60-second read**", short(briefing.get("tldr"), 650), ""]
    elif briefing.get("situation"):
        lines += ["**Situation**", short(briefing.get("situation"), 650), ""]

    talk_track = briefing.get("talkTrack") or []
    if talk_track:
        lines.append("**What to say first**")
        for item in talk_track[:3]:
            lines.append(f"- {short(item, 220)}")
        lines.append("")

    if developments:
        lines.append("**Key source-traced developments**")
        for idx, dev in enumerate(developments[:3], 1):
            why = short(dev.get("whyItMatters", ""), 180)
            lines.append(f"{idx}. **{short(dev.get('headline', ''), 130)}** — {why}")
        if len(developments) > 3:
            lines.append(f"- plus {len(developments) - 3} more in the full brief")
        lines.append("")

    discussion = briefing.get("discussionPoints") or []
    if discussion:
        lines.append("**Use in the room**")
        for item in discussion[:3]:
            lines.append(f"- {short(item, 220)}")
        lines.append("")

    lines.append("**Trust receipt**")
    lines.append(
        f"- Audit: {trust.get('verdict', 'not available')} · "
        f"{trust.get('developmentCount', len(developments))} retained developments · "
        f"{trust.get('sourceCount', len(sources))} sources"
    )
    if trust.get("freshnessBands"):
        bands = ", ".join(f"{k}: {v}" for k, v in sorted(trust["freshnessBands"].items()))
        lines.append(f"- Freshness: {bands}")
    if trust.get("uncertainCount"):
        lines.append(f"- Uncertain: {trust.get('uncertainCount')} item(s) explicitly flagged, not silently omitted")
    if trust.get("receiptPreview"):
        lines.append(f"- SHA-256 receipt: `{trust.get('receipt')}`")
    warnings = trust.get("warnings") or []
    if warnings:
        lines.append(f"- Caveat: {short(' '.join(warnings), 320)}")
    lines.append("")

    if run_id:
        lines.append(f"Full evidence-backed brief: https://doorknock-b3xki.sprites.app/?run={run_id}")
    elif sources:
        lines.append("Sources:")
        for url in sources[:4]:
            lines.append(f"- {url}")

    lines.append("")
    lines.append("Follow up in this chat for the summary, talk track, evidence, risks, or questions to ask. Say “new meeting …” to start a different brief.")

    return "\n".join(lines).strip()
