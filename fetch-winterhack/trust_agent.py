import json
import re
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

import aiohttp
from uagents import Agent, Context, Protocol
from uagents_core.contrib.protocols.chat import (
    ChatAcknowledgement,
    ChatMessage,
    EndSessionContent,
    TextContent,
    chat_protocol_spec,
)

from doorknock_agents.config import DOORKNOCK_API_URL, TRUST_SEED
from doorknock_agents.models import SharedAgentState
from doorknock_agents.resolver import build_local_first_resolver
from doorknock_agents.trust import build_trust_report, dumps_compact, trust_text

agent = Agent(
    name="brief-trust-reviewer-winterhack",
    seed=TRUST_SEED,
    port=8022,
    mailbox=True,
    resolve=build_local_first_resolver(),
    readme_path=str(Path(__file__).parent / "agentverse" / "trust.md"),
    description="Evidence-quality reviewer for completed Doorknock briefs: audit verdict, source coverage, freshness, uncertain claims, and SHA-256 receipt integrity.",
    publish_agent_details=True,
)

chat_proto = Protocol(spec=chat_protocol_spec)


def apply_trust_review(state: SharedAgentState) -> SharedAgentState:
    brief = json.loads(state.brief_json) if state.brief_json else {}
    report = build_trust_report(brief)
    state.trust_json = dumps_compact(report)
    state.result = trust_text(report)
    state.stage = "trust_complete"
    return state


async def fetch_run_payload(run_id: str) -> dict:
    base = DOORKNOCK_API_URL.removesuffix("/api/brief")
    async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=20)) as session:
        async with session.get(f"{base}/api/runs/{run_id}") as response:
            if response.status != 200:
                raise RuntimeError(f"Could not fetch Doorknock run {run_id}: HTTP {response.status}")
            payload = await response.json()
            payload.setdefault("runId", payload.get("id", run_id))
            return payload


def extract_run_id(text: str) -> str:
    match = re.search(r"\b(run-[a-z0-9-]+)\b", text, flags=re.I)
    return match.group(1) if match else ""


@agent.on_message(SharedAgentState)
async def handle_shared_state(ctx: Context, sender: str, state: SharedAgentState):
    ctx.logger.info(f"Trust reviewer received session {state.chat_session_id}")
    await ctx.send(sender, apply_trust_review(state))


@chat_proto.on_message(ChatMessage)
async def handle_direct_chat(ctx: Context, sender: str, msg: ChatMessage):
    await ctx.send(sender, ChatAcknowledgement(timestamp=datetime.now(timezone.utc), acknowledged_msg_id=msg.msg_id))
    text = msg.text()
    payload = None
    try:
        payload = json.loads(text)
    except Exception:
        run_id = extract_run_id(text)
        if run_id:
            try:
                payload = await fetch_run_payload(run_id)
            except Exception as exc:
                payload = {"error": str(exc)}

    if payload and "error" not in payload:
        report = build_trust_report(payload)
        response = "Trust review:\n```json\n" + json.dumps(report, indent=2, sort_keys=True) + "\n```"
    elif payload and payload.get("error"):
        response = "I could not retrieve that Doorknock run: " + str(payload["error"])
    else:
        response = (
            "Send me a Doorknock run id such as `run-mxtn7pze-g9dfgx`, or a result JSON object. "
            "I will assess source coverage, audit verdict, freshness, uncertain items, and receipt integrity. "
            "In the Doorknock system the coordinator calls me automatically after each briefing run."
        )
    await ctx.send(
        sender,
        ChatMessage(
            timestamp=datetime.now(timezone.utc),
            msg_id=uuid4(),
            content=[TextContent(type="text", text=response), EndSessionContent(type="end-session")],
        ),
    )


@chat_proto.on_message(ChatAcknowledgement)
async def handle_ack(ctx: Context, sender: str, msg: ChatAcknowledgement):
    pass


agent.include(chat_proto, publish_manifest=True)

if __name__ == "__main__":
    agent.run()
