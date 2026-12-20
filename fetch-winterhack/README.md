# Doorknock × Fetch.ai Winterhack

![tag:innovationlab](https://img.shields.io/badge/innovationlab-3D8BD3)
![tag:hackathon](https://img.shields.io/badge/hackathon-5F43F1)

**Doorknock is the agent you hire before walking into a meeting.** Through ASI:One, a user describes an upcoming meeting; Doorknock coordinates specialist agents, runs live 30-day research, rejects untraceable claims through deterministic audit code, and returns a concise brief with an evidence receipt.

## Why this agent is hireable

Business-development, sales, partnership, investor-relations, and founder teams already pay people or tools to prepare for important meetings. Doorknock performs that job end to end:

1. extract the meeting subject, time, type, and context;
2. sweep recent public developments;
3. synthesize a one-page brief and talk track;
4. verify claims against fetched evidence rather than model memory;
5. expose freshness, uncertainty, source coverage, and a SHA-256 run receipt.

The system is deliberately trust-forward: **agents propose, code disposes**. If the workflow cannot produce a verified result, it fails explicitly instead of inventing confidence.

## Fetch.ai agent system

| Agent | Address | Role | Agentverse profile |
|---|---|---|---|
| `doorknock-coordinator-winterhack` | `agent1qf6vpa5s6jke7d7dfpq4k3wxzauuxvrj6h8937qmsl4nd4pdp2vf7j895da` | ASI-facing coordinator and workflow owner | https://agentverse.ai/agents/details/agent1qf6vpa5s6jke7d7dfpq4k3wxzauuxvrj6h8937qmsl4nd4pdp2vf7j895da/profile |
| `meeting-intake-winterhack` | `agent1qv574pdzt2yymwg0xqswrxheel9p8wc9zjhguh7w7x2k4fyjf9k7x0yl68c` | Deterministic natural-language meeting-request extraction | https://agentverse.ai/agents/details/agent1qv574pdzt2yymwg0xqswrxheel9p8wc9zjhguh7w7x2k4fyjf9k7x0yl68c/profile |
| `brief-trust-reviewer-winterhack` | `agent1q0n3lux5p3krfyetevxdd3tlxz3cwqftt7xm5z5f4cxr7sj4g3r2gqr8kp3` | Evidence-quality, freshness, audit, and receipt reviewer | https://agentverse.ai/agents/details/agent1q0n3lux5p3krfyetevxdd3tlxz3cwqftt7xm5z5f4cxr7sj4g3r2gqr8kp3/profile |

All three implement the Agent Chat Protocol and have Agentverse-registered addresses. They ran as local agents during the hackathon — ASI:One reachability required a live mailbox connection, and the deployment was not verified on ASI. The coordinator additionally passes a shared typed state object through the specialist agents, making the collaboration explicit and auditable. Because all three hackathon agents are co-located during the demo, their internal envelopes use a local-first resolver with normal Almanac/Agentverse resolution as fallback.

The coordinator supports the ASI:One Interactive Cards metadata protocol. When the meeting subject is missing, it returns a validated intake form card while preserving a plain-text fallback; form submissions are converted back into the normal intake-agent workflow.

After a brief completes, the coordinator keeps the verified result in the current conversation and answers bounded follow-ups — summary, talk track, evidence, risks, and questions to ask — without rerunning the two-minute research workflow. Saying “new meeting …” starts a fresh brief.

## Architecture

```text
User in ASI:One
  ↔ Agent Chat Protocol
    ↔ doorknock-coordinator-winterhack
        ├─ meeting-intake-winterhack
        │    └─ structured subject / time / kind / notes / assumptions
        ├─ live Doorknock briefing engine
        │    ├─ SCOUT: recent-source sweep
        │    ├─ CLERK: clustered developments
        │    ├─ SCRIBE: one-page brief
        │    ├─ AUDITOR: deterministic source tracing
        │    └─ KANE/FIXER: render verification loop
        └─ brief-trust-reviewer-winterhack
             └─ audit score, freshness, uncertainty, receipt summary
```

The existing briefing engine predates this hackathon and is already deployed at https://doorknock-b3xki.sprites.app. The hackathon-specific work in this directory is the Fetch.ai-native participation layer: three ACP/uAgent services, typed multi-agent orchestration, ASI Interactive Cards intake, ASI/Agentverse discoverability metadata, live API adaptation, concise ASI-native responses, and the submission/demo workflow.

## Example ASI:One prompt

```text
I have a partnership meeting with Stripe tomorrow at 10am. Prepare me.
```

Good alternative demos:

```text
Brief me on OpenAI before an investor call this afternoon.
```

```text
I am meeting Dario Amodei next Friday at 2pm for a sales call. Prepare me.
```

Doorknock is intended for companies and public-role people, not private-person lookup.

## Local setup

Requires Python 3.10+.

```bash
cd fetch-winterhack
python -m venv ../.venv-fetch
../.venv-fetch/bin/pip install -r requirements.txt  # or use uv/pip available on your machine
cp .env.example .env
```

Generate three unique random seed phrases and put them in `.env`:

```ini
COORDINATOR_SEED_PHRASE=random-unique-string-one
INTAKE_SEED_PHRASE=random-unique-string-two
TRUST_SEED_PHRASE=random-unique-string-three
DOORKNOCK_API_URL=https://doorknock-b3xki.sprites.app/api/brief
```

Never commit `.env`; it contains the agent identity seeds.

Run all three agents:

```bash
./run_agents.sh
```

Or run each agent in a separate terminal:

```bash
../.venv-fetch/bin/python coordinator_agent.py
../.venv-fetch/bin/python intake_agent.py
../.venv-fetch/bin/python trust_agent.py
```

On this machine the intake agent uses port `8031` because port `8021` is already owned by a system service.

For each agent, open the inspector URL printed in the log and choose **Connect → Mailbox** while signed in to Agentverse. The agent is not ASI:One-reachable merely because the local process is running; mailbox connection is required.

## Verification performed

Run locally:

```bash
../.venv-fetch/bin/python -m unittest -v test_units.py
../.venv-fetch/bin/python -m compileall -q .
```

Completed checks:

- Live deployment probe: `POST https://doorknock-b3xki.sprites.app/api/brief` returned HTTP 200 and completed a Stripe briefing run in approximately 136 seconds.
- Python client integration against the live deployment completed an OpenAI briefing in approximately 139 seconds, parsed the terminal SSE `done` event, retained 35 sources, and preserved the audit verdict/receipt.
- Eight deterministic unit tests pass, covering SSE success/error parsing, interactive-card validation/selection mapping, company and direct-person intake extraction, trust reporting, follow-up answers, final response rendering, and receipt/link inclusion.
- `test_conversation.py` completed a live coordinator → intake → briefing-engine → trust-reviewer → user round trip for the Stripe partnership prompt, including the final evidence-backed response.
- Python files compile with `python -m compileall`.

Additional ASI:One shared-chat links and the final demo-video URL are listed in `SUBMISSION.md` once recorded.

## Reliability notes

- A full live research run commonly takes about two minutes because the crew performs multiple source searches, fetches evidence, and audits the result.
- The coordinator sends an immediate progress acknowledgement before waiting for completion.
- External briefing failures are surfaced explicitly to the user.
- The agents are local mailbox agents during the hackathon demo. If the host sleeps or the Python processes stop, the agents go offline.
