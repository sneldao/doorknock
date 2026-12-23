import { describe, expect, test } from "bun:test";
import { digestMarkdown, loadDeliverable, resolveDigest, selectDueMeetings, verifyWithKane } from "../scripts/morning-brief.mjs";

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

describe("verifyWithKane — enforced browser verification in the send path", () => {
  const verifyFrame = (terminal: unknown) =>
    `event: verifyDone\ndata: ${JSON.stringify(terminal)}\n\n`;
  const passed = {
    type: "verifyDone",
    runId: "run-1",
    verdict: { status: "passed", summary: "All checks passed.", durationSec: 88, credits: 41 },
    repairs: 0,
  };
  const verifyFetch = (body: string, status = 200) =>
    (async () => new Response(body, { status })) as unknown as typeof fetch;

  test("returns the terminal verdict and raw stream on a pass", async () => {
    const raw = verifyFrame(passed);
    const r = await verifyWithKane(API, "run-1", verifyFetch(raw));
    expect(r.terminal.verdict.status).toBe("passed");
    expect(r.terminal.repairs).toBe(0);
    expect(r.raw).toBe(raw);
  });

  test("a failed verdict comes back for the caller's refusal decision", async () => {
    const failed = {
      ...passed,
      verdict: { status: "failed", summary: "Sources section missing.", oneLiner: "no sources" },
    };
    const r = await verifyWithKane(API, "run-1", verifyFetch(verifyFrame(failed)));
    expect(r.terminal.verdict.status).toBe("failed");
  });

  test("503 means Kane is unavailable and the error names the escape hatch", async () => {
    const unavailable = verifyFetch(JSON.stringify({ error: "Kane verification is unavailable on this host" }), 503);
    await expect(verifyWithKane(API, "run-1", unavailable)).rejects.toThrow(/BRIEF_KANE_VERIFY=off/);
  });

  test("stream error frames throw", async () => {
    const raw = `event: error\ndata: ${JSON.stringify({ type: "error", message: "browser exploded" })}\n\n`;
    await expect(verifyWithKane(API, "run-1", verifyFetch(raw))).rejects.toThrow(/browser exploded/);
  });

  test("a stream without a terminal verifyDone throws", async () => {
    const raw = `event: stage\ndata: ${JSON.stringify({ type: "stage", agent: "KANE", stage: "watching" })}\n\n`;
    await expect(verifyWithKane(API, "run-1", verifyFetch(raw))).rejects.toThrow(/terminal/);
  });
});

describe("loadDeliverable — canonical run behind a Kane-passed id", () => {
  test("validates the stored run and links the public base", async () => {
    const r = await loadDeliverable(API, "run-1", okFetch(stored()), PUBLIC);
    expect(r.links?.briefUrl).toBe(`${PUBLIC}/?run=run-1`);
    expect(r.links?.evidenceUrl).toBe(`${PUBLIC}/evidence/run-1`);
    expect(r.repaired).toBe(false);
  });

  test("a red stored run is not deliverable even when Kane passed it", async () => {
    const red = stored({ gate: { pass: false, verdictLine: "REJECT — 0/1 traced" } });
    await expect(loadDeliverable(API, "run-1", okFetch(red), PUBLIC)).rejects.toThrow(/gate did not pass/);
  });
});

describe("digestMarkdown — verification evidence lines", () => {
  test("carries the Kane verdict, cost and evidence link when verification ran", async () => {
    const r = await resolveDigest(doneFrame(sseDone()), API, okFetch(stored()), PUBLIC);
    const withKane = {
      ...r,
      kane: { status: "passed", durationSec: 88, credits: 41, repairs: 1 },
    };
    const md = digestMarkdown(meeting, withKane);
    expect(md).toContain("**Browser verification:** Kane PASS (88s, 41 credits) — after 1 repair(s)");
    expect(md).toContain(`[Evidence](${PUBLIC}/evidence/run-1)`);
  });

  test("no verification line when Kane never ran", async () => {
    const r = await resolveDigest(doneFrame(sseDone()), API, okFetch(stored()), PUBLIC);
    const md = digestMarkdown(meeting, r);
    expect(md).not.toContain("Browser verification");
  });
});

describe("selectDueMeetings — cron cost-safety", () => {
  const NOW = Date.parse("2026-12-24T13:00:00Z");
  const H = 60 * 60 * 1000;
  const watch = (id: string, lastRunAt?: number) => ({
    subject: id,
    kind: "general",
    notes: "",
    watchId: id,
    ...(lastRunAt !== undefined ? { lastRunAt } : {}),
  });

  test("watchlist item run 8h ago is skipped; one run 21h ago is due", () => {
    const due = selectDueMeetings([watch("recent", NOW - 8 * H), watch("stale", NOW - 21 * H)], NOW);
    expect(due.map((m) => m.subject)).toEqual(["stale"]);
  });

  test("never-run watchlist item is due and gets a synthesised meetingAt", () => {
    const due = selectDueMeetings([watch("fresh")], NOW);
    expect(due).toHaveLength(1);
    expect(due[0].meetingAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
  });

  test("file-agenda entries pass through untouched even with no watchId", () => {
    const file = { subject: "Acme", meetingAt: "2026-12-24T15:00", kind: "partnership" };
    const due = selectDueMeetings([file], NOW);
    expect(due[0]).toEqual(file);
  });

  test("dedup filters before the max cap so skipped items cannot starve due ones", () => {
    const items = [watch("a", NOW - 1 * H), watch("b", NOW - 2 * H), watch("c"), watch("d")];
    const due = selectDueMeetings(items, NOW, 2);
    expect(due.map((m) => m.subject)).toEqual(["c", "d"]);
  });

  test("empty input yields nothing due", () => {
    expect(selectDueMeetings([], NOW)).toEqual([]);
  });
});
