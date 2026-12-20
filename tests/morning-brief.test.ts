import { describe, expect, test } from "bun:test";
import { digestMarkdown, resolveDigest } from "../scripts/morning-brief.mjs";

const meeting = { subject: "Acme", meetingAt: "2026-12-02T10:00", kind: "general" };
const API = "http://internal.desk:3000";
const PUBLIC = "https://desk.example";

const briefing = {
  masthead: "General briefing — Acme",
  headline: "Acme shipped a thing",
  situation: "Acme changed in the last month.",
  tldr: "Acme shipped a thing.",
  keyDevelopments: [
    {
      headline: "Acme shipped",
      summary: "It shipped.",
      whyItMatters: "It matters.",
      sourceUrls: ["https://a.example/1"],
    },
  ],
  discussionPoints: ["Discuss the pilot."],
  openQuestions: ["What is next?"],
  talkTrack: ["Open with the launch."],
};

function doneFrame(done: unknown) {
  return `event: done\ndata: ${JSON.stringify(done)}\n\n`;
}

function sseDone(overrides: Record<string, unknown> = {}) {
  return {
    type: "done",
    briefing,
    uncertain: [],
    gate: { pass: true, score: 1, findings: [], verdictLine: "PASS — 1/1 developments traced" },
    sources: ["https://a.example/1"],
    sourceMeta: [],
    freshness: [],
    receipt: "abc123",
    runId: "run-1",
    ...overrides,
  };
}

function stored(overrides: Record<string, unknown> = {}) {
  return {
    id: "run-1",
    briefing,
    uncertain: [],
    gate: { pass: true, score: 1, findings: [], verdictLine: "PASS — 1/1" },
    sources: [],
    sourceMeta: [],
    freshness: [],
    receipt: "abc123",
    trust: { receiptStatus: "match" },
    ...overrides,
  };
}

const okFetch = (body: unknown, status = 200) =>
  (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe("resolveDigest", () => {
  test("accepts CRLF framing, prefers canonical data, links the public base", async () => {
    const canonical = stored({ briefing: { ...briefing, situation: "Canonical situation." } });
    const raw = doneFrame(sseDone()).replace(/\n/g, "\r\n");
    const r = await resolveDigest(raw, API, okFetch(canonical), PUBLIC);
    expect(r.runId).toBe("run-1");
    expect(r.done.briefing.situation).toBe("Canonical situation.");
    expect(r.links?.askUrl).toBe(`${PUBLIC}/?run=run-1#ask`);
    expect(r.links?.briefUrl).toBe(`${PUBLIC}/?run=run-1`);
    expect(r.repaired).toBe(false);
  });

  test("receipt in SSE must equal the stored receipt", async () => {
    await expect(
      resolveDigest(doneFrame(sseDone()), API, okFetch(stored({ receipt: "DIFFERENT" })), PUBLIC),
    ).rejects.toThrow(/receipt/i);
  });

  test("canonical run with a missing receipt is rejected when SSE has one", async () => {
    const s = stored({ receipt: undefined });
    delete (s as { receipt?: string }).receipt;
    await expect(
      resolveDigest(doneFrame(sseDone()), API, okFetch(s), PUBLIC),
    ).rejects.toThrow(/receipt/i);
  });

  test("mismatched stored trust rejects even when raw receipts match", async () => {
    await expect(
      resolveDigest(
        doneFrame(sseDone()),
        API,
        okFetch(stored({ trust: { receiptStatus: "mismatch" } })),
        PUBLIC,
      ),
    ).rejects.toThrow(/mismatch/i);
  });

  test("wrong stored id propagates as integrity failure, not a fallback", async () => {
    await expect(
      resolveDigest(doneFrame(sseDone()), API, okFetch(stored({ id: "run-2" })), PUBLIC),
    ).rejects.toThrow(/unexpected/i);
  });

  test("no runId falls back to the done payload with no links and no fetch", async () => {
    let calls = 0;
    const spy = (async () => {
      calls++;
      return new Response("{}", { status: 500 });
    }) as unknown as typeof fetch;
    const r = await resolveDigest(doneFrame(sseDone({ runId: undefined })), API, spy);
    expect(r.runId).toBeNull();
    expect(r.links).toBeNull();
    expect(calls).toBe(0);
    expect(r.done.briefing.headline).toBe("Acme shipped a thing");
  });

  test("transport failure keeps content but drops the link", async () => {
    const fail = (async () => new Response("nope", { status: 500 })) as unknown as typeof fetch;
    const r = await resolveDigest(doneFrame(sseDone()), API, fail, PUBLIC);
    expect(r.runId).toBeNull();
    expect(r.links).toBeNull();
    expect(r.done.briefing.headline).toBe("Acme shipped a thing");
  });

  test("done must be the terminal event", async () => {
    const trailing = doneFrame(sseDone({ runId: undefined })) + `event: stage\ndata: {}\n\n`;
    await expect(resolveDigest(trailing, API)).rejects.toThrow();
  });

  test("rejects error frames, empty briefs, failed gates, malformed and mismatched", async () => {
    const errFrame = `event: error\ndata: ${JSON.stringify({ type: "error", message: "crew blew up" })}\n\n`;
    await expect(resolveDigest(errFrame + doneFrame(sseDone()), API)).rejects.toThrow(/crew blew up/);
    const malformedErr = `event: error\ndata: {oops\n\n`;
    await expect(resolveDigest(malformedErr + doneFrame(sseDone()), API)).rejects.toThrow();
    await expect(resolveDigest(doneFrame(null), API)).rejects.toThrow();
    await expect(
      resolveDigest(doneFrame(sseDone({ briefing: { ...briefing, keyDevelopments: [] }, runId: undefined })), API),
    ).rejects.toThrow(/retained/i);
    const badGate = { pass: false, verdictLine: "FAIL — no traced developments" };
    await expect(resolveDigest(doneFrame(sseDone({ gate: badGate })), API)).rejects.toThrow(/gate/i);
    await expect(
      resolveDigest(doneFrame(sseDone({ trust: { receiptStatus: "mismatch" }, runId: undefined })), API),
    ).rejects.toThrow(/mismatch/i);
  });

  test("a bare error frame with no data still rejects", async () => {
    const raw = `event: error\n\n` + doneFrame(sseDone({ runId: undefined }));
    await expect(resolveDigest(raw, API)).rejects.toThrow();
  });

  test("canonical FAIL and empty or non-array retained reject even when SSE is valid", async () => {
    await expect(
      resolveDigest(
        doneFrame(sseDone()),
        API,
        okFetch(stored({ gate: { pass: false, verdictLine: "FAIL — untraced" } })),
        PUBLIC,
      ),
    ).rejects.toThrow(/gate/i);
    await expect(
      resolveDigest(
        doneFrame(sseDone()),
        API,
        okFetch(stored({ briefing: { ...briefing, keyDevelopments: [] } })),
        PUBLIC,
      ),
    ).rejects.toThrow(/retained/i);
    await expect(
      resolveDigest(
        doneFrame(sseDone()),
        API,
        okFetch(stored({ briefing: { ...briefing, keyDevelopments: "not-an-array" } })),
        PUBLIC,
      ),
    ).rejects.toThrow();
  });

  test("canonical REPAIRED verdict is validated on the stored run too", async () => {
    const canonical = stored({
      gate: { pass: false, verdictLine: "REPAIRED — 1/3 developments retained" },
      uncertain: [{ headline: "Shaky claim", summary: "untraced" }],
    });
    const r = await resolveDigest(doneFrame(sseDone()), API, okFetch(canonical), PUBLIC);
    expect(r.repaired).toBe(true);
  });
});

describe("digestMarkdown", () => {
  test("includes ask/open links and a supported sample question only with a runId", async () => {
    const r = await resolveDigest(doneFrame(sseDone()), API, okFetch(stored()), PUBLIC);
    const md = digestMarkdown(meeting, r);
    expect(md).toContain("**Gate:**");
    expect(md).toContain(`[Ask this brief](${PUBLIC}/?run=run-1#ask)`);
    expect(md).toContain(`[Open full brief](${PUBLIC}/?run=run-1)`);
    expect(md).toContain('Try asking: "What should I ask?"');
    expect(md).toContain("Acme shipped a thing");
    const noLinks = digestMarkdown(
      meeting,
      await resolveDigest(doneFrame(sseDone({ runId: undefined })), API),
    );
    expect(noLinks).not.toContain("Ask this brief](");
    expect(noLinks).toContain("Acme shipped a thing");
  });

  test("REPAIRED drafts are labeled with retained and uncertain counts", async () => {
    const canonical = stored({
      gate: { pass: false, verdictLine: "REPAIRED — 1/3 developments retained" },
      uncertain: [{ headline: "Shaky claim", summary: "untraced" }],
    });
    const r = await resolveDigest(doneFrame(sseDone()), API, okFetch(canonical), PUBLIC);
    const md = digestMarkdown(meeting, r);
    expect(md).toMatch(/repaired draft — 1 development\(s\) retained, 1 moved to uncertain/i);
  });

  test("links never carry notes or other private text", async () => {
    const r = await resolveDigest(
      doneFrame(sseDone({ runId: "run-9" })),
      API,
      okFetch(stored({ id: "run-9" })),
      PUBLIC,
    );
    const md = digestMarkdown({ ...meeting, notes: "SECRET_ATTENDEE_LIST" }, r);
    expect(md).not.toContain("SECRET_ATTENDEE_LIST");
    expect(r.links?.askUrl).toBe(`${PUBLIC}/?run=run-9#ask`);
  });
});
