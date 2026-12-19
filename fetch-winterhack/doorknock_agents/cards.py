from uuid import uuid4

from uagents_core.contrib.protocols.chat import MetadataContent
from uagents_core.contrib.protocols.chat.cards import (
    CtaAction,
    FormCardPayload,
    FormField,
    FormFieldOption,
    create_card_content,
    extract_card_response,
)

MEETING_FORM_ACTION = "submit_meeting_intake"


def meeting_intake_card() -> MetadataContent:
    return create_card_content(
        FormCardPayload(
            title="Prepare a verified meeting brief",
            fields=[
                FormField(
                    name="subject",
                    kind="text",
                    label="Company or public-role person",
                    required=True,
                    placeholder="Stripe",
                ),
                FormField(
                    name="meeting_at",
                    kind="text",
                    label="Meeting time",
                    required=True,
                    placeholder="tomorrow at 10am",
                ),
                FormField(
                    name="kind",
                    kind="select",
                    label="Meeting type",
                    required=True,
                    options=[
                        FormFieldOption(value="partnership", label="Partnership"),
                        FormFieldOption(value="sales", label="Sales"),
                        FormFieldOption(value="investor", label="Investor"),
                        FormFieldOption(value="bizdev", label="Business development"),
                        FormFieldOption(value="general", label="General"),
                    ],
                ),
                FormField(
                    name="notes",
                    kind="text",
                    label="Context or goals (optional)",
                    required=False,
                    placeholder="We want to explore a pilot integration",
                ),
            ],
            submit_cta=CtaAction(
                label="Prepare brief",
                selection={"action": MEETING_FORM_ACTION},
                primary=True,
            ),
        ),
        card_id=uuid4(),
        preferred_drawer_width_px=540,
    )


def card_selections(msg) -> list[dict]:
    selections = []
    for item in msg.content:
        if isinstance(item, MetadataContent):
            response = extract_card_response(item)
            if response and response.selection:
                selections.append(response.selection)
    return selections


def meeting_text_from_selection(selection: dict) -> str:
    if selection.get("action") != MEETING_FORM_ACTION:
        return ""
    subject = str(selection.get("subject") or "").strip()
    meeting_at = str(selection.get("meeting_at") or "").strip()
    kind = str(selection.get("kind") or "general").strip() or "general"
    notes = str(selection.get("notes") or "").strip()
    if not subject or not meeting_at:
        return ""
    text = f"I have a {kind} meeting with {subject} {meeting_at}."
    if notes:
        text += " Notes: " + notes
    return text
