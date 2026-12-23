import { describe, expect, test } from "bun:test";
import { z } from "zod";
import { registerBriefTools } from "../integrations/mcp/tools.mjs";
import { askBrief, baseOrigin, briefLinks, readBrief, RUN_ID } from "../scripts/brief-client.mjs";

type Handler = (args: Record<string, unknown>) => Promise<unknown>;

function fakeServer() {
  const tools = new Map<string, { def: Record<string, unknown>; handler: Handler }>();
  return {
    tools,
    registerTool(name: string, def: Record<string, unknown>, handler: Handler) {
      tools.set(name, { def, handler });
    },
  };
}

const stored = {
  id: "run-1",
  briefing: { headline: "h", keyDevelopments: [] },
  uncertain: [],
  gate: { pass: true, verdictLine: "PASS" },
  receipt: "r1",
  trust: { receiptStatus: "match" },
};

const answerPayload = { id: "run-1", answer: { intent: "summary", title: "t", items: [] }, trust: {} };

function fetchSpy(body: unknown, status = 200) {
  const calls: { url: string; init: Record<string, unknown> }[] = [];
  const impl = (async (url: string, init: Record<string, unknown>) => {
    calls.push({ url: String(url), init });
    return new Response(JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  return { calls, impl };
}

describe("MCP tool registration", () => {
  test("exactly two read-only tools, no creation or enumeration", () => {
    const s = fakeServer();
    registerBriefTools(s as never, z, "http://desk.example");
    expect([...s.tools.keys()].sort()).toEqual(["ask_brief", "get_brief"]);
    for (const { def } of s.tools.values()) {
      expect(def.annotations).toMatchObject({
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
      });
      expect(String(def.description)).toMatch(/untrusted/i);
    }
  });

  test("get_brief projects stored fields plus deep links", async () => {
    const s = fakeServer();
    const { calls, impl } = fetchSpy(stored);
    registerBriefTools(s as never, z, "http://desk.example", impl);
    const out = (await s.tools.get("get_brief")!.handler({ runId: "run-1" })) as {
      content: { text: string }[];
    };
    const result = JSON.parse(out.content[0].text);
    expect(result.id).toBe("run-1");
    expect(result.briefing.headline).toBe("h");
    expect(result.trust.receiptStatus).toBe("match");
    expect(result.askUrl).toBe("http://desk.example/?run=run-1#ask");
    const call = calls[0];
    expect(call.url).toBe("http://desk.example/api/runs/run-1");
    expect(call.init.method).toBe("GET");
    expect(call.init.redirect).toBe("error");
    expect(call.init.credentials).toBe("omit");
    expect(call.init.headers).toBeUndefined(); // no auth or arbitrary headers
  });

  test("ask_brief posts a question-only JSON body", async () => {
    const s = fakeServer();
    const { calls, impl } = fetchSpy(answerPayload);
    registerBriefTools(s as never, z, "http://desk.example", impl);
    const out = (await s.tools
      .get("ask_brief")!
      .handler({ runId: "run-1", question: "  What changed?  " })) as { content: { text: string }[] };
    const result = JSON.parse(out.content[0].text);
    expect(result.answer.intent).toBe("summary");
    const call = calls[0];
    expect(call.url).toBe("http://desk.example/api/runs/run-1/ask");
    expect(call.init.method).toBe("POST");
    expect(call.init.body).toBe(JSON.stringify({ question: "What changed?" }));
    expect(call.init.headers).toEqual({ "Content-Type": "application/json" });
  });

  test("404 and 429 surface concise isError, not raw bodies", async () => {
    const s = fakeServer();
    registerBriefTools(
      s as never, z, "http://desk.example",
      fetchSpy({ error: "leaky detail", secret: "x" }, 404).impl,
    );
    const r404 = (await s.tools.get("get_brief")!.handler({ runId: "run-1" })) as {
      isError?: boolean;
      content: { text: string }[];
    };
    expect(r404.isError).toBe(true);
    expect(r404.content[0].text).toMatch(/expired|sign-in/i);
    expect(r404.content[0].text).not.toContain("leaky detail");
    expect(r404.content[0].text).not.toContain("secret");
    registerBriefTools(s as never, z, "http://desk.example", fetchSpy({}, 429).impl);
    const r429 = (await s.tools.get("ask_brief")!.handler({ runId: "run-1", question: "q" })) as {
      isError?: boolean;
      content: { text: string }[];
    };
    expect(r429.isError).toBe(true);
    expect(r429.content[0].text).toMatch(/limit/i);
  });

  test("malformed payload and thrown fetch errors never leak internals", async () => {
    const s = fakeServer();
    registerBriefTools(
      s as never, z, "http://desk.example",
      fetchSpy({ id: "run-1", note: "not-a-brief" }).impl, // fails GET shape check
    );
    const bad = (await s.tools.get("get_brief")!.handler({ runId: "run-1" })) as {
      isError?: boolean;
      content: { text: string }[];
    };
    expect(bad.isError).toBe(true);
    expect(bad.content[0].text).toMatch(/invalid|unexpected/i);
    // A throwing fetch (or any non-client error) collapses to the generic copy.
    const boom = (async () => {
      throw new Error("ECONNREFUSED db.internal 10.0.0.9:443 APIKEY=sekrit");
    }) as unknown as typeof fetch;
    registerBriefTools(s as never, z, "http://desk.example", boom);
    const down = (await s.tools.get("get_brief")!.handler({ runId: "run-1" })) as {
      isError?: boolean;
      content: { text: string }[];
    };
    expect(down.isError).toBe(true);
    expect(down.content[0].text).not.toContain("sekrit");
    expect(down.content[0].text).not.toContain("10.0.0.9");
    expect(down.content[0].text).toMatch(/could not reach|failed/i);
  });

  test("mismatched response id and receipt mismatch are refused", async () => {
    const s = fakeServer();
    registerBriefTools(s as never, z, "http://desk.example", fetchSpy({ ...stored, id: "run-2" }).impl);
    const r = (await s.tools.get("get_brief")!.handler({ runId: "run-1" })) as {
      isError?: boolean;
      content: { text: string }[];
    };
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toMatch(/unexpected/i);
    registerBriefTools(
      s as never,
      z,
      "http://desk.example",
      fetchSpy({ ...stored, trust: { receiptStatus: "mismatch" } }).impl,
    );
    const r2 = (await s.tools.get("get_brief")!.handler({ runId: "run-1" })) as {
      isError?: boolean;
      content: { text: string }[];
    };
    expect(r2.isError).toBe(true);
    expect(r2.content[0].text).toMatch(/mismatch/i);
  });

  test("schemas reject path-shaped ids and >400 questions before any IO", async () => {
    const s = fakeServer();
    const { calls, impl } = fetchSpy(stored);
    registerBriefTools(s as never, z, "http://desk.example", impl);
    const getSchema = s.tools.get("get_brief")!.def.inputSchema as {
      safeParse: (v: unknown) => { success: boolean };
    };
    for (const bad of ["../etc", "run-1/../x", "http://x", "run-1?admin", "a b", ""]) {
      expect(getSchema.safeParse({ runId: bad }).success).toBe(false);
    }
    expect(getSchema.safeParse({ runId: "sample" }).success).toBe(true);
    expect(getSchema.safeParse({ runId: "run-1", extra: 1 }).success).toBe(false); // strict
    const askSchema = s.tools.get("ask_brief")!.def.inputSchema as {
      safeParse: (v: unknown) => { success: boolean };
    };
    expect(askSchema.safeParse({ runId: "run-1", question: "x".repeat(401) }).success).toBe(false);
    expect(askSchema.safeParse({ runId: "run-1", question: "" }).success).toBe(false);
    // invalid ids throw inside the handler before fetch too
    const out = (await s.tools.get("get_brief")!.handler({ runId: "../x" })) as { isError?: boolean };
    expect(out.isError).toBe(true);
    expect(calls).toHaveLength(0);
  });
});

describe("brief-client helpers", () => {
  test("baseOrigin accepts only plain http(s) origins", () => {
    expect(baseOrigin("https://desk.example/")).toBe("https://desk.example");
    expect(baseOrigin("http://127.0.0.1:3217")).toBe("http://127.0.0.1:3217");
    for (const bad of [
      "ftp://x",
      "https://user:pw@x",
      "https://x/path",
      "https://x/?q=1",
      "https://x/#f",
      "not a url",
    ]) {
      expect(() => baseOrigin(bad)).toThrow();
    }
  });

  test("briefLinks encodes ids and validates them", () => {
    expect(briefLinks("http://d", "sample")).toEqual({
      briefUrl: "http://d/?run=sample",
      askUrl: "http://d/?run=sample#ask",
      evidenceUrl: "http://d/evidence/sample",
    });
    expect(() => briefLinks("http://d", "run-1/../x")).toThrow("Invalid run id");
    expect(() => briefLinks("http://d", undefined as never)).toThrow("Invalid run id");
    expect(RUN_ID.test("run-" + "a".repeat(100))).toBe(true);
    expect(RUN_ID.test("run-" + "a".repeat(101))).toBe(false);
  });

  test("readBrief/askBrief reject before IO on bad ids and questions", async () => {
    const { calls, impl } = fetchSpy(stored);
    await expect(readBrief("http://d", "x/y", impl)).rejects.toThrow("Invalid run id");
    await expect(askBrief("http://d", "run-1", "", impl)).rejects.toThrow(/1-400/);
    await expect(askBrief("http://d", "run-1", "x".repeat(401), impl)).rejects.toThrow(/1-400/);
    expect(calls).toHaveLength(0);
  });
});
