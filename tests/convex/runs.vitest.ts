// In-process verification of the Convex run-store model — no deployment,
// no real env. Filenamed .vitest.ts so `bun test` skips it; run via
// `bun run test:convex` (vitest, edge-runtime).
import { convexTest } from "convex-test";
import { it, expect, vi, afterEach } from "vitest";
import schema from "../../convex/schema";
import { api, internal } from "../../convex/_generated/api";
import photon from "@photon-ai/convex/test";

const modules = import.meta.glob("../../convex/**/*.{ts,js}");
const serverKey = "fixture-only-doorknock-key";

afterEach(() => vi.unstubAllEnvs());

function doc(runId: string, userId?: string) {
  return {
    runId,
    request: { subject: runId, meetingAt: "2026-12-01T10:00", kind: "general", notes: "" },
    briefing: {
      masthead: `Briefing — ${runId}`,
      headline: `${runId} headline`,
      situation: "s",
      keyDevelopments: [],
      discussionPoints: [],
      openQuestions: [],
    },
    uncertain: [],
    gate: { pass: true, score: 1, findings: [], verdictLine: "PASS" },
    sources: [],
    sourceMeta: [],
    freshness: [],
    receipt: "receipt-" + runId,
    rounds: [],
    context: runId,
    today: "2026-11-30",
    createdAt: Date.now(),
    ...(userId ? { userId } : {}),
  };
}

async function seeded() {
  vi.stubEnv("DOORKNOCK_RUN_KEY", serverKey);
  const t = convexTest(schema, modules);
  photon.register(t);
  await t.mutation(api.runs.saveRun, { serverKey, doc: doc("guest-run") });
  await t.mutation(api.runs.saveRun, { serverKey, doc: doc("owner-run", "owner") });
  return t;
}

it("keyed read/write happy path returns the stored document", async () => {
  const t = await seeded();
  const got = await t.query(api.runs.getRun, { serverKey, runId: "guest-run" });
  expect(got?.briefing.headline).toBe("guest-run headline");
  const list = await t.query(api.runs.listRuns, { serverKey });
  expect(list.map((d) => d.runId).sort()).toEqual(["guest-run", "owner-run"]);
});

it("deskRevision is public and returns anonymous runIds only", async () => {
  const t = await seeded();
  // unauthenticated caller — no identity, no key needed by design
  const ids = await t.query(api.runs.deskRevision, {});
  expect(ids).toEqual(["guest-run"]);
  expect(ids).not.toContain("owner-run");
});

it("wrong server key is denied on every guarded function, for every identity", async () => {
  const t = await seeded();
  const bad = "wrong-key";
  for (const ctx of [t, t.withIdentity({ subject: "owner" }), t.withIdentity({ subject: "other" })]) {
    await expect(ctx.query(api.runs.getRun, { serverKey: bad, runId: "guest-run" })).rejects.toThrow(
      /denied/i,
    );
    await expect(ctx.query(api.runs.listRuns, { serverKey: bad })).rejects.toThrow(/denied/i);
    await expect(
      ctx.mutation(api.runs.saveRun, { serverKey: bad, doc: doc("sneak") }),
    ).rejects.toThrow(/denied/i);
  }
  // nothing was written by the rejected mutations
  expect(await t.query(api.runs.deskRevision, {})).toEqual(["guest-run"]);
});

it("wrong key cannot overwrite an existing document", async () => {
  const t = await seeded();
  await expect(
    t.mutation(api.runs.saveRun, {
      serverKey: "wrong-key",
      doc: doc("guest-run"), // same runId, would replace
    }),
  ).rejects.toThrow(/denied/i);
  const got = await t.query(api.runs.getRun, { serverKey, runId: "guest-run" });
  expect(got?.receipt).toBe("receipt-guest-run"); // original untouched
});

it("fails closed when DOORKNOCK_RUN_KEY is unset on the deployment", async () => {
  vi.stubEnv("DOORKNOCK_RUN_KEY", "");
  const t = convexTest(schema, modules);
  await expect(t.query(api.runs.getRun, { serverKey, runId: "x" })).rejects.toThrow(/denied/i);
  await expect(
    t.mutation(api.runs.saveRun, { serverKey, doc: doc("x") }),
  ).rejects.toThrow(/denied/i);
});

it("messaging space state round-trips the active run without sender data", async () => {
  const t = await seeded();
  const spaceId = "pho_spc_test_space";
  await t.mutation(internal.messagingStore.touchSpace, { spaceId });
  expect(await t.query(internal.messagingStore.getSpaceState, { spaceId })).toMatchObject({
    spaceId,
  });
  await t.mutation(internal.messagingStore.setActiveRun, { spaceId, runId: "guest-run" });
  expect(await t.query(internal.messagingStore.getSpaceState, { spaceId })).toMatchObject({
    spaceId,
    activeRunId: "guest-run",
  });
});

it("publicRunMeta returns guest briefs and hides owner-private briefs", async () => {
  const t = await seeded();
  expect(await t.query(internal.messagingStore.publicRunMeta, { runId: "guest-run" })).toMatchObject({
    runId: "guest-run",
    subject: "guest-run",
    pass: true,
  });
  expect(await t.query(internal.messagingStore.publicRunMeta, { runId: "owner-run" })).toBeNull();
});

it("setRunKane attaches the verdict without touching content or receipt", async () => {
  const t = await seeded();
  const kane = {
    status: "passed",
    summary: "rendered document matches the audit",
    durationSec: 41,
    credits: 3,
    testUrl: "https://kane.example/tests/abc",
    verifiedAt: Date.now(),
  };
  await t.mutation(api.runs.setRunKane, { serverKey, runId: "guest-run", kane });
  const got = await t.query(api.runs.getRun, { serverKey, runId: "guest-run" });
  expect(got?.kane).toMatchObject({ status: "passed", durationSec: 41 });
  // content and receipt untouched — the tamper-evident seal stays valid
  expect(got?.receipt).toBe("receipt-guest-run");
  expect(got?.briefing.headline).toBe("guest-run headline");
});

it("setRunKane is key-guarded and a no-op for unknown runs", async () => {
  const t = await seeded();
  await expect(
    t.mutation(api.runs.setRunKane, {
      serverKey: "wrong-key",
      runId: "guest-run",
      kane: { status: "failed" },
    }),
  ).rejects.toThrow(/denied/i);
  // unknown run: no document created out of thin air
  await t.mutation(api.runs.setRunKane, {
    serverKey,
    runId: "ghost-run",
    kane: { status: "passed" },
  });
  expect(await t.query(api.runs.getRun, { serverKey, runId: "ghost-run" })).toBeNull();
  const orig = await t.query(api.runs.getRun, { serverKey, runId: "guest-run" });
  expect(orig?.kane).toBeUndefined();
});
