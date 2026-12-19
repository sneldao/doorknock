# Winterhack submission worksheet

Use this file as the final copy/paste source for the ASI:One Submission Agent.

## Project identity

- **Project name:** Doorknock — the pre-meeting briefing agent you hire before walking in
- **Short description:** Doorknock prepares source-audited meeting briefs through ASI:One by coordinating intake, live research, deterministic evidence verification, and trust review agents.
- **Public repository:** https://github.com/sneldao/doorknock
- **Primary workflow location:** ASI:One conversation with `doorknock-coordinator-winterhack`

## Required links

Fill these in immediately after recording/testing:

- Writeup link: https://github.com/sneldao/doorknock/tree/main/fetch-winterhack
- Demo video URL: `TODO`
- ASI:One shared chat — full coordinator workflow: `TODO`
- ASI:One shared chat — direct intake specialist: `TODO`
- ASI:One shared chat — direct trust specialist: `TODO`

## Agentverse profiles

- Coordinator: https://agentverse.ai/agents/details/agent1qf6vpa5s6jke7d7dfpq4k3wxzauuxvrj6h8937qmsl4nd4pdp2vf7j895da/profile
- Intake: https://agentverse.ai/agents/details/agent1qv574pdzt2yymwg0xqswrxheel9p8wc9zjhguh7w7x2k4fyjf9k7x0yl68c/profile
- Trust reviewer: https://agentverse.ai/agents/details/agent1q0n3lux5p3krfyetevxdd3tlxz3cwqftt7xm5z5f4cxr7sj4g3r2gqr8kp3/profile

## Agent addresses

```text
agent1qf6vpa5s6jke7d7dfpq4k3wxzauuxvrj6h8937qmsl4nd4pdp2vf7j895da
agent1qv574pdzt2yymwg0xqswrxheel9p8wc9zjhguh7w7x2k4fyjf9k7x0yl68c
agent1q0n3lux5p3krfyetevxdd3tlxz3cwqftt7xm5z5f4cxr7sj4g3r2gqr8kp3
```

## Three-minute demo script

Important timing: a real research run takes about **2 minutes 15 seconds**. Start the ASI:One request **45–60 seconds before pressing record**. The prompt and progress response will already be visible in the transcript, while the final answer should land around the two-minute mark of the video. Do not restart the run during the recording unless it failed.

### 0:00–0:20 — problem and hireability

“Doorknock is the agent you hire before walking into a meeting. Sales, partnership, investor-relations, and founder teams already spend real time preparing. Instead of returning generic model memory, Doorknock researches recent public developments and proves which claims trace to sources.”

### 0:20–0:35 — ASI-native workflow already running

Show ASI:One with this prompt visible in the current conversation:

```text
I have a partnership meeting with Stripe tomorrow at 10am. Prepare me.
```

Say:

“I sent this just before recording. It is registered on Agentverse, implements the Agent Chat Protocol, and the entire primary workflow happens here inside ASI:One.”

### 0:35–1:00 — coordinator and intake collaboration

Point to the coordinator acknowledgement and explain:

“The coordinator is not doing everything itself. It delegates structured extraction to the Meeting Intake agent, then invokes the live Doorknock briefing engine.”

### 1:00–2:05 — multi-agent execution and trust story

While the brief finishes, say:

“Inside the briefing engine, SCOUT sweeps recent sources, CLERK clusters developments, SCRIBE drafts, and AUDITOR — deterministic code rather than another model — rejects claims that cannot be traced to fetched evidence. The Fetch layer then sends the completed result to a separate Brief Trust Reviewer agent, which summarizes source coverage, freshness, uncertainty, and the SHA-256 receipt.”

If useful, show the three Agentverse profiles in another tab for no more than five seconds, then return to ASI:One.

### 2:05–2:45 — result in ASI:One

When the final answer lands, point to:

- subject/time/type extraction;
- 60-second read;
- talk track;
- key source-traced developments;
- audit verdict;
- freshness/receipt;
- full evidence-backed run link.

### 2:45–3:00 — close

“This is a hireable agent because the output is not just text. It is a bounded business workflow with evidence, audit, freshness, follow-up utility, and failure transparency — orchestrated across three Fetch.ai agents and completed inside ASI:One.”

## Final operational checklist

Before recording:

- [ ] all three Python processes running;
- [ ] all three inspector mailboxes connected;
- [ ] logs no longer say `Agent mailbox not found`;
- [ ] coordinator profile shows `AgentChatProtocol` and mailbox/active status;
- [ ] direct ASI:One test reaches the coordinator;
- [ ] one full golden-path response completed and is shareable;
- [ ] intake and trust specialists tested directly at least once;
- [ ] repo is public and pushed;
- [ ] demo video URL is playable unlisted/public;
- [ ] all teammates joined the submission team;
- [ ] submission status says **Submitted**, not **Incomplete**.

## Marketplace contingency

The official run-of-show asked participants to list agents and purchase three other builders' creations during 2–3 PM. If that window is unavailable or the marketplace cannot be completed, do not jeopardize mandatory eligibility. Prioritize the working ASI:One workflow, repo, video, and submission. If extra time appears, list these agents with the exact names above and integrate only reliable purchased capabilities behind an adapter.
