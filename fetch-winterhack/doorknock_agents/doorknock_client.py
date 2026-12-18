import json
from typing import Any

import aiohttp

DEFAULT_BRIEF_URL = "https://doorknock-b3xki.sprites.app/api/brief"


async def run_doorknock_brief(payload: dict, url: str = DEFAULT_BRIEF_URL, timeout_seconds: int = 330) -> dict[str, Any]:
    """Run a Doorknock brief and consume the SSE stream until the done event."""

    timeout = aiohttp.ClientTimeout(total=timeout_seconds)
    events: list[dict[str, Any]] = []
    done: dict[str, Any] | None = None
    error_message: str | None = None

    async with aiohttp.ClientSession(timeout=timeout) as session:
        async with session.post(url, json=payload) as response:
            if response.status != 200:
                body = await response.text()
                raise RuntimeError(f"Doorknock API returned HTTP {response.status}: {body[:300]}")

            event_name = ""
            data_lines: list[str] = []

            async def flush() -> None:
                nonlocal done, error_message, event_name, data_lines
                if not event_name or not data_lines:
                    event_name = ""
                    data_lines = []
                    return
                raw_data = "\n".join(data_lines)
                try:
                    data = json.loads(raw_data)
                except json.JSONDecodeError:
                    data = {"raw": raw_data}
                data.setdefault("type", event_name)
                events.append(data)
                if event_name == "done":
                    done = data
                elif event_name == "error":
                    error_message = str(data.get("message") or data.get("raw") or "Unknown Doorknock error")
                event_name = ""
                data_lines = []

            async for raw_line in response.content:
                line = raw_line.decode("utf-8", "replace").rstrip("\r\n")
                if line == "":
                    await flush()
                    continue
                if line.startswith("event:"):
                    event_name = line.split(":", 1)[1].strip()
                elif line.startswith("data:"):
                    data_lines.append(line.split(":", 1)[1].lstrip())
            await flush()

    if error_message:
        raise RuntimeError(error_message)
    if not done:
        raise RuntimeError("Doorknock stream ended before a done event")

    return {"done": done, "events": events}


def compact_done(done: dict[str, Any]) -> dict[str, Any]:
    """Keep the cross-agent payload small while preserving evidence and trust data."""

    return {
        "runId": done.get("runId"),
        "briefing": done.get("briefing") or {},
        "uncertain": done.get("uncertain") or [],
        "gate": done.get("gate") or {},
        "sources": done.get("sources") or [],
        "sourceMeta": done.get("sourceMeta") or [],
        "freshness": done.get("freshness") or [],
        "receipt": done.get("receipt"),
    }
