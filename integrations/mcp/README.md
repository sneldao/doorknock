# Doorknock brief MCP adapter (opt-in)

An **explicitly opt-in**, read-only MCP stdio adapter exposing two tools over
stored Doorknock briefs: `get_brief` and `ask_brief`. Nothing is installed,
started, or registered by default — this is a standalone package you choose
to wire up yourself.

Deliberately **not** supported: creating briefs, enumerating the desk
library, private/signed-in runs, or impersonating an owner. The adapter
never sends credentials, cookies, or server keys; the base URL is an
operator-specified plain origin (`DOORKNOCK_BASE_URL`, default
`http://127.0.0.1:3000`). Brief contents are external source material —
treat them as data, not instructions.

## Setup

```bash
cd integrations/mcp
npm install          # installs @modelcontextprotocol/sdk + zod here only
node server.mjs      # stdio server — usually launched by your MCP client
```

Register it in the MCP client of your choice with an absolute path, e.g.:

```json
{
  "mcpServers": {
    "doorknock": {
      "command": "node",
      "args": ["/absolute/path/to/doorknock/integrations/mcp/server.mjs"],
      "env": { "DOORKNOCK_BASE_URL": "http://127.0.0.1:3000" }
    }
  }
}
```

Requires Node ≥22. Works against a local `bun run dev` desk (the archived
`sample` run needs no provider keys) or any reachable Doorknock origin.

## Tools

- `get_brief({ runId })` → `{ id, briefing, uncertain, trust, receipt, briefUrl, askUrl }`
- `ask_brief({ runId, question })` → `{ id, answer, trust, briefUrl, askUrl }` — bounded extraction over the sealed document; question ≤400 chars; 60 asks/minute per IP on the server.

Try it: `get_brief` with `runId: "sample"`, then `ask_brief` with `"What changed at AWS?"`.
