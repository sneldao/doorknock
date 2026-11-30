# Doorknock vs. the visible Hacksgiving field

**Bottom line:** the entries that read as best-in-class share four traits — broad connector coverage with live health probes, a deterministic core that the LLM advises rather than decides, state that visibly persists on the Sprite disk, and a demo that can be reset to a clean checkpoint in seconds. Doorknock already matches the field on determinism, persistence and keyless credential handling, and arguably exceeds it on audit rigor; it is behind on connector breadth, on visible use of the judges' own products (Pinecone, Box, Ollama), and on demo-proof surfaces — no checkpoint reset, no live connector probe, no rendered audit view. Note that the published deadline (midnight PST, Nov 29) has already passed and winners are announced Tuesday, Dec 1, so the "final few hours" work below is best reframed as pre-judging and demo-video polish rather than submission-window work [1].

## 1. What the visible best-in-class entries demonstrate

**Breadth of connectors as the headline number.** Hearth leads with "7 connectors. 1 Sprite. 0 secrets on disk," routing chat to open models on Hugging Face (Kimi, DeepSeek, Qwen) with Whisper for voice, Pinecone for cross-lingual memory, Box for versioned docs/PDFs/spreadsheets/slide decks/Pages, Exa for web search and Browserbase for real browsing [2]. Every service goes through the Fly gateway at `/v1/gateway/...`, so no API keys sit on the box; adding a connector in the dashboard and hitting rescan is enough for the agent to use it [2].

**Live connector verification.** Hearth's stated differentiator is that it "probes each one live, so it never claims a connector works when it doesn't" — a direct answer to the failure mode of a demo that asserts an integration it never exercised [2]. It also publishes the gotchas it hit (Box uploads must go to `upload/files/content` through the gateway, not `2.0/files/content`; Browserbase needs the connection ID in the path because the org-level path 404s), which reads as evidence of real testing [2].

**Deterministic core, LLM at the edges.** Swap-O-Matic states the rule explicitly: "the LLM judges taste, plain code makes the decisions." Claude identifies gifts, scores fit 0–1, writes pitches and checks messages for scams; deterministic code builds the directed graph, finds every 2-cycle and 3-cycle, and picks the best non-conflicting set, tested against brute force on 200 random graphs [5]. That is the same architectural bet Doorknock makes with its source-tracing audit.

**Persistence and demo hygiene on the Sprite.** Swap-O-Matic runs FastAPI and SQLite as a Sprite Service on port 8080 with the database and photos on the Sprite's disk and the Sprite waking on request; checkpoints "give me a clean demo state I can restore in seconds, which saved me more than once during testing" [5]. Fly's own positioning reinforces the pattern: a Sprite checkpoints itself while the agent works, and a personal agent should "sleep until it's needed and wake up remembering everything" [4].

**A safety story a judge can repeat.** Doris is framed as an 81-year-old AI grandma who writes back to scammers from her own inbox, clicks their links "inside a throwaway computer that is rewound after every visit," and records the results [6]. The mechanism, not the joke, is the pitch.

**Rules baseline.** Every entry must run on a Sprite, use at least one connector, and supply a code link, a demo and a short description, plus a social post tagging @flydotio; video demos "always earn bonus points" but do not affect score [1]. Connectors are the intended showcase: the credential lives in the control plane and is injected per request, so "the key never enters the sprite," and a custom connector is configured by base URL, token and token-sending method [7].

## 2. Doorknock scorecard

| Dimension | Field benchmark | Doorknock | Read |
|---|---|---|---|
| Connector breadth | 7 connectors, one Sprite [2] | Tavily + Nebius Custom API (2) | Weakest axis; still satisfies the ≥1 rule [1] |
| Determinism | LLM scores, code decides, brute-force tested [5] | Deterministic audit of source tracing and unsupported figures/names; 6/6 traced on a real run | Strong — at or above field |
| Persistence | SQLite + files on disk, checkpoints for demo reset [5] | Markdown/json/SSE artifacts on Sprite disk; no checkpoint reset described | Strong on artifacts, weak on reset |
| Safety / secrets | Zero keys on box; gateway injection [2], [7] | Keyless Tavily and Nebius connectors | Strong, same story as Hearth |
| Proof surface | Live per-connector probes [2] | Audit is computed but not described as rendered | Weak — invisible rigor |
| Judge alignment | Pinecone explicitly asks entrants to connect Pinecone [3] | No Pinecone, Box or Ollama use | Weak on partner visibility |

The judge-alignment row is the most under-priced risk. Pinecone's own judging post asks builders to "connect it to Pinecone with the new connector" [3], and Hearth publicly thanks Fly staff for help "on the Box and Pinecone threads this week" [2]. A two-connector entry that uses none of the partners' products gives those judges nothing of their own to evaluate, even though the connector rule is technically met [1]. The counterweight is that Doorknock's audit determinism is exactly the kind of claim TypeSafe AI and Fly judges can verify from code, and its keyless design is the canonical connector story [7].

## 3. Highest-leverage polish, ranked

1. **Checkpoint-based demo reset.** Snapshot a known-good Sprite state with the 6/6-traced run already on disk, so any live demo starts from a reproducible baseline — the single move Swap-O-Matic credits for saving its testing [5].
2. **Live connector health probe.** One endpoint or CLI command that pings Tavily and Nebius through the gateway and prints pass/fail, mirroring Hearth's "never claims a connector works when it doesn't" [2], [7].
3. **Rendered audit scoreboard.** Turn the deterministic audit into a visible page or terminal frame: per-development source URL, traced/untraced flag, and a count of unsupported figures and names. The rigor exists; the judges currently have to take it on faith.
4. **Negative-test fixture.** Ship one deliberately bad input (an unsupported figure or invented name) and show the audit catching it. This converts "6/6 passed" from a claim into a falsifiable test, in the spirit of Swap-O-Matic's brute-force check [5].
5. **Reproducibility metadata.** Record model, connector names, timestamp and artifact hashes alongside each brief so the 6/6 result can be re-run and matched.
6. **Optional Box export.** If time permits, push the markdown/json briefs to Box through the gateway — the highest-value single addition for judge visibility, given the Box partner slot and Hearth's versioned-Box pattern [2]. Treat the gateway path gotcha as a known trap [2].
7. **90-second video.** Required-adjacent and explicitly bonus-scored [1]; script it as agenda → Tavily research → audit scoreboard → artifacts on disk → checkpoint restore.

## 4. What the demo and submission copy must prove

- **Rule compliance, stated in one line each:** built during Hacksgiving week, runs on a Sprite, uses at least one Sprites connector, with links to code and demo and a one-or-two-sentence description [1].
- **A social post tagging @flydotio with the demo** — part of the submission flow, not an afterthought [1].
- **That the agent is personal and persistent:** an operator-approved agenda read from disk, briefs written back to the Sprite disk, and the Sprite waking with state intact [4].
- **That credentials never touch the box:** name the Tavily and Nebius connectors and show the keyless call path [7].
- **That the audit is deterministic and adversarial:** show the scoreboard and the negative fixture, not just the 6/6 pass.
- **That the LLM is bounded:** copy the Swap-O-Matic framing — the model researches and drafts, plain code decides what counts as traced [5].
- **Judge-specific hooks:** a Pinecone memory or retrieval line if any last connector work happens [3]; a Box artifact line if export ships [2]; otherwise be explicit that the entry is a two-connector, audit-first design and let the determinism carry it.

## Evidence Gaps

No retrieved source documents Truth Desk, Uncle Bounty, or the substance of Uncle Vern, so those are treated as named competitors only. Apify's participation as a judge is not corroborated by any retrieved source; the judge list confirmed in evidence is TypeSafe AI, Box, Ollama, Pinecone and Fly [8], [9]. No judging rubric beyond "judges pick the winners of all three prizes" is published [1]. Prize figures conflict: Pinecone cites $5,000 in total prizes [3], a Reddit post cites $2,500 for first and $1,500 for second [8]; both are reported rather than reconciled.

## Sources

[1] https://fly.io/hacksgiving
[2] https://community.fly.io/t/hearth-a-personal-agent-on-one-sprite-wired-up-entirely-through-sprites-connectors-hacksgiving/29175
[3] https://x.com/pinecone/status/2124932742106193945
[4] https://www.fly.io?utm=seradio
[5] https://community.fly.io/t/swap-o-matic-an-ai-regift-matchmaker-that-finds-three-way-swaps-on-one-sprite-hacksgiving/29198
[6] https://github.com/tomcode1000/doris
[7] https://fly.io/connectors
[8] https://www.reddit.com/user/toniatflyio
[9] https://hacklist.io/hackathon/3a7a785e-c088-4e6b-ac63-9dc9cd4da1b0
[10] https://fly.io/sprites/ecosystem