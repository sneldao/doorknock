from uagents import Model


class SharedAgentState(Model):
    """Shared contract passed between the Fetch-native Doorknock agents."""

    chat_session_id: str
    query: str
    user_sender_address: str
    stage: str = "new"

    # Filled by the meeting-intake agent.
    subject: str = ""
    meeting_at: str = ""
    meeting_kind: str = "general"
    notes: str = ""
    intake_json: str = ""

    # Filled by the coordinator after calling the Doorknock briefing engine.
    brief_json: str = ""
    run_id: str = ""
    error: str = ""

    # Filled by the trust reviewer.
    trust_json: str = ""
    result: str = ""
