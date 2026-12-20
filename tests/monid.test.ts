import { afterEach, describe, expect, test, mock } from "bun:test";
import { lookupPublicSource, MonidError } from "@/lib/monid";
import { PublicLookup, youtubeId } from "@/lib/public-sources";

// WorkOS loads Next's server-only runtime. Never sign in from a fixture.
mock.module("@workos-inc/authkit-nextjs", () => ({ withAuth: async () => ({ user: null }) }));
const { POST } = await import("@/app/api/public-sources/route");

// Fixture tests only — no live Monid calls anywhere in the suite.
// Inspect responses use the real OpenAPI shape: the endpoint detail object
// at top level, no `tool` wrapper.

const KEY = "test-key";

const okInspect = (properties: Record<string, unknown>, required: string[] = [], extra: Record<string, unknown> = {}) =>
  ({
    provider: "sft",
    endpoint: "/free/youtube/transcript",
    price: { type: "PER_CALL", amount: { currency: "USD", value: 0 } },
    tags: ["free"],
    input: { body: { type: "object", properties, required } },
    ...extra,
  }) as unknown;

const okRun = (output: unknown, extra: Record<string, unknown> = {}) => ({
  status: "COMPLETED",
  providerResponse: { httpStatus: 200 },
  cost: { currency: "USD", value: 0 },
  output,
  ...extra,
});

const responder = (bodies: unknown[]) => {
  const calls: { url: string; body: unknown }[] = [];
  const send = (async (_url: string | URL, init?: RequestInit) => {
    calls.push({ url: String(_url), body: JSON.parse(String(init?.body ?? "null")) });
    const body = bodies[calls.length - 1];
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
  return { send, calls };
};

const SEGMENTS = [
  { startMs: 767_000, text: "Most teams finish standard setup in an afternoon." },
  { startMs: 779_000, text: "Custom integrations follow a different process." },
];

describe("youtubeId", () => {
  test("accepts bare id and the canonical link shapes only", () => {
    const id = "dQw4w9WgXcQ";
    expect(youtubeId(id)).toBe(id);
    expect(youtubeId(`https://www.youtube.com/watch?v=${id}`)).toBe(id);
    expect(youtubeId(`https://youtube.com/watch?v=${id}&t=12`)).toBe(id);
    expect(youtubeId(`https://m.youtube.com/watch?v=${id}`)).toBe(id);
    expect(youtubeId(`https://www.youtube.com/shorts/${id}`)).toBe(id);
    expect(youtubeId(`https://youtu.be/${id}?t=42`)).toBe(id);
  });
  test("rejects everything else — no credentials, ports, http, lookalikes", () => {
    expect(youtubeId("https://evil.com/watch?v=dQw4w9WgXcQ")).toBeNull();
    expect(youtubeId("https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ")).toBeNull();
    expect(youtubeId("http://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBeNull();
    expect(youtubeId("https://user:pw@youtube.com/watch?v=dQw4w9WgXcQ")).toBeNull();
    expect(youtubeId("https://youtube.com:8443/watch?v=dQw4w9WgXcQ")).toBeNull();
    expect(youtubeId("short")).toBeNull();
    expect(youtubeId("dQw4w9WgXcQ1")).toBeNull();
    expect(youtubeId("javascript:alert(1)")).toBeNull();
  });
});

describe("lookupPublicSource — caption", () => {
  const req = { kind: "caption", videoId: "dQw4w9WgXcQ" } as const;

  test("inspect → run at maxCost 0, returns capped segments", async () => {
    const { send, calls } = responder([
      okInspect({ videoId: { type: "string" } }, ["videoId"]),
      okRun({ videoId: "dQw4w9WgXcQ", segments: SEGMENTS }),
    ]);
    const r = await lookupPublicSource(req, KEY, send);
    expect(r.kind).toBe("caption");
    expect(r).toMatchObject({ videoId: "dQw4w9WgXcQ" });
    if (r.kind === "caption") expect(r.segments).toHaveLength(2);
    expect(calls).toHaveLength(2);
    expect(calls[0].url).toBe("https://api.monid.ai/v1/inspect");
    // the inspect request IS the tool reference — no wrapper, no user data
    expect(calls[0].body).toEqual({ provider: "sft", endpoint: "/free/youtube/transcript" });
    expect(calls[1].url).toBe("https://api.monid.ai/v1/run");
    const runBody = calls[1].body as Record<string, unknown>;
    expect(runBody.maxCost).toBe(0);
    expect(runBody.provider).toBe("sft");
    expect((runBody.input as { body: unknown }).body).toEqual({ videoId: "dQw4w9WgXcQ" });
  });

  test("url-style schema field gets the canonical watch URL", async () => {
    const { send, calls } = responder([
      okInspect({ url: { type: "string" } }, ["url"]),
      okRun({ videoId: "dQw4w9WgXcQ", segments: SEGMENTS }),
    ]);
    await lookupPublicSource(req, KEY, send);
    expect((calls[1].body as { input: { body: unknown } }).input.body).toEqual({
      url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    });
  });

  test("fail closed: nonzero price, metered, extra fee fields, no free tag, wrong tool", async () => {
    const good = okInspect({ videoId: { type: "string" } }, ["videoId"]) as Record<string, unknown>;
    for (const price of [
      { type: "PER_CALL", amount: { currency: "USD", value: 0.01 } },
      { type: "METERED", amount: { currency: "USD", value: 0 } },
      { type: "PER_CALL", amount: { currency: "EUR", value: 0 } },
      { type: "PER_CALL", amount: { currency: "USD", value: 0 }, tier: "free" },
    ]) {
      const { send, calls } = responder([{ ...good, price }]);
      await expect(lookupPublicSource(req, KEY, send)).rejects.toBeInstanceOf(MonidError);
      expect(calls).toHaveLength(1); // never reaches run
    }
    const noTag = responder([{ ...good, tags: ["paid"] }]);
    await expect(lookupPublicSource(req, KEY, noTag.send)).rejects.toThrow();
    expect(noTag.calls).toHaveLength(1);
    // a different endpoint entirely — wrapped/nested shapes are not unwrapped
    const wrongTool = responder([{ tool: good }]);
    await expect(lookupPublicSource(req, KEY, wrongTool.send)).rejects.toThrow();
    expect(wrongTool.calls).toHaveLength(1);
    const wrongEndpoint = responder([{ ...good, endpoint: "/paid/youtube/transcript" }]);
    await expect(lookupPublicSource(req, KEY, wrongEndpoint.send)).rejects.toThrow();
    expect(wrongEndpoint.calls).toHaveLength(1);
  });

  test("fail closed: ambiguous or missing input fields, unknown required", async () => {
    for (const [props, required] of [
      [{ videoId: { type: "string" }, url: { type: "string" } }, []], // ambiguous
      [{ transcript: { type: "string" } }, ["transcript"]], // unknown field name
      [{ videoId: { type: "string" }, extra: { type: "string" } }, ["extra"]], // unsatisfiable required
      [{ videoId: { type: "number" } }, ["videoId"]], // wrong type
    ] as const) {
      const { send, calls } = responder([okInspect(props, [...required])]);
      await expect(lookupPublicSource(req, KEY, send)).rejects.toThrow();
      expect(calls).toHaveLength(1);
    }
  });

  test("malformed required list and required path fields fail closed", async () => {
    const { send: s1, calls: c1 } = responder([
      okInspect({ videoId: { type: "string" } }, undefined as never, {
        input: { body: { type: "object", properties: { videoId: { type: "string" } }, required: "videoId" } },
      }),
    ]);
    await expect(lookupPublicSource(req, KEY, s1)).rejects.toThrow();
    expect(c1).toHaveLength(1);
    const { send: s2, calls: c2 } = responder([
      okInspect({ videoId: { type: "string" } }, ["videoId"], {
        input: {
          pathParams: { required: ["tenant"] },
          body: { type: "object", properties: { videoId: { type: "string" } }, required: ["videoId"] },
        },
      }),
    ]);
    await expect(lookupPublicSource(req, KEY, s2)).rejects.toThrow();
    expect(c2).toHaveLength(1);
  });

  test("run failures: blocked, incomplete, bad upstream, wrong video, nonzero cost", async () => {
    const ins = okInspect({ videoId: { type: "string" } }, ["videoId"]);
    const runs = [
      { status: "BLOCKED" },
      { status: "RUNNING" },
      { status: "COMPLETED", providerResponse: { httpStatus: 500 } },
      { status: "COMPLETED", providerResponse: { httpStatus: 200 }, output: { videoId: "other123abc", segments: SEGMENTS } },
      { status: "COMPLETED", providerResponse: { httpStatus: 200 }, cost: { currency: "USD", value: 0.5 }, output: { videoId: "dQw4w9WgXcQ", segments: SEGMENTS } },
      { status: "COMPLETED", providerResponse: { httpStatus: 200 }, output: { videoId: "dQw4w9WgXcQ", segments: [] } },
      { status: "COMPLETED", providerResponse: { httpStatus: 200 }, output: { segments: SEGMENTS } }, // no videoId
    ];
    for (const run of runs) {
      const { send } = responder([ins, run]);
      await expect(lookupPublicSource(req, KEY, send)).rejects.toThrow();
    }
  });

  test("malformed segments dropped; oversized text capped", async () => {
    const { send } = responder([
      okInspect({ videoId: { type: "string" } }, ["videoId"]),
      okRun({
        videoId: "dQw4w9WgXcQ",
        segments: [
          { startMs: -5, text: "bad" },
          { startMs: 1.5, text: "bad" },
          { startMs: 100, text: "" },
          { startMs: 100, text: "x".repeat(900) },
        ],
      }),
    ]);
    const r = await lookupPublicSource(req, KEY, send);
    if (r.kind === "caption") {
      expect(r.segments).toHaveLength(1);
      expect(r.segments[0].text).toHaveLength(512);
    }
  });
});

describe("lookupPublicSource — post", () => {
  const req = { kind: "post", query: "onboarding setup time" } as const;
  const postInspect = {
    provider: "sft",
    endpoint: "/free/reddit/search",
    price: { type: "PER_CALL", amount: { currency: "USD", value: 0 } },
    tags: ["free"],
    input: { body: { type: "object", properties: { query: { type: "string" }, limit: { type: "number" } }, required: ["query"] } },
  };

  test("query + limit sent; canonical reddit links only, capped at 5", async () => {
    const posts = [
      { id: "abc1", url: "https://www.reddit.com/r/sysadmin/comments/abc1/title/?x=1#frag", title: "Setup took us a week", text: "Approval alone took days.", postedAt: "2026-11-01T14:22:00Z" },
      { id: "bad2", url: "https://evil.example.com/r/x/comments/bad2", title: "offsite link", text: "nope" },
      { url: "javascript:alert(1)", title: "unsafe" },
      { id: "nolink", title: "permalink built from id" },
      { id: "p5", url: "https://reddit.com/r/a/comments/p5", title: "fifth valid post" },
      { id: "p6", url: "https://reddit.com/r/a/comments/p6", title: "sixth" },
      { id: "p7", title: "over the cap" },
    ];
    const { send, calls } = responder([postInspect, okRun({ posts })]);
    const r = await lookupPublicSource(req, KEY, send);
    expect(r.kind).toBe("post");
    const runBody = calls[1].body as { input: { body: unknown } };
    expect(runBody.input.body).toEqual({ query: "onboarding setup time", limit: 5 });
    if (r.kind === "post") {
      expect(r.posts).toHaveLength(5); // unsafe excluded, p7 capped
      expect(r.posts[0].url).toBe("https://www.reddit.com/r/sysadmin/comments/abc1/title/");
      expect(r.posts[1].url).toBe("https://www.reddit.com/comments/bad2");
      // postedAt normalizes to YYYY-MM-DD so evidence freshness parses it
      expect(r.posts[0].published).toBe("2026-11-01");
      expect(r.posts[3]).toMatchObject({ url: "https://reddit.com/r/a/comments/p5" });
      expect(r.posts[4].url).toBe("https://reddit.com/r/a/comments/p6");
      expect(r.posts.some((p) => p.url === "https://www.reddit.com/comments/nolink")).toBe(true);
    }
  });

  test("integer limit accepted; absent limit omitted and non-numeric rejected", async () => {
    const intLimit = responder([
      { ...postInspect, input: { body: { type: "object", properties: { query: { type: "string" }, limit: { type: "integer" } }, required: ["query"] } } },
      okRun({ posts: [{ id: "x1", url: "https://reddit.com/r/a/comments/x1", title: "t" }] }),
    ]);
    const r = await lookupPublicSource(req, KEY, intLimit.send);
    expect((intLimit.calls[1].body as { input: { body: { limit?: number } } }).input.body.limit).toBe(5);
    expect(r.kind).toBe("post");
    const noLimit = responder([
      { ...postInspect, input: { body: { type: "object", properties: { query: { type: "string" } }, required: ["query"] } } },
      okRun({ posts: [{ id: "x1", url: "https://reddit.com/r/a/comments/x1", title: "t" }] }),
    ]);
    await lookupPublicSource(req, KEY, noLimit.send);
    expect((noLimit.calls[1].body as { input: { body: unknown } }).input.body).toEqual({ query: "onboarding setup time" });
    const badLimit = responder([
      { ...postInspect, input: { body: { type: "object", properties: { query: { type: "string" }, limit: { type: "string" } }, required: ["query"] } } },
    ]);
    await expect(lookupPublicSource(req, KEY, badLimit.send)).rejects.toThrow();
    expect(badLimit.calls).toHaveLength(1);
  });

  test("missing required field or wrong tool fails before run", async () => {
    const missing = responder([
      { ...postInspect, input: { body: { type: "object", properties: { query: { type: "string" } }, required: ["subreddit"] } } },
    ]);
    await expect(lookupPublicSource(req, KEY, missing.send)).rejects.toThrow();
    expect(missing.calls).toHaveLength(1);
    const wrong = responder([{ ...postInspect, provider: "other" }]);
    await expect(lookupPublicSource(req, KEY, wrong.send)).rejects.toThrow();
    expect(wrong.calls).toHaveLength(1);
  });

  test("no usable posts is an explicit failure", async () => {
    const { send } = responder([postInspect, okRun({ posts: [{ title: "x" }] })]);
    await expect(lookupPublicSource(req, KEY, send)).rejects.toThrow(/posts/i);
  });
});

describe("/api/public-sources route", () => {
  const env = { ...process.env };
  afterEach(() => {
    process.env = { ...env };
  });

  const req = (over: Record<string, string> = {}, body = '{"kind":"post","query":"ab"}', url = "http://127.0.0.1:3217/api/public-sources") =>
    new Request(url, {
      method: "POST",
      headers: { "content-type": "application/json", origin: "http://127.0.0.1:3217", host: new URL(url).host, ...over },
      body,
    });

  test("disabled without DOORKNOCK_MONID=1 → 503, no upstream", async () => {
    delete process.env.DOORKNOCK_MONID;
    delete process.env.MONID_API_KEY;
    const res = await POST(req());
    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  test("missing configured origin → 403; wrong origin → 403", async () => {
    process.env.DOORKNOCK_MONID = "1";
    process.env.MONID_API_KEY = "k";
    delete process.env.DOORKNOCK_MONID_ORIGIN;
    expect((await POST(req())).status).toBe(403);
    process.env.DOORKNOCK_MONID_ORIGIN = "http://127.0.0.1:3217";
    expect((await POST(req({ origin: "http://evil.example" }))).status).toBe(403);
    expect((await POST(req({ origin: "http://127.0.0.1:9999" }))).status).toBe(403);
    // request URL host (what Next exposes as the Host header) must match too
    expect((await POST(req({}, '{"kind":"post","query":"ab"}', "http://127.0.0.1:9999/api/public-sources"))).status).toBe(403);
    // a remote forwarded client is rejected on the loopback path
    expect((await POST(req({ "x-forwarded-for": "1.2.3.4" }))).status).toBe(403);
    expect((await POST(req({ "x-forwarded-host": "evil.example" }))).status).toBe(403);
  });

  test("Next's own loopback forwarding headers do not block — malformed body still 400", async () => {
    process.env.DOORKNOCK_MONID = "1";
    process.env.MONID_API_KEY = "k";
    process.env.DOORKNOCK_MONID_ORIGIN = "http://127.0.0.1:3217";
    const loopback = {
      "x-forwarded-for": "127.0.0.1",
      "x-forwarded-host": "127.0.0.1:3217",
    };
    // authorized passes, payload checks still run — bad content-type and
    // malformed JSON are 400, not 403, and nothing goes upstream
    expect((await POST(req({ ...loopback, "content-type": "text/plain" }))).status).toBe(400);
    expect((await POST(req(loopback, "not json"))).status).toBe(400);
    expect((await POST(req(loopback, '{"kind":"caption","videoId":"<script>"}'))).status).toBe(400);
    expect((await POST(req({}, `{"kind":"post","query":"${"x".repeat(2000)}"}`))).status).toBe(400);
  });
});

describe("PublicLookup schema", () => {
  test("accepts the two documented shapes only", () => {
    expect(PublicLookup.safeParse({ kind: "caption", videoId: "dQw4w9WgXcQ" }).success).toBe(true);
    expect(PublicLookup.safeParse({ kind: "post", query: "setup" }).success).toBe(true);
    expect(PublicLookup.safeParse({ kind: "caption", videoId: "dQw4w9WgXcQ", extra: 1 }).success).toBe(false);
    expect(PublicLookup.safeParse({ kind: "post", query: "x" }).success).toBe(false);
    expect(PublicLookup.safeParse({ kind: "other" }).success).toBe(false);
  });
});
