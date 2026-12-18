import json
from typing import Any


def build_trust_report(brief: dict[str, Any]) -> dict[str, Any]:
    gate = brief.get("gate") or {}
    briefing = brief.get("briefing") or {}
    freshness = brief.get("freshness") or []
    uncertain = brief.get("uncertain") or []
    sources = brief.get("sources") or []

    bands: dict[str, int] = {}
    for item in freshness:
        band = str(item.get("band") or "undated")
        bands[band] = bands.get(band, 0) + 1

    findings = gate.get("findings") or []
    pass_state = bool(gate.get("pass"))
    verdict = str(gate.get("verdictLine") or ("PASS" if pass_state else "CHECK"))
    receipt = brief.get("receipt") or ""

    warnings = []
    if uncertain:
        warnings.append(f"{len(uncertain)} untraceable development(s) were moved to the uncertain section.")
    if findings:
        warnings.append(f"Auditor recorded {len(findings)} finding(s) before repair/final verdict.")
    if not receipt:
        warnings.append("No run receipt was present.")
    if not sources:
        warnings.append("No source list was present.")

    score = gate.get("score")
    trust_label = "high" if pass_state and not uncertain and sources else "medium" if sources else "low"

    return {
        "trustLabel": trust_label,
        "verdict": verdict,
        "auditPass": pass_state,
        "score": score,
        "sourceCount": len(sources),
        "developmentCount": len(briefing.get("keyDevelopments") or []),
        "uncertainCount": len(uncertain),
        "freshnessBands": bands,
        "receipt": receipt,
        "receiptPreview": receipt[:16],
        "warnings": warnings,
    }


def trust_text(report: dict[str, Any]) -> str:
    warnings = report.get("warnings") or []
    warning_text = " ".join(warnings) if warnings else "No trust warnings."
    return (
        f"Trust: {report.get('trustLabel')} — {report.get('verdict')}. "
        f"{report.get('developmentCount')} developments, {report.get('sourceCount')} sources, "
        f"{report.get('uncertainCount')} uncertain. Receipt {report.get('receiptPreview')}. {warning_text}"
    )


def dumps_compact(value: Any) -> str:
    return json.dumps(value, separators=(",", ":"), sort_keys=True)
