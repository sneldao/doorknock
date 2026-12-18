# Meeting Intake

A specialist agent that converts natural-language meeting requests into a structured Doorknock briefing request.

## Example input

`I have a partnership meeting with Stripe tomorrow at 10am. Prepare me.`

## Output fields

- `subject` — company or public-role person
- `meetingAt` — normalized meeting time phrase
- `kind` — sales, partnership, investor, bizdev, or general
- `notes` — original request context
- `missing` / `assumptions` — explicit gaps and defaults

Use this agent directly when you want deterministic meeting-request parsing. In the full Doorknock workflow it is called by the Doorknock Coordinator.
