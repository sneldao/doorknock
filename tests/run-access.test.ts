import { describe, expect, test } from "bun:test";

// Force the in-memory fallback and signed-out mode: a developer's
// .env.local may point CONVEX_URL/WORKOS at real services. Env is read
// lazily at call time, so deleting here is effective.
delete process.env.CONVEX_URL;
delete process.env.NEXT_PUBLIC_CONVEX_URL;
delete process.env.WORKOS_CLIENT_ID;
delete process.env.DOORKNOCK_RUN_KEY;
process.env.KANE_VERIFY = "off";

import { GET as listGet } from "../src/app/api/runs/route";
import { GET as runGet } from "../src/app/api/runs/[id]/route";
import { POST as askPost } from "../src/app/api/runs/[id]/ask/route";
import { POST as verifyPost } from "../src/app/api/verify/route";
import { POST as briefPost } from "../src/app/api/brief/route";
import { canReadRun, readableRun, readBrief } from "../src/lib/run-access";
import { saveRun, type StoredRun } from "../src/lib/runs";
import type { Briefing } from "../src/lib/types";

function stored(id: string, userId?: string): StoredRun {
  const briefing = {
    masthead: `General briefing — ${id}`,
    headline: `${id} private headline about a pilot`,
    situation: `${id} has changed materially in the last month.`,
    keyDevelopments: [],
    discussionPoints: ["Ask about the raise.", "Ask about hiring."],
    openQuestions: ["What is next?", "Who decides?"],
  } as unknown as Briefing;
  return {
    id,
    request: { subject: id, meetingAt: "2026-12-01T10:00", kind: "general", notes: "private note" },
    briefing,
    uncertain: [],
    gate: { pass: true, score: 1, findings: [], verdictLine: "PASS" },
    sources: [],
    sourceMeta: [],
    rounds: [],
    context: id,
    today: "2026-11-30",
    createdAt: Date.now(),
    userId,
  };
}

const params = (id: string) => ({ params: Promise.resolve({ id }) });
const post = (body: unknown, ip = "10.0.0.1") =>
  new Request("http://test/api", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": ip },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

describe("canReadRun / readableRun (signed-out mode)", () => {
  test("predicate: owner vs wrong user vs guest", () => {
    const priv = { userId: "user-1" };
    expect(canReadRun(priv, "user-1")).toBe(true);
    expect(canReadRun(priv, "user-2")).toBe(false);
    expect(canReadRun(priv, undefined)).toBe(false);
    expect(canReadRun({}, undefined)).toBe(true);
  });

  test("guest cannot read an owned run", async () => {
    await saveRun(stored("priv-run", "user-1"));
    expect(await readableRun("priv-run")).toBeNull();
  });

  test("guest reads a public run and the sample brief", async () => {
    await saveRun(stored("pub-run"));
    expect((await readableRun("pub-run"))?.id).toBe("pub-run");
    expect((await readBrief("sample"))?.briefing.masthead).toContain("Anthropic");
  });
});

describe("GET /api/runs", () => {
  test("lists public summaries only, without owner ids", async () => {
    await saveRun(stored("list-priv", "user-1"));
    await saveRun(stored("list-pub"));
    const res = await listGet();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("no-store");
    const body = (await res.json()) as { runs: Record<string, unknown>[] };
    const ids = body.runs.map((r) => r.id);
    expect(ids).toContain("list-pub");
    expect(ids).not.toContain("list-priv");
    for (const r of body.runs) {
      expect("userId" in r).toBe(false);
      expect(JSON.stringify(r)).not.toContain("user-1");
    }
  });
});

describe("GET /api/runs/[id]", () => {
  test("public run returns projected fields + trust, canVerify off without Kane", async () => {
    await saveRun(stored("get-pub"));
    const res = await runGet(new Request("http://test"), params("get-pub"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.id).toBe("get-pub");
    expect(body.trust).toBeTruthy();
    expect(body.canVerify).toBe(false);
    expect("userId" in body).toBe(false);
    expect("request" in body).toBe(false);
    expect(JSON.stringify(body)).not.toContain("private note");
  });

  test("owned run is invisible to a guest", async () => {
    await saveRun(stored("get-priv", "user-1"));
    const res = await runGet(new Request("http://test"), params("get-priv"));
    expect(res.status).toBe(404);
  });

  test("sample brief is served archived without providers", async () => {
    const res = await runGet(new Request("http://test"), params("sample"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.id).toBe("sample");
    expect(body.canVerify).toBe(false);
  });

  test("missing run 404s", async () => {
    const res = await runGet(new Request("http://test"), params("nope"));
    expect(res.status).toBe(404);
  });
});

describe("POST /api/runs/[id]/ask", () => {
  test("answers a real question over a public run", async () => {
    await saveRun(stored("ask-pub"));
    const res = await askPost(post({ question: "give me the summary" }), params("ask-pub"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { id: string; answer: { intent: string }; trust: unknown };
    expect(body.id).toBe("ask-pub");
    expect(body.answer.intent).toBe("summary");
    expect(body.trust).toBeTruthy();
  });

  test("owned run is invisible to a guest", async () => {
    await saveRun(stored("ask-priv", "user-1"));
    const res = await askPost(post({ question: "summary?" }), params("ask-priv"));
    expect(res.status).toBe(404);
  });

  test("invalid bodies are rejected", async () => {
    await saveRun(stored("ask-val"));
    const p = params("ask-val");
    expect((await askPost(post("not json"), p)).status).toBe(400);
    expect((await askPost(post({}), p)).status).toBe(400);
    expect((await askPost(post({ question: "" }), p)).status).toBe(400);
    expect((await askPost(post({ question: "x".repeat(401) }), p)).status).toBe(400);
    expect((await askPost(post({ question: "hi", userId: "user-1" }), p)).status).toBe(400);
    expect((await askPost(post({ question: "hi", extra: 1 }), p)).status).toBe(400);
  });

  test("per-IP quota returns 429 with Retry-After", async () => {
    await saveRun(stored("ask-quota"));
    const ip = "10.9.9.9";
    let last: Response | null = null;
    for (let i = 0; i < 61; i++) {
      last = await askPost(post({ question: "summary?" }, ip), params("ask-quota"));
    }
    expect(last!.status).toBe(429);
    expect(Number(last!.headers.get("retry-after"))).toBeGreaterThan(0);
  });
});

describe("POST /api/verify", () => {
  test("guest gets 404 on an owned run (no existence leak)", async () => {
    await saveRun(stored("ver-priv", "user-1"));
    const res = await verifyPost(post({ runId: "ver-priv" }));
    expect(res.status).toBe(404);
  });

  test("missing run 404s, null and non-string bodies 400", async () => {
    expect((await verifyPost(post({ runId: "ver-missing" }))).status).toBe(404);
    expect((await verifyPost(post("null"))).status).toBe(400);
    expect((await verifyPost(post({ runId: 42 }))).status).toBe(400);
  });
});

describe("POST /api/brief", () => {
  test("requireSignIn without a session is refused 401 before any work", async () => {
    const res = await briefPost(
      post({
        subject: "Acme",
        meetingAt: "2026-12-02T10:00",
        kind: "general",
        notes: "",
        requireSignIn: true,
      }),
    );
    expect(res.status).toBe(401);
  });

  test("invalid request body is 400 before provider checks", async () => {
    const res = await briefPost(post({ subject: "", meetingAt: 5, kind: "space" }));
    expect(res.status).toBe(400);
  });
});

describe("storage not configured (Convex URL without DOORKNOCK_RUN_KEY)", () => {
  test("all run routes 503 before backend calls; sample stays readable", async () => {
    process.env.CONVEX_URL = "https://unreachable.convex.cloud";
    try {
      expect((await listGet()).status).toBe(503);
      expect((await runGet(new Request("http://test"), params("x"))).status).toBe(503);
      expect((await askPost(post({ question: "summary?" }), params("x"))).status).toBe(503);
      expect((await verifyPost(post({ runId: "x" }))).status).toBe(503);
      expect(
        (
          await briefPost(
            post({ subject: "Acme", meetingAt: "2026-12-02T10:00", kind: "general", notes: "" }),
          )
        ).status,
      ).toBe(503);
      const res = await runGet(new Request("http://test"), params("sample"));
      expect(res.status).toBe(200);
      const err = (await (await listGet()).json()) as { error?: string };
      expect(err.error).toContain("DOORKNOCK_RUN_KEY");
    } finally {
      delete process.env.CONVEX_URL;
    }
  });
});
