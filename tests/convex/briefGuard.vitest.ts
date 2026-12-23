// In-process verification of the cost-exposure guard — no deployment.
// Run via `bun run test:convex` (vitest, edge-runtime).
import { convexTest } from "convex-test";
import { it, expect, vi, afterEach } from "vitest";
import schema from "../../convex/schema";
import { api } from "../../convex/_generated/api";
import rateLimiter from "@convex-dev/rate-limiter/test";
import photon from "@photon-ai/convex/test";

const modules = import.meta.glob("../../convex/**/*.{ts,js}");
const serverKey = "fixture-only-doorknock-key";

afterEach(() => vi.unstubAllEnvs());

async function seeded() {
  vi.stubEnv("DOORKNOCK_RUN_KEY", serverKey);
  const t = convexTest(schema, modules);
  photon.register(t);
  rateLimiter.register(t);
  return t;
}

const reserveBrief = (t: Awaited<ReturnType<typeof seeded>>, key: string, serverKeyArg = serverKey) =>
  t.mutation(api.briefGuard.reserveBrief, { key, serverKey: serverKeyArg });
const reserveVerify = (t: Awaited<ReturnType<typeof seeded>>, key: string, serverKeyArg = serverKey) =>
  t.mutation(api.briefGuard.reserveVerify, { key, serverKey: serverKeyArg });

it("happy path reserves brief and verify slots", async () => {
  const t = await seeded();
  expect((await reserveBrief(t, "1.1.1.1")).ok).toBe(true);
  expect((await reserveVerify(t, "1.1.1.1")).ok).toBe(true);
});

it("wrong or missing server key is denied before any budget is consumed", async () => {
  const t = await seeded();
  await expect(reserveBrief(t, "1.1.1.1", "wrong")).rejects.toThrow(/denied/i);
  await expect(reserveVerify(t, "1.1.1.1", "wrong")).rejects.toThrow(/denied/i);
  // nothing consumed: the same IP still has its full budget
  expect((await reserveBrief(t, "1.1.1.1")).ok).toBe(true);
});

it("per-IP brief budget trips at 10/hour while other networks are unaffected", async () => {
  const t = await seeded();
  for (let i = 0; i < 10; i++) expect((await reserveBrief(t, "1.1.1.1")).ok).toBe(true);
  const blocked = await reserveBrief(t, "1.1.1.1");
  expect(blocked.ok).toBe(false);
  expect(blocked.scope).toBe("ip");
  expect(blocked.retryAfter).toBeGreaterThan(0);
  expect((await reserveBrief(t, "2.2.2.2")).ok).toBe(true);
});

it("per-IP verify budget trips at 5/hour", async () => {
  const t = await seeded();
  for (let i = 0; i < 5; i++) expect((await reserveVerify(t, "1.1.1.1")).ok).toBe(true);
  const blocked = await reserveVerify(t, "1.1.1.1");
  expect(blocked.ok).toBe(false);
  expect(blocked.scope).toBe("ip");
});

it("global verify breaker trips at 8/day across rotating IPs — the cost cap", async () => {
  const t = await seeded();
  // IP rotation defeats per-IP budgets but must not defeat the breaker.
  for (let i = 0; i < 8; i++) {
    expect((await reserveVerify(t, `10.0.0.${i}`)).ok).toBe(true);
  }
  const blocked = await reserveVerify(t, "10.0.0.99");
  expect(blocked.ok).toBe(false);
  expect(blocked.scope).toBe("global");
  // every caller sees the breaker, not just the abusive network
  const honest = await reserveVerify(t, "192.168.1.1");
  expect(honest.ok).toBe(false);
  expect(honest.scope).toBe("global");
});

it("global brief breaker trips at 30/day across rotating IPs", async () => {
  const t = await seeded();
  for (let i = 0; i < 30; i++) {
    expect((await reserveBrief(t, `10.1.0.${i}`)).ok).toBe(true);
  }
  const blocked = await reserveBrief(t, "10.1.0.200");
  expect(blocked.ok).toBe(false);
  expect(blocked.scope).toBe("global");
});

it("brief and verify budgets are independent", async () => {
  const t = await seeded();
  for (let i = 0; i < 8; i++) await reserveVerify(t, `10.2.0.${i}`);
  expect((await reserveVerify(t, "10.2.0.99")).ok).toBe(false);
  // verify breaker tripped — briefs still flow
  expect((await reserveBrief(t, "10.2.0.99")).ok).toBe(true);
});

it("watchlist mutations are server-key gated end to end", async () => {
  const t = await seeded();
  // reads and writes all reject a wrong key — the cron must not become a
  // world-writable spend channel
  await expect(t.query(api.watchlist.listEnabled, { serverKey: "wrong" })).rejects.toThrow(/denied/i);
  await expect(
    t.mutation(api.watchlist.addWatchlist, { serverKey: "wrong", subject: "Acme", kind: "general" }),
  ).rejects.toThrow(/denied/i);

  const id = await t.mutation(api.watchlist.addWatchlist, { serverKey, subject: "Acme", kind: "general" });
  let docs = await t.query(api.watchlist.listEnabled, { serverKey });
  expect(docs.map((d) => d.subject)).toEqual(["Acme"]);
  expect(docs[0].lastRunAt).toBeUndefined();

  await t.mutation(api.watchlist.markRun, { serverKey, id });
  docs = await t.query(api.watchlist.listEnabled, { serverKey });
  expect(typeof docs[0].lastRunAt).toBe("number");

  await expect(t.mutation(api.watchlist.removeWatchlist, { serverKey: "wrong", id })).rejects.toThrow(/denied/i);
  await t.mutation(api.watchlist.removeWatchlist, { serverKey, id });
  expect(await t.query(api.watchlist.listEnabled, { serverKey })).toEqual([]);
});
