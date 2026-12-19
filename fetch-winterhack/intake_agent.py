from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

from uagents import Agent, Context, Protocol
from uagents_core.contrib.protocols.chat import (
    ChatAcknowledgement,
    ChatMessage,
    EndSessionContent,
    TextContent,
    chat_protocol_spec,
)

from doorknock_agents.config import INTAKE_SEED
from doorknock_agents.intake import extract_meeting_request, intake_text_report
from doorknock_agents.models import SharedAgentState
from doorknock_agents.resolver import build_local_first_resolver
from doorknock_agents.trust import dumps_compact

agent = Agent(
    name="meeting-intake-winterhack",
    seed=INTAKE_SEED,
    port=8031,
    mailbox=True,
    resolve=build_local_first_resolver(),
    readme_path=str(Path(__file__).parent / "agentverse" / "intake.md"),
    description="Deterministic specialist that turns natural-language meeting requests into structured subject, time, kind, notes, missing fields, and assumptions for briefing workflows.",
    publish_agent_details=True,
)

chat_proto = Protocol(spec=chat_protocol_spec)


def apply_intake(state: SharedAgentState) -> SharedAgentState:
    parsed = extract_meeting_request(state.query)
    state.subject = parsed["subject"]
    state.meeting_at = parsed["meetingAt"]
    state.meeting_kind = parsed["kind"]
    state.notes = parsed["notes"]
    state.intake_json = dumps_compact(parsed)
    state.stage = "intake_complete"
    if parsed["missing"]:
        state.error = "missing:" + ",".join(parsed["missing"])
    return state


@agent.on_message(SharedAgentState)
async def handle_shared_state(ctx: Context, sender: str, state: SharedAgentState):
    ctx.logger.info(f"Intake received task for session {state.chat_session_id}")
    await ctx.send(sender, apply_intake(state))


@chat_proto.on_message(ChatMessage)
async def handle_direct_chat(ctx: Context, sender: str, msg: ChatMessage):
    await ctx.send(sender, ChatAcknowledgement(timestamp=datetime.now(timezone.utc), acknowledged_msg_id=msg.msg_id))
    text = msg.text()
    parsed = extract_meeting_request(text)
    response = (
        "Structured meeting request extracted:\n"
        f"```json\n{intake_text_report(parsed)}\n```"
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
