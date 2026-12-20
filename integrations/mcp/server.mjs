// Opt-in read-only MCP adapter for stored Doorknock briefs. Not wired into
// anything by default — see README.md for explicit setup.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { registerBriefTools } from "./tools.mjs";

const server = new McpServer({ name: "doorknock", version: "1.0.0" });
registerBriefTools(server, z, process.env.DOORKNOCK_BASE_URL ?? "http://127.0.0.1:3000");
await server.connect(new StdioServerTransport());
