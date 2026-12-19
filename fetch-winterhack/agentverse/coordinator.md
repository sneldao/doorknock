# Doorknock Coordinator

The user-facing ASI:One entry point for Doorknock, a source-audited pre-meeting briefing system.

## What to ask

Tell it who you are meeting and when:

- `I have a partnership meeting with Stripe tomorrow at 10am. Prepare me.`
- `Brief me on OpenAI before an investor call this afternoon.`
- `I am meeting a public-role operator named Dario Amodei next Friday at 2pm for a sales call.`

## What it does

1. Delegates structured intake extraction to the Meeting Intake agent.
2. Calls the live Doorknock briefing engine, which sweeps the last 30 days of news and evidence.
3. Delegates audit interpretation to the Brief Trust Reviewer agent.
4. Returns a concise meeting brief with talk track, discussion points, audit verdict, freshness, source count, and SHA-256 receipt.
5. Answers bounded follow-ups in the same conversation — summary, talk track, evidence, risks, and questions to ask — without rerunning the research workflow.

Doorknock is designed for meetings with companies and public-role people. It is not a private-person lookup tool. If a run cannot be verified, the agent fails explicitly instead of inventing a confident answer.
