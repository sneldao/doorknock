import json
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

from doorknock_agents.config import (
    COORDINATOR_SEED,
    DOORKNOCK_API_URL,
    INTAKE_ADDRESS,
    TRUST_ADDRESS,
)
from doorknock_agents.cards import card_selections, meeting_intake_card, meeting_text_from_selection
from doorknock_agents.doorknock_client import compact_done, run_doorknock_brief
from doorknock_agents.followup import answer_followup, looks_like_new_brief_request
from doorknock_agents.formatting import compose_final_response
from doorknock_agents.models import SharedAgentState
from doorknock_agents.resolver import build_local_first_resolver

agent = Agent(
    name="doorknock-coordinator-winterhack",
    seed=COORDINATOR_SEED,
    port=8020,
    mailbox=True,
    resolve=build_local_first_resolver(),
    readme_path=str(Path(__file__).parent / "agentverse" / "coordinator.md"),
    description="Hireable pre-meeting briefing coordinator: researches companies or public-role people, orchestrates specialist agents, and returns evidence-audited talk tracks with a verifiable receipt.",
    publish_agent_details=True,
)

chat_proto = Protocol(spec=chat_protocol_spec)
states: dict[str, SharedAgentState] = {}
completed_briefs: dict[str, SharedAgentState] = {}


def chat_message(text: str, end_session: bool = True, extra_content: list | None = None) -> ChatMessage:
    content = [TextContent(type="text", text=text)]
    if extra_content:
        content.extend(extra_content)
    if end_session:
        content.append(EndSessionContent(type="end-session"))
    return ChatMessage(timestamp=datetime.now(timezone.utc), msg_id=uuid4(), content=content)


async def send_user_error(state: SharedAgentState, message: str) -> None:
    state.error = message
    state.stage = "error"
    # ctx is not needed here because agent.send is available through the instance.
    await agent.send(state.user_sender_address, chat_message("Doorknock could not complete the brief: " + message))


@chat_proto.on_message(ChatMessage)
async def handle_user_message(ctx: Context, sender: str, msg: ChatMessage):
    await ctx.send(sender, ChatAcknowledgement(timestamp=datetime.now(timezone.utc), acknowledged_msg_id=msg.msg_id))

    text = " ".join(item.text for item in msg.content if isinstance(item, TextContent)).strip()
    for selection in card_selections(msg):
        text = meeting_text_from_selection(selection) or text
        if text:
            break

    if not text:
        await ctx.send(
            sender,
            chat_message(
                "Tell me who you are meeting and when, or use the intake form.",
                extra_content=[meeting_intake_card()],
            ),
        )
        return

    ctx.logger.info(f"Coordinator received user request: {text[:160]}")
    completed = completed_briefs.get(sender)
    if completed and not looks_like_new_brief_request(text):
        await ctx.send(sender, chat_message(answer_followup(completed, text)))
        return

    session_id = str(ctx.session)
    state = SharedAgentState(
        chat_session_id=session_id,
        query=text,
        user_sender_address=sender,
    )
    states[session_id] = state
    await ctx.send(INTAKE_ADDRESS, state)


@chat_proto.on_message(ChatAcknowledgement)
async def handle_ack(ctx: Context, sender: str, msg: ChatAcknowledgement):
    pass


@agent.on_message(SharedAgentState)
async def handle_agent_state(ctx: Context, sender: str, state: SharedAgentState):
    states[state.chat_session_id] = state
    ctx.logger.info(f"Coordinator received state stage={state.stage} from {sender}")

    if state.stage == "intake_complete":
        if not state.subject:
            await ctx.send(
                state.user_sender_address,
                chat_message(
                    "I can prepare the briefing, but I need a company or public-role person and a meeting time. "
                    "Reply in chat or use the intake form.",
                    extra_content=[meeting_intake_card()],
                ),
            )
            return

        await ctx.send(
            state.user_sender_address,
            chat_message(
                f"Understood — preparing a source-audited {state.meeting_kind} brief on {state.subject}. "
                "SCOUT is sweeping the last 30 days, SCRIBE will draft, AUDITOR will reject untraceable claims, "
                "and the trust reviewer will summarize the evidence receipt. This usually takes a few minutes.",
                end_session=False,
            ),
        )

        payload = {
            "subject": state.subject,
            "meetingAt": state.meeting_at,
            "kind": state.meeting_kind,
            "notes": state.notes,
        }
        try:
            result = await run_doorknock_brief(payload, url=DOORKNOCK_API_URL)
            done = compact_done(result["done"])
            state.brief_json = json.dumps(done, separators=(",", ":"))
            state.run_id = str(done.get("runId") or "")
            state.stage = "brief_complete"
            states[state.chat_session_id] = state
            await ctx.send(TRUST_ADDRESS, state)
        except Exception as exc:
            ctx.logger.exception("Doorknock briefing run failed")
            state.error = str(exc)
            state.stage = "error"
            await ctx.send(
                state.user_sender_address,
                chat_message(
                    "Doorknock could not complete the briefing run: " + str(exc) +
                    "\n\nThe failure was surfaced explicitly rather than replaced with an unverified answer."
                ),
            )
        return

    if state.stage == "trust_complete":
        completed_briefs[state.user_sender_address] = state
        response = compose_final_response(state)
        await ctx.send(state.user_sender_address, chat_message(response))
        return

    if state.stage == "error":
        await ctx.send(state.user_sender_address, chat_message("Doorknock failed explicitly: " + (state.error or "unknown error")))


agent.include(chat_proto, publish_manifest=True)

if __name__ == "__main__":
    agent.run()
