"""Manual end-to-end conversation probe for the three running Winterhack agents.

Usage:
    ../.venv-fetch/bin/python test_conversation.py "hello" 20
    ../.venv-fetch/bin/python test_conversation.py "I have a partnership meeting with Stripe tomorrow at 10am" 240
"""

import asyncio
import os
import secrets
import sys
from datetime import datetime, timezone
from uuid import uuid4

from uagents import Agent, Context, Protocol
from uagents_core.contrib.protocols.chat import (
    ChatAcknowledgement,
    ChatMessage,
    TextContent,
    chat_protocol_spec,
)
from doorknock_agents.config import COORDINATOR_ADDRESS
from doorknock_agents.resolver import build_local_first_resolver

prompt = sys.argv[1] if len(sys.argv) > 1 else "hello"
timeout_seconds = int(sys.argv[2]) if len(sys.argv) > 2 else 20

chat_proto = Protocol(spec=chat_protocol_spec)
client = Agent(
    name="doorknock-conversation-probe",
    seed=secrets.token_hex(16),
    port=8040,
    endpoint="http://127.0.0.1:8040/submit",
    resolve=build_local_first_resolver(),
    publish_agent_details=False,
)
started_at = datetime.now(timezone.utc)


def print_text(prefix: str, msg: ChatMessage):
    text = msg.text().replace("\n", "\\n")
    print(f"{prefix}: {text[:1000]}", flush=True)


@client.on_event("startup")
async def send_prompt(ctx: Context):
    msg = ChatMessage(
        timestamp=datetime.now(timezone.utc),
        msg_id=uuid4(),
        content=[TextContent(type="text", text=prompt)],
    )
    ctx.logger.info(f"probe address: {client.address}")
    asyncio.create_task(timeout_exit())
    await ctx.send(COORDINATOR_ADDRESS, msg)


@chat_proto.on_message(ChatMessage)
async def receive_response(ctx: Context, sender: str, msg: ChatMessage):
    print_text("RESPONSE", msg)
    text = msg.text()
    if "could not identify" in text or "intake form" in text or "Doorknock briefing ready" in text or "could not complete" in text:
        print("PROBE_COMPLETE", flush=True)
        await asyncio.sleep(0.5)
        os._exit(0)


@chat_proto.on_message(ChatAcknowledgement)
async def receive_ack(ctx: Context, sender: str, msg: ChatAcknowledgement):
    print(f"ACK for {msg.acknowledged_msg_id}", flush=True)


async def timeout_exit():
    await asyncio.sleep(timeout_seconds)
    print("PROBE_TIMEOUT", flush=True)
    os._exit(2)


client.include(chat_proto)

if __name__ == "__main__":
    client.run()
