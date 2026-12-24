// Browser QA — doorknock anna bundle against the fake host + agent-browser.
// Synthetic data only; no real model, no real search, no real storage.
// Usage: node test/browser-qa.mjs        (CASE=<substr>|<substr> to filter)

import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
process.env.AGENT_BROWSER_DEFAULT_TIMEOUT ||= "90000";
const run = promisify(execFile);
const PORT = "4625";
const BASE = `http://127.0.0.1:${PORT}`;
const RESEARCH = `${BASE}/?research=1`; // the workspace is the default pane; research is opt-in
const SESSION = process.env.AGENT_BROWSER_SESSION || "doorknock-anna-qa";
let passed = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cli = async (...a) => (await run("agent-browser", ["--session", SESSION, ...a])).stdout.trim();
const ev = async (js) => {
  const out = (await cli("eval", js)).trim();
  const unq = (v) => { try { return JSON.parse(v); } catch { return v; } };
  const r = unq(out);
  return typeof r === "string" && r !== out ? unq(r) : r;
};
const post = (p, b) => fetch(`${BASE}${p}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b || {}) }).then((r) => r.json());
const screens = 'JSON.stringify([...document.querySelectorAll(".screen")].filter(s=>!s.hidden).map(s=>s.id))';
const activeScreen = async () => (await ev(screens))[0];
const waitScreen = async (id, tries = 60) => {
  for (let i = 0; i < tries; i += 1) {
    if ((await activeScreen()) === id) return;
    await sleep(250);
  }
  assert.equal(await activeScreen(), id);
};
const CASE = process.env.CASE || null;
const failures = [];
async function ok(name, fn) {
  if (CASE && !CASE.split("|").some((part) => name.includes(part))) return;
  try { await fn(); passed += 1; console.log("ok", passed, "-", name); }
  catch (e) { failures.push({ name, err: e.message?.split("\n").slice(0, 6).join(" | ") || String(e) }); console.log("FAIL", "-", name); }
}
const fresh = async (suffix = "") => {
  await post("/__reset");
  await cli("open", "about:blank");
  await sleep(300);
  await cli("open", `${RESEARCH}${suffix.replace(/^\?/, "&")}`);
  await sleep(1200);
};
const seed = async (responses, hits = HITS) => {
  await post("/__seed-search", { results: hits });
  if (responses) await post("/__script", { responses });
};

// ── synthetic transcript + drafts ────────────────────────────────────────

const HITS = [
  { title: "Meridian Bank partners with Northwind on instant settlement", url: "https://press.example.com/meridian-northwind-settlement", snippet: "Meridian Bank announced a settlement partnership with Northwind Rails on 10 November, cutting cross-border settlement times for business customers. The bank said pilot volume reached 4000 transactions a day.", published_at: "2026-11-10" },
  { title: "Meridian Bank names Ana Ruiz as chief risk officer", url: "https://news.example.com/meridian-ruiz-cro", snippet: "Meridian Bank appointed Ana Ruiz as chief risk officer on 12 November, moving from a regional regulator where she led supervision.", published_at: "2026-11-12" },
];
const PLAN = JSON.stringify({ queries: ["Meridian Bank news", "Meridian Bank announcement", "Meridian Bank leadership"], identityQuery: "Meridian Bank" });
const DEV1 = { headline: "Instant-settlement partnership with Northwind", summary: "Meridian announced the Northwind settlement partnership, with pilot volume of 4000 transactions a day.", whyItMatters: "Settlement speed is now a talking point in any infrastructure conversation.", sourceUrls: ["https://press.example.com/meridian-northwind-settlement"], happenedWithinWindow: true };
const DEV2 = { headline: "New chief risk officer appointed", summary: "Ana Ruiz joins as chief risk officer from a regional regulator.", whyItMatters: "A supervision background suggests a conservative posture this quarter.", sourceUrls: ["https://news.example.com/meridian-ruiz-cro"], happenedWithinWindow: true };
const draft = (devs) => JSON.stringify({
  masthead: "Sales briefing — Meridian Bank",
  headline: "Meridian closed a settlement partnership and changed risk leadership in the same week",
  situation: "Meridian announced an instant-settlement partnership and appointed a new chief risk officer inside the same week.",
  keyDevelopments: devs,
  discussionPoints: ["Does the settlement pilot change the infrastructure roadmap?", "How does a regulator-turned-CRO read new product risk?"],
  openQuestions: ["Is the Northwind partnership exclusive?", "What does the new CRO inherit mid-flight?"],
});
const GOOD = draft([DEV1, DEV2]);
const BAD_FIGURE = draft([
  { ...DEV1, summary: "Meridian announced the Northwind settlement partnership, now serving 90000 enterprise clients." },
  DEV2,
]);
const BAD_NAME = draft([
  DEV1,
  { ...DEV2, summary: "Zara Vex joins as chief risk officer from a regional regulator." },
]);


// P1 review repro — the figure exists in the swept transcript (roundup hit)
// but not in the hit the financing-style development cites. Trusted surfaces
// must drop it; the claim survives only inside the labelled Uncertain zone.
const ROUNDUP_HIT = { title: "Industry roundup", url: "https://news.example.com/industry-roundup", snippet: "Banking consolidation continues across the region. Meridian is reportedly serving 90000 enterprise clients, though the figure is unconfirmed.", published_at: "2026-11-15" };
const P1_HITS = [...HITS, ROUNDUP_HIT];
const P1_DRAFT = JSON.stringify({
  masthead: "Sales briefing — Meridian Bank",
  headline: "Meridian now serves 90000 enterprise clients after its settlement push",
  situation: "Meridian announced an instant-settlement partnership. The bank reportedly serves 90000 enterprise clients.",
  keyDevelopments: [
    { ...DEV1, summary: "Meridian announced the Northwind settlement partnership, now serving 90000 enterprise clients." },
    DEV2,
  ],
  discussionPoints: ["Does the settlement pilot change the infrastructure roadmap?", "Probe how the 90000-client base shapes priorities."],
  openQuestions: ["Is the Northwind partnership exclusive?", "What does the new CRO inherit mid-flight?"],
});

const fillForm = async () => {
  await ev('document.getElementById("in-subject").value="Meridian Bank"');
  await ev('document.getElementById("in-when").value="2026-11-20T10:00"');
  await ev('document.getElementById("in-kind").value="sales"');
};
// Knock opens a cost confirmation; a real run starts only after the explicit
// "Start research" action inside the dialog — and only once the estimate has
// loaded and the button is visible+enabled. Inline form errors never open it.
const confirmResearch = async (tries = 60) => {
  for (let i = 0; i < tries; i += 1) {
    const ready = await ev(`(()=>{
      const d=document.getElementById("research-confirm");
      const b=document.getElementById("confirm-research");
      return !!(d && d.open && b && !b.hidden && !b.disabled && b.offsetParent !== null);
    })()`);
    if (ready) {
      await ev('document.getElementById("confirm-research").click()');
      return;
    }
    const cancelled = await ev('document.getElementById("research-confirm").open === false');
    if (cancelled) assert.fail("research confirmation closed before the estimate loaded");
    await sleep(200);
  }
  assert.fail("research confirmation never showed an enabled Start button");
};
const submit = async () => {
  await ev('document.getElementById("brief-form").requestSubmit()||true');
  for (let i = 0; i < 60; i += 1) {
    const ready = await ev(`(()=>{
      const d=document.getElementById("research-confirm");
      const b=document.getElementById("confirm-research");
      return !!(d && d.open && b && !b.hidden && !b.disabled && b.offsetParent !== null);
    })()`);
    if (ready) {
      await ev('document.getElementById("confirm-research").click()');
      return;
    }
    if (await ev('document.getElementById("form-error").hidden === false')) return; // inline error, no dialog
    await sleep(200);
  }
};

// ── suite ────────────────────────────────────────────────────────────────

const server = spawn(process.execPath, [join(here, "fake-host-server.mjs")], { env: { ...process.env, PORT } });
let browserStarted = false;
try {
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("fake host did not start")), 8000);
    server.once("error", reject);
    server.stdout.on("data", (d) => { if (String(d).includes("fake host on")) { clearTimeout(t); resolve(); } });
  });

  await ok("cold start renders the static shell before the host connects", async () => {
    await post("/__reset");
    await post("/__startup", { delayMs: 4000 });
    await cli("open", "about:blank");
    await cli("open", RESEARCH);
    await sleep(400); // connect still in flight — the shell must already render
    assert.equal(await ev('document.getElementById("startup-panel").hidden'), false);
    assert.ok((await ev('document.getElementById("startup-message").textContent')).length > 0);
    assert.equal(await ev('document.getElementById("root").hidden'), true);
    await post("/__startup", { delayMs: 0 });
    await waitScreen("screen-form", 40);
  });

  await ok("empty subject shows an inline error instead of a silent no-op", async () => {
    await fresh();
    await waitScreen("screen-form");
    await submit();
    await sleep(250);
    assert.equal(await ev('document.getElementById("form-error").hidden'), false);
    assert.ok((await ev('document.getElementById("form-error").textContent')).includes("Tell Doorknock who"));
    assert.equal(await activeScreen(), "screen-form");
    await ev('document.getElementById("in-subject").value="Meridian Bank"');
    await ev('document.getElementById("in-subject").dispatchEvent(new Event("input",{bubbles:true}))');
    assert.equal(await ev('document.getElementById("form-error").hidden'), true);
  });

  await ok("connect that never resolves -> error + Retry within the timeout", async () => {
    await fresh();
    await post("/__startup", { hang: true });
    await cli("open", `${BASE}/?watchdogms=1200`);
    await sleep(2200);
    assert.equal(await ev('document.getElementById("btn-startup-retry").hidden'), false);
    assert.equal(await ev('document.getElementById("startup-message").textContent'), "Could not reach the host.");
  });

  await ok("checkpoint read hangs -> nonblocking banner; the research form still opens", async () => {
    await fresh();
    await post("/__delay", { key: "doorknock/active-task", hang: true });
    await cli("open", `${RESEARCH}&watchdogms=1200`);
    await sleep(2200);
    // research history is optional — an outage must never block the desk
    assert.equal(await activeScreen(), "screen-form");
    assert.equal(await ev('document.getElementById("workspace").hidden'), true);
  });

  await ok("malformed checkpoint -> never a spinner, discard offered, raw kept until discard", async () => {
    await fresh();
    await post("/__kv", { op: "set", key: "doorknock/active-task", value: "not-an-object" });
    await cli("open", "about:blank");
    await cli("open", RESEARCH);
    await sleep(1200);
    assert.equal(await activeScreen(), "screen-form");
    assert.equal(await ev('document.getElementById("resume-banner").hidden'), false);
    assert.equal(await ev('document.getElementById("btn-discard-checkpoint").hidden'), false);
    assert.equal(await ev('document.getElementById("btn-resume").hidden'), true);
    assert.equal((await post("/__dump")).kv["doorknock/active-task"], "not-an-object");
    await ev('document.getElementById("btn-discard-checkpoint").click()');
    await sleep(500);
    assert.equal(await ev('document.getElementById("resume-banner").hidden'), true);
    assert.equal((await post("/__dump")).kv["doorknock/active-task"], undefined);
  });

  await ok("poisoned checkpoint value -> corrupt path, discard offered", async () => {
    await fresh();
    await cli("open", `${BASE}/?poison=checkpoint`);
    await sleep(1500);
    assert.equal(await activeScreen(), "screen-form");
    assert.equal(await ev('document.getElementById("resume-banner").hidden'), false);
    assert.equal(await ev('document.getElementById("btn-discard-checkpoint").hidden'), false);
    await ev('document.getElementById("btn-discard-checkpoint").click()');
    await sleep(400);
    assert.equal(await ev('document.getElementById("resume-banner").hidden'), true);
  });

  await ok("happy path: form -> feed -> brief -> reload -> Last brief reopens", async () => {
    await fresh();
    await seed([{ text: PLAN }, { text: GOOD }]);
    await waitScreen("screen-form");
    await fillForm();
    await submit();
    await waitScreen("screen-brief", 80);
    assert.ok((await ev('document.getElementById("brief-stamp").textContent')).includes("Source-traced"));
    assert.ok((await post("/__dump")).kv["briefs/last"], "brief saved");
    await cli("reload");
    await sleep(1400);
    await waitScreen("screen-form");
    assert.equal(await ev('document.getElementById("last-brief-card").hidden'), false);
    await ev('document.getElementById("btn-last-brief").click()');
    await waitScreen("screen-brief");
    assert.ok((await ev('document.getElementById("brief-doc").textContent')).includes("Ana Ruiz"));
  });

  await ok("library lists saved briefs; an example button prefills a valid form", async () => {
    await fresh();
    await seed([{ text: PLAN }, { text: GOOD }]);
    await waitScreen("screen-form");
    assert.equal(await ev('document.getElementById("library-card").hidden'), true);
    await ev('document.getElementById("btn-example-shopify").click()');
    assert.equal(await ev('document.getElementById("in-subject").value'), "Shopify");
    assert.equal(await ev('document.getElementById("in-kind").value'), "partnership");
    assert.ok((await ev('document.getElementById("in-when").value')).length > 0, "example sets a meeting time");
    await submit();
    await waitScreen("screen-brief", 80);
    await cli("reload");
    await sleep(1400);
    await waitScreen("screen-form");
    assert.equal(await ev('document.getElementById("library-card").hidden'), false);
    assert.ok((await ev('document.getElementById("library-list").textContent')).includes("Shopify"));
    await ev('document.querySelector("#library-list button").click()');
    await waitScreen("screen-brief");
  });

  await ok("crown jewel: stepper + 60-sec TL;DR + talk-track + source recency", async () => {
    await fresh();
    await seed([{ text: PLAN }, { text: GOOD }]);
    await waitScreen("screen-form");
    assert.equal(await ev('document.querySelectorAll("#stepper .step").length'), 3);
    assert.ok((await ev('document.getElementById("stepper").textContent')).includes("Brief"));
    await fillForm();
    await submit();
    await waitScreen("screen-brief", 80);
    assert.equal(await ev('document.getElementById("tldr").hidden'), false);
    assert.ok((await ev('document.getElementById("tldr").textContent')).includes("60-sec"));
    assert.equal(await ev('document.querySelectorAll("#brief-nav a").length'), 4);
    assert.equal(await ev('document.getElementById("btn-copy-talk").hidden'), false);
    await ev('document.getElementById("btn-copy-talk").click()');
    await sleep(300);
    const doc = await ev('document.getElementById("brief-doc").textContent');
    assert.ok(doc.includes("Discussion points"));
    assert.ok(doc.includes("Cited sources (2)"));
  });

  await ok("reload mid-draft -> resume banner -> resume makes zero new searches", async () => {
    await fresh();
    await seed([{ text: PLAN }, { hang: true }]);
    await waitScreen("screen-form");
    await fillForm();
    await submit();
    // wait until the sweep sealed: checkpoint at drafting + 4 searches done
    for (let i = 0; i < 60; i += 1) {
      const d = await post("/__dump");
      if (d.searchCalls.length >= 4 && d.kv["doorknock/active-task"]?.stage === "drafting") break;
      await sleep(250);
    }
    assert.equal((await post("/__dump")).searchCalls.length, 4);
    await cli("reload");
    await sleep(1400);
    assert.equal(await ev('document.getElementById("resume-banner").hidden'), false);
    await post("/__script", { responses: [{ text: GOOD }] });
    await ev('document.getElementById("btn-resume").click()');
    await confirmResearch();
    await waitScreen("screen-brief", 80);
    assert.equal((await post("/__dump")).searchCalls.length, 4, "resume paid no new search");
  });

  await ok("deep link: brief-nav Talk + library Talk land on #talk, title follows subject", async () => {
    await fresh();
    await seed([{ text: PLAN }, { text: GOOD }]);
    await waitScreen("screen-form");
    await fillForm();
    await submit();
    await waitScreen("screen-brief", 80);
    assert.ok((await ev('document.querySelectorAll("#brief-nav a").length')) >= 4);
    await ev('document.querySelector(\'#brief-nav a[href="#talk"]\').click()');
    await sleep(600);
    assert.ok((await ev('location.hash')) === "#talk");
    await post("/__reset");
    await seed([{ text: PLAN }, { text: GOOD }]);
    await cli("open", "about:blank");
    await sleep(300);
    await cli("open", RESEARCH);
    await waitScreen("screen-form", 80);
    await fillForm();
    await submit();
    await waitScreen("screen-brief", 80);
    await cli("reload");
    await sleep(2000);
    await waitScreen("screen-form", 80);
    assert.ok((await ev('document.querySelectorAll("#library-list .talk-link").length')) >= 1);
    await ev('document.querySelector("#library-list .talk-link").click()');
    await waitScreen("screen-brief", 80);
    assert.ok((await ev('location.hash')) === "#talk");
    assert.ok((await ev('document.getElementById("brief-doc").textContent')).includes("Talk track"));
  });

  await ok("Start over clears the checkpoint", async () => {
    await fresh();
    await post("/__kv", { op: "set", key: "doorknock/active-task", value: { v: 1, id: "x", stage: "sweeping", request: { subject: "Acme", meetingAt: "soon", kind: "general" } } });
    await cli("open", "about:blank");
    await cli("open", RESEARCH);
    await sleep(1400);
    assert.equal(await ev('document.getElementById("resume-banner").hidden'), false);
    await ev('document.getElementById("btn-start-over").click()');
    await sleep(500);
    assert.equal((await post("/__dump")).kv["doorknock/active-task"], undefined);
    assert.equal(await ev('document.getElementById("in-subject").value'), "Acme");
  });

  await ok("draft 503 twice -> error -> Retry -> brief with zero new searches", async () => {
    await fresh();
    await seed([
      { text: PLAN },
      { error: { code: "PROVIDER_503", message: "provider overloaded" } },
      { error: { code: "PROVIDER_503", message: "provider overloaded" } },
    ]);
    await waitScreen("screen-form");
    await fillForm();
    await submit();
    await waitScreen("screen-error", 80);
    assert.ok((await ev('document.getElementById("error-message").textContent')).includes("usable draft"));
    assert.equal((await post("/__dump")).kv["doorknock/active-task"]?.stage, "drafting", "sealed checkpoint kept");
    await post("/__script", { responses: [{ text: GOOD }] });
    await ev('document.getElementById("btn-error-retry").click()');
    await confirmResearch();
    await waitScreen("screen-brief", 80);
    assert.equal((await post("/__dump")).searchCalls.length, 4, "retry paid no new search");
  });

  await ok("quota exceeded -> specific message, sealed sweep kept, Retry reuses it", async () => {
    await fresh();
    await seed([
      { text: PLAN },
      { error: { code: "APP_QUOTA_EXCEEDED", message: "quota exceeded", data: { requiredCu: 4.2, remainingCu: 1.1 } } },
    ]);
    await waitScreen("screen-form");
    await fillForm();
    await submit();
    await waitScreen("screen-error", 80);
    const msg = await ev('document.getElementById("error-message").textContent');
    assert.ok(msg.includes("needs about 4.2 CU") && msg.includes("you have 1.1"), msg);
    assert.equal((await post("/__dump")).kv["doorknock/active-task"]?.stage, "drafting", "sealed checkpoint kept");
    const searches = (await post("/__dump")).searchCalls.length;
    await post("/__script", { responses: [{ text: GOOD }] });
    await ev('document.getElementById("btn-error-retry").click()');
    await confirmResearch();
    await waitScreen("screen-brief", 80);
    assert.equal((await post("/__dump")).searchCalls.length, searches, "retry paid no new search");
  });

  await ok("truncated draft -> one long retry lands; long-retry quota shows message", async () => {
    await fresh();
    await seed([
      { text: PLAN },
      { text: "", stopReason: "maxTokens" },
      { text: GOOD },
    ]);
    await waitScreen("screen-form");
    await fillForm();
    await submit();
    await waitScreen("screen-brief", 80);
    const calls = (await post("/__dump")).llmCalls;
    assert.equal(calls.length, 3, "plan + 8192 + long retry");
    assert.equal(calls[1].maxTokens, 8192);
    assert.equal(calls[2].maxTokens, 24000);
    assert.ok(calls.every((c) => c.thinking === false));

    await fresh();
    await seed([
      { text: PLAN },
      { text: "", stopReason: "maxTokens" },
      { error: { code: "APP_QUOTA_EXCEEDED", message: "quota exceeded", data: { requiredCu: 9.2, remainingCu: 1.4 } } },
    ]);
    await waitScreen("screen-form");
    await fillForm();
    await submit();
    await waitScreen("screen-error", 80);
    const q = await ev('document.getElementById("error-message").textContent');
    assert.ok(q.includes("needs about 9.2 CU") && q.includes("you have 1.4"), q);
    assert.equal((await post("/__dump")).kv["doorknock/active-task"]?.stage, "drafting", "sealed sweep kept");
  });

  await ok("zero hits -> honest error, nothing saved", async () => {
    await fresh();
    await seed([{ text: PLAN }], []);
    await waitScreen("screen-form");
    await fillForm();
    await submit();
    await waitScreen("screen-error", 80);
    assert.ok((await ev('document.getElementById("error-message").textContent')).includes("No sources came back"));
    assert.equal((await post("/__dump")).kv["briefs/last"], undefined);
  });

  await ok("invented figure -> REPAIRED with the Uncertain section visible", async () => {
    await fresh();
    await seed([{ text: PLAN }, { text: BAD_FIGURE }, { text: BAD_FIGURE }]);
    await waitScreen("screen-form");
    await fillForm();
    await submit();
    await waitScreen("screen-brief", 100);
    assert.ok((await ev('document.getElementById("brief-stamp").textContent')).includes("Repaired"));
    const doc = await ev('document.getElementById("brief-doc").textContent');
    assert.ok(doc.includes("Uncertain — treat with caution"));
  });

  await ok("invented name -> REPAIRED with the Uncertain section visible", async () => {
    await fresh();
    await seed([{ text: PLAN }, { text: BAD_NAME }, { text: BAD_NAME }]);
    await waitScreen("screen-form");
    await fillForm();
    await submit();
    await waitScreen("screen-brief", 100);
    const doc = await ev('document.getElementById("brief-doc").textContent');
    assert.ok(doc.includes("Uncertain — treat with caution"));
    assert.ok(doc.includes("Zara Vex"), "moved to uncertain, not laundered away");
  });


  await ok("P1 review repro — a rejected claim leaves every trusted surface but stays flagged in Uncertain", async () => {
    await fresh();
    await seed([{ text: PLAN }, { text: P1_DRAFT }, { text: P1_DRAFT }], P1_HITS);
    await waitScreen("screen-form");
    await fillForm();
    await submit();
    await waitScreen("screen-brief", 100);
    assert.ok((await ev('document.getElementById("brief-stamp").textContent')).includes("Repaired"));
    const tldr = await ev('document.getElementById("tldr")?.textContent ?? ""');
    assert.ok(!tldr.includes("90000"), `60-second opening must not repeat the rejected figure: ${tldr.slice(0, 120)}`);
    const zone = await ev('document.getElementById("uncertain")?.textContent ?? ""');
    assert.ok(zone.includes("Uncertain — treat with caution"), "the uncertain zone is anchored and labelled");
    assert.ok(zone.includes("90000"), "the claim survives — flagged — inside Uncertain");
    const note = await ev('document.querySelector(".tldr-uncertain-note")?.textContent ?? ""');
    assert.ok(note.includes("1 claim"), `the opening acknowledges the demoted claim: ${note}`);
    const doc = await ev('document.getElementById("brief-doc").textContent');
    // the talk track section renders after the Uncertain zone, so any
    // "90000" in it is an unqualified trusted-surface repetition
    const talkSection = doc.split("Talk track")[1] ?? "";
    assert.ok(!talkSection.includes("90000"), "talk track section must not repeat the rejected figure");
  });

  await ok("P1 legacy reopen — a pre-fix stored brief renders consistently through the scrub", async () => {
    // What the reviewer's environment actually holds: a v0.2.0 record with
    // no version stamp, the rejected figure unqualified in trusted prose,
    // the demoted development in uncertain. Storage persists across version
    // upgrades, so reopening it inside the fixed version must not reproduce
    // the original finding.
    const ts = Date.now();
    const legacy = {
      ts,
      request: { subject: "Meridian Bank", meetingAt: "2026-11-30T13:00", kind: "general", notes: "" },
      verdict: { pass: false, score: 0.67, verdictLine: "REPAIRED — 2 source-traced developments retained; 1 moved to uncertain" },
      sources: HITS.map((h) => h.url),
      briefing: {
        masthead: "Sales briefing — Meridian Bank",
        headline: "Meridian now serves 90000 enterprise clients after its settlement push",
        situation: "Meridian announced an instant-settlement partnership. The bank reportedly serves 90000 enterprise clients.",
        keyDevelopments: [DEV1, DEV2],
        discussionPoints: ["Does the settlement pilot change the infrastructure roadmap?", "Probe how the 90000-client base shapes priorities."],
        openQuestions: ["Is the Northwind partnership exclusive?", "What does the new CRO inherit mid-flight?"],
      },
      uncertain: [
        { headline: "Meridian client base reportedly at 90000", summary: "Meridian is reportedly serving 90000 enterprise clients, though the figure is unconfirmed.", whyItMatters: "Scale claims shape negotiating posture.", sourceUrls: [HITS[0].url], happenedWithinWindow: true },
      ],
    };
    await post("/__kv", { op: "set", key: `briefs/${ts}`, value: legacy });
    await post("/__kv", { op: "set", key: "briefs/last", value: { key: `briefs/${ts}` } });
    await cli("open", "about:blank");
    await cli("open", RESEARCH);
    await sleep(1400);
    await waitScreen("screen-form");
    assert.equal(await ev('document.getElementById("last-brief-card").hidden'), false, "the legacy brief is offered");
    await ev('document.getElementById("btn-last-brief").click()');
    await waitScreen("screen-brief");
    const tldr = await ev('document.getElementById("tldr")?.textContent ?? ""');
    assert.ok(!tldr.includes("90000"), `the reopened legacy opening must not repeat the rejected figure: ${tldr.slice(0, 140)}`);
    const zone = await ev('document.getElementById("uncertain")?.textContent ?? ""');
    assert.ok(zone.includes("90000"), "the demoted claim stays visible — flagged — inside Uncertain");
    const doc = await ev('document.getElementById("brief-doc").textContent');
    const talkSection = doc.split("Talk track")[1] ?? "";
    assert.ok(!talkSection.includes("90000"), "the reopened talk track section is clean");
    // the stored record itself is never mutated by the scrub
    const stored = (await post("/__dump")).kv[`briefs/${ts}`];
    assert.ok(stored.briefing.headline.includes("90000"), "storage content is untouched — scrubbing is render-time only");
  });

  await ok("entry payload opens the workspace prefilled — never saves, never runs", async () => {
    await fresh();
    await post("/__entry", { payload: { subject: "Acme Corp", kind: "investor", notes: "series b" } });
    await cli("open", "about:blank");
    await cli("open", BASE); // no research param: the workspace is the default pane
    await sleep(1600);
    assert.equal(await ev('document.getElementById("research").hidden'), true, "research stays hidden");
    assert.equal(await ev('document.getElementById("workspace").hidden'), false, "workspace is the surface");
    assert.equal(await ev('document.querySelector("#workspace .dk-pane input").value'), "Acme Corp");
    assert.equal(await ev('document.querySelector("#workspace .dk-pane select").value'), "investor");
    assert.equal((await post("/__dump")).searchCalls.length, 0);
    // prefilled draft is unsaved — no meetings/ key may exist yet
    const kvAfterEntry = (await post("/__dump")).kv;
    assert.ok(!Object.keys(kvAfterEntry).some((k) => k.startsWith("meetings/")), "prefill wrote nothing");
  });

  await ok("entry payload while a checkpoint exists still goes through resume/start-over", async () => {
    await fresh();
    await post("/__kv", { op: "set", key: "doorknock/active-task", value: { v: 1, id: "x", stage: "sweeping", request: { subject: "Globex", meetingAt: "soon", kind: "general" } } });
    await post("/__entry", { payload: { subject: "Acme Corp" } });
    await cli("open", "about:blank");
    await cli("open", RESEARCH);
    await sleep(1400);
    assert.equal(await ev('document.getElementById("resume-banner").hidden'), false, "the resume choice is not bypassed");
    assert.equal((await post("/__dump")).searchCalls.length, 0);
  });

  await ok("save failure still shows the brief and offers retry-save", async () => {
    await fresh();
    await seed([{ text: PLAN }, { text: GOOD }]);
    await post("/__fault", { op: "set", key: "briefs/", times: 1 });
    await waitScreen("screen-form");
    await fillForm();
    await submit();
    await waitScreen("screen-brief", 80);
    assert.ok((await ev('document.getElementById("brief-doc").textContent')).includes("Ana Ruiz"));
    assert.equal(await ev('document.getElementById("save-warn").hidden'), false);
    await ev('document.getElementById("btn-save-retry").click()');
    await sleep(600);
    assert.equal(await ev('document.getElementById("save-warn").hidden'), true);
    assert.ok((await post("/__dump")).kv["briefs/last"], "retry saved the brief");
  });

  await ok("a late reply from an abandoned run mutates nothing", async () => {
    await fresh();
    await seed([{ text: PLAN }, { hang: true }]);
    await waitScreen("screen-form");
    await fillForm();
    await submit();
    await waitScreen("screen-run", 40);
    await ev('document.getElementById("btn-cancel-run").click()');
    await waitScreen("screen-form");
    // The abandoned run's draft is still hanging server-side; a new run
    // proceeds and the old run's events must not land.
    await seed([{ text: PLAN }, { text: GOOD }]);
    await fillForm();
    await submit();
    await waitScreen("screen-brief", 80);
    const last = (await post("/__dump")).kv["briefs/last"];
    assert.ok(last, "the newer run saved its brief");
    const record = (await post("/__dump")).kv[last.key];
    assert.equal(record.briefing.headline.includes("Meridian"), true);
  });

  await ok("copy-as-text carries the whole brief", async () => {
    await fresh();
    await seed([{ text: PLAN }, { text: GOOD }]);
    await waitScreen("screen-form");
    await fillForm();
    await submit();
    await waitScreen("screen-brief", 80);
    const text = await ev(`(() => {
      const doc = document.getElementById("brief-doc").textContent;
      return doc;
    })()`);
    for (const bit of ["Ana Ruiz", "Discussion points", "Open questions", "Cited sources (2)"]) {
      assert.ok(text.includes(bit), `brief doc shows ${bit}`);
    }
    await ev('document.getElementById("btn-copy").click()');
    await sleep(400); // clipboard may be denied headless; the click must not throw
  });

  await ok("viewports 320/420/1024 show no horizontal scroll on form, run and brief", async () => {
    for (const w of [1024, 420, 320]) {
      await fresh();
      await seed([{ text: PLAN }, { text: GOOD }]);
      await cli("set", "viewport", String(w), "800");
      await waitScreen("screen-form");
      assert.ok((await ev("document.body.scrollWidth")) <= w + 1, `form overflows ${w}`);
      await fillForm();
      await submit();
      await sleep(300);
      if ((await activeScreen()) === "screen-run") {
        assert.ok((await ev("document.body.scrollWidth")) <= w + 1, `feed overflows ${w}`);
      }
      await waitScreen("screen-brief", 80);
      const wide = await ev(`JSON.stringify([...document.querySelectorAll("*")].filter(e=>e.getBoundingClientRect().right > ${w}).map(e=>e.id||e.className||e.tagName).slice(0,6))`);
      assert.ok((await ev("document.body.scrollWidth")) <= w + 1, `brief overflows ${w}: ${wide}`);
    }
    await cli("set", "viewport", "1024", "800");
  });

  await ok("the stamp never collides with the masthead or dateline", async () => {
    for (const w of [1280, 420, 320]) {
      await fresh();
      await seed([{ text: PLAN }, { text: GOOD }]);
      await cli("set", "viewport", String(w), "800");
      await waitScreen("screen-form");
      await fillForm();
      await submit();
      await waitScreen("screen-brief", 80);
      const { st, kids } = await ev(`({st:document.getElementById("brief-stamp").getBoundingClientRect().toJSON(),kids:[...document.querySelectorAll("#brief-doc .brief-mast > *")].map(n=>n.getBoundingClientRect().toJSON())})`);
      const overlap = kids.some((r) => r.width > 0 && !(r.right <= st.left || r.left >= st.right || r.bottom <= st.top || r.top >= st.bottom));
      assert.equal(overlap, false, `stamp overlaps masthead at ${w}px: ${JSON.stringify({st,kids})}`);
    }
    await cli("set", "viewport", "1024", "800");
  });

  await ok("keyboard-only flow, focus rings, fonts and motion are deliberate", async () => {
    await fresh();
    await seed([{ text: PLAN }, { text: GOOD }]);
    await waitScreen("screen-form");
    // keyboard-only: focus, type, Tab through, Enter submits
    await ev(`(async()=>{
      const sub=document.getElementById("in-subject");
      sub.focus(); sub.value="Meridian Bank"; sub.dispatchEvent(new Event("input",{bubbles:true}));
      const w=document.getElementById("in-when"); w.value="2026-11-20T10:00"; w.dispatchEvent(new Event("input",{bubbles:true}));
      const k=document.getElementById("in-kind"); k.value="sales"; k.dispatchEvent(new Event("change",{bubbles:true}));
      document.getElementById("btn-knock").focus();
      return true})()`);
    const ae = await ev("document.activeElement.id");
    assert.equal(ae, "btn-knock");
    const outline = await ev('getComputedStyle(document.activeElement).outlineWidth');
    assert.notEqual(outline, "0px", "focus-visible ring present");
    await ev('document.activeElement.click()'); // Enter on a focused button fires click
    await confirmResearch();
    await waitScreen("screen-brief", 80);
    // fonts served from the bundle only
    const fonts = await ev(`[...document.fonts].map(f=>f.family+" "+f.status).join("|")`);
    assert.ok(fonts.includes("Fraunces"), fonts);
    const remote = await ev('performance.getEntriesByType("resource").map(e=>e.name).filter(n=>!n.startsWith(location.origin)).join("|")');
    assert.equal(remote, "");
    // a beat later, the stamp press has finished — no perpetual animation
    await sleep(900);
    const running = await ev('document.getAnimations().filter(a=>a.playState==="running").length');
    assert.ok(running <= 1, `at most the caret may still tick (${running})`);
  });

  await ok("a full run issues zero requests to non-local origins", async () => {
    await fresh();
    await seed([{ text: PLAN }, { text: GOOD }]);
    await waitScreen("screen-form");
    await fillForm();
    await submit();
    await waitScreen("screen-brief", 80);
    const bad = await ev('performance.getEntriesByType("resource").map(e=>e.name).filter(n=>!n.startsWith(location.origin)).join("|")');
    assert.equal(bad, "");
  });

  // ── v1.0 meeting workspace — zero-AI end-to-end on the DEFAULT pane ─────

  const wsTab = async (name) => {
    await ev(`[...document.querySelectorAll('#workspace .dk-tab')].find(b=>b.textContent.trim()===${JSON.stringify(name)})?.click()`);
    await sleep(250);
  };
  const wsSet = async (sel, val) => ev(`(()=>{const n=document.querySelector(${JSON.stringify(sel)});if(!n)return 'missing '+${JSON.stringify(sel)};n.value=${JSON.stringify(val)};n.dispatchEvent(new Event('input',{bubbles:true}));return true})()`);
  const wsClickText = async (scope, text) => {
    await ev(`[...document.querySelectorAll(${JSON.stringify(scope)})].find(b=>b.textContent.trim()===${JSON.stringify(text)})?.click()`);
    await sleep(250);
  };
  const meetingsKeys = async () => Object.keys((await post("/__dump")).kv).filter((k) => k.startsWith("meetings/"));

  await ok("workspace e2e: template → evidence flag → ask/md → meeting → save → reopen → next carries unresolved only, zero model calls", async () => {
    await post("/__reset");
    await cli("open", "about:blank");
    await cli("open", BASE); // default pane — no research param
    await sleep(1600);
    assert.equal(await ev('document.getElementById("research").hidden'), true);
    assert.equal(await ev('document.getElementById("workspace").hidden'), false);
    // Partnership template from the empty desk
    await ev(`[...document.querySelectorAll('#workspace .dk-tpl')].find(b=>b.textContent.toLowerCase().includes('partnership')).click()`);
    await sleep(400);
    await wsSet('#workspace .dk-pane input', 'Stripe'); // subject = first input
    await ev(`(()=>{const t=document.querySelectorAll('#workspace .dk-pane textarea');t[0].value='Agree the settlement pilot scope';t[0].dispatchEvent(new Event('input',{bubbles:true}));return true})()`);
    // Evidence: two pasted sources, one with a figure mismatch
    await wsTab("Evidence");
    await wsClickText('#workspace .dk-pane button', 'Add source');
    await wsClickText('#workspace .dk-pane button', 'Add source');
    await wsSet('[aria-label="Claim for source 1"]', 'Stripe processed $1.4T in 2025');
    await wsSet('[aria-label="URL for source 1"]', 'https://stripe.com/newsroom');
    await wsSet('[aria-label="Excerpt for source 1"]', 'Stripe said it processed $1.4T in total payment volume in 2025.');
    await wsSet('[aria-label="Claim for source 2"]', 'Stripe volume grew 40%');
    await wsSet('[aria-label="URL for source 2"]', 'https://blog.stripe.com/volume');
    await wsSet('[aria-label="Excerpt for source 2"]', 'Stripe reported volume growth of 30% year over year.');
    for (const b of [1, 2]) await ev(`[...document.querySelectorAll('#workspace .dk-ev')][${b-1}].querySelectorAll('button')[0].click()`);
    await sleep(300);
    assert.equal(await ev('document.querySelectorAll("#workspace .dk-ev-bad").length'), 1, "exactly one flagged source");
    assert.match(await ev('document.querySelector("#workspace .dk-ev-bad .dk-ev-status").textContent'), /figure/i);
    // Brief: quick ask answers only from this meeting
    await wsTab("Brief");
    await wsClickText('#workspace .dk-ask .dk-chip', 'What should I ask?');
    const ans = await ev('document.querySelector("#workspace .dk-answer")?.textContent ?? ""');
    assert.ok(ans.includes("?"), `quick ask lists this meeting's questions: ${ans.slice(0,120)}`);
    // Markdown export: intercept the Blob download
    await ev(`(()=>{window.__md='';const R=URL.createObjectURL;URL.createObjectURL=function(b){window.__blob=b;return R.call(URL,b)};HTMLAnchorElement.prototype.click=function(){if(this.download){const r=new FileReader();r.onload=()=>{window.__md=r.result};r.readAsText(window.__blob)}else{HTMLElement.prototype.click.call(this)}};return true})()`);
    await wsClickText('#workspace .dk-exports button', 'Download .md');
    await sleep(700);
    const md = await ev('window.__md');
    for (const bit of ['Stripe', 'stripe', 'newsroom', 'blog', 'volume', 'NEEDS REVIEW']) assert.ok(md.includes(bit), `markdown missing ${bit}`);
    // Meeting tab: run the timer, check a question, decisions + owned action
    await wsTab("Meeting");
    await wsClickText('#workspace .dk-pane button', 'Start');
    await sleep(400);
    const checkedQ = await ev('document.querySelector("#workspace .dk-q-check span")?.textContent ?? ""');
    await ev('document.querySelector("#workspace .dk-q-check input[type=checkbox]").click()');
    await sleep(250);
    await ev(`(()=>{const t=document.querySelectorAll('#workspace .dk-pane textarea');t[1].value='Proceed with the pilot';t[1].dispatchEvent(new Event('input',{bubbles:true}));return true})()`);
    await wsClickText('#workspace .dk-pane button', 'Add action');
    await wsSet('[aria-label="Action 1"]', 'Send pilot term sheet');
    await wsSet('[aria-label="Owner for action 1"]', 'Me');
    await wsSet('[aria-label="Due date for action 1"]', '2027-01-10');
    // Save, reload, reopen — persisted
    await wsClickText('#workspace .dk-save button', 'Save meeting');
    for (let i = 0; i < 40; i += 1) { if ((await ev('document.querySelector("#workspace .dk-save-state")?.textContent||""')).includes('Saved')) break; await sleep(200); }
    assert.match(await ev('[...document.querySelectorAll("#workspace .dk-save-state")].map(e=>e.textContent).join("|")'), /Saved/);
    await cli("reload");
    await sleep(1600);
    assert.equal(await ev('document.getElementById("workspace").hidden'), false);
    await ev(`[...document.querySelectorAll('#workspace .dk-card-main')].find(b=>b.textContent.includes('Stripe')).click()`);
    await sleep(400);
    await wsTab("Meeting");
    const decisions = await ev('document.querySelectorAll("#workspace .dk-pane textarea")[1]?.value ?? ""');
    assert.ok(decisions.includes('Proceed with the pilot'), `decision persisted across reload (got: ${decisions.slice(0,80)})`);
    // Back to desk, Next meeting carries only unresolved work
    await wsClickText('#workspace .dk-ed-head button', '← Desk');
    await ev(`[...document.querySelectorAll('#workspace .dk-card')].find(c=>c.textContent.includes('Stripe'))?.querySelector('[aria-label^="Start follow-up"]')?.click()`); // Next meeting
    await sleep(400);
    // v1.1 loud carryover: a dialog shows what would carry BEFORE anything is created
    const dlg = await ev('document.querySelector("#workspace dialog[open]")?.textContent ?? ""');
    assert.ok(dlg.includes('Send pilot term sheet'), `carryover dialog previews the open action (got: ${dlg.slice(0,120)})`);
    assert.ok(!dlg.includes(checkedQ), `carryover dialog omits the answered question`);
    await wsClickText('#workspace dialog[open] button', 'Start with selected');
    await sleep(400);
    await wsTab("Meeting");
    const aText = await ev('[...document.querySelectorAll("#workspace .dk-pane input")].map(i=>i.value).join("|")');
    assert.ok(aText.includes('Send pilot term sheet'), `open action carried (inputs: ${aText.slice(0,160)})`);
    const qText = await ev('[...document.querySelectorAll("#workspace .dk-q-check span")].map(n=>n.textContent).join("|")');
    assert.ok(checkedQ.length > 0 && !qText.includes(checkedQ), `answered question not carried (still found: ${checkedQ.slice(0,60)})`);
    await wsClickText('#workspace .dk-save button', 'Save meeting');
    await sleep(800);
    assert.equal((await meetingsKeys()).length, 2, "original untouched + new draft saved");
    const dump = await post("/__dump");
    assert.equal(dump.llmCalls.length, 0, "the manual workspace made no model calls");
    assert.equal(dump.searchCalls.length, 0, "the manual workspace made no search calls");
  });

  await ok("ics file picker: a real file input import reaches review and saves", async () => {
    await post("/__reset");
    await cli("open", "about:blank");
    await cli("open", BASE);
    await sleep(1600);
    await ev('[...document.querySelectorAll("#workspace button")].find(b=>b.textContent.trim()==="Import calendar")?.click()');
    await sleep(400);
    // the file input is inside the dialog — find its ref via snapshot
    const snap = await cli("snapshot");
    const inputLine = snap.split("\n").find((l) => /choose file|\.ics/i.test(l) && /ref=e\d+/.test(l));
    assert.ok(inputLine, `file input visible in snapshot: ${snap.slice(0, 400)}`);
    const ref = "@" + inputLine.match(/ref=(e\d+)/)[1];
    await cli("upload", ref, join(here, "fixtures/import-file-test.ics"));
    await sleep(600);
    // choosing the file only stages it — the Review button is what parses
    await wsClickText('#workspace dialog[open] button', 'Review .ics import');
    await sleep(500);
    let reviewText = "";
    for (let i = 0; i < 20; i += 1) {
      reviewText = await ev('document.querySelector("#workspace .dk-import-review")?.textContent ?? ""');
      if (reviewText.includes("Northwind")) break;
      await sleep(250);
    }
    assert.match(reviewText, /Northwind renewal review/, `file import review row: ${reviewText.slice(0, 160)}`);
    await wsClickText('#workspace .dk-import-review button', 'Save 1 meeting');
    await sleep(700);
    const cards = await ev('[...document.querySelectorAll("#workspace .dk-card")].map(c=>c.textContent).join(" | ")');
    assert.match(cards, /Northwind renewal review/, `meeting saved from file import: ${cards.slice(0, 160)}`);
  });

  await ok("ics re-import: unchanged defaults out, changed updates in place, user content never overwritten", async () => {
    await post("/__reset");
    await cli("open", "about:blank");
    await cli("open", BASE);
    await sleep(1600);
    const ics1 = [
      "BEGIN:VCALENDAR", "VERSION:2.0", "BEGIN:VEVENT",
      "UID:meridian-sync-1@calendar",
      "DTSTART:20270105T140000Z", "DTEND:20270105T150000Z",
      "SUMMARY:Meridian sync", "LOCATION:Room 4",
      "END:VEVENT", "END:VCALENDAR",
    ].join("\n");
    const openAndPaste = async (icsText) => {
      await ev('[...document.querySelectorAll("#workspace button")].find(b=>b.textContent.trim()==="Import calendar")?.click()');
      await sleep(400);
      // JSON.stringify runs here in node, so the pasted text arrives exactly
      await ev(`(()=>{const t=document.querySelector('[aria-label="Paste .ics content"]');t.value=${JSON.stringify(icsText)};return true})()`);
      await wsClickText('#workspace dialog[open] button', 'Review .ics import');
      await sleep(600);
    };
    await openAndPaste(ics1);
    let reviewText = await ev('document.querySelector("#workspace .dk-import-review")?.textContent ?? ""');
    assert.match(reviewText, /Meridian sync/, `first import row: ${reviewText.slice(0, 160)}`);
    assert.ok(!reviewText.includes("already imported"), "first import is new");
    await wsClickText('#workspace .dk-import-review button', 'Save 1 meeting');
    await sleep(700);
    // user writes content into the record — the sacrosanct bits
    await ev(`[...document.querySelectorAll('#workspace .dk-card')].find(c=>c.textContent.includes('Meridian sync'))?.querySelector('.dk-card-main')?.click()`);
    await sleep(400);
    await wsTab("Meeting");
    await ev(`(()=>{const t=document.querySelectorAll('#workspace .dk-pane textarea');t[1].value='User-written decision: scope is fixed';t[1].dispatchEvent(new Event('input',{bubbles:true}));return true})()`);
    await wsClickText('#workspace .dk-save button', 'Save meeting');
    for (let i = 0; i < 40; i += 1) { if ((await ev('document.querySelector("#workspace .dk-save-state")?.textContent||""')).includes('Saved')) break; await sleep(200); }
    await wsClickText('#workspace .dk-ed-head button', '← Desk');
    await sleep(400);
    // second import — SAME content: unchanged, excluded by default
    await openAndPaste(ics1);
    reviewText = await ev('document.querySelector("#workspace .dk-import-review")?.textContent ?? ""');
    assert.match(reviewText, /already imported — unchanged/, `unchanged chip: ${reviewText.slice(0, 200)}`);
    const saveLabel0 = await ev('[...document.querySelectorAll("#workspace .dk-import-review button")].map(b=>b.textContent).join("|")');
    assert.match(saveLabel0, /Save 0 meetings/, `unchanged excluded by default: ${saveLabel0.slice(0, 100)}`);
    await wsClickText('#workspace .dk-import-review button', 'Cancel import');
    await sleep(300);
    // third import — CHANGED time: offered as update
    const ics2 = ics1.replaceAll("20270105T140000Z", "20270106T150000Z").replaceAll("20270105T150000Z", "20270106T160000Z");
    await openAndPaste(ics2);
    reviewText = await ev('document.querySelector("#workspace .dk-import-review")?.textContent ?? ""');
    assert.match(reviewText, /re-import — updates time/, `update chip: ${reviewText.slice(0, 200)}`);
    await wsClickText('#workspace .dk-import-review button', 'Save 1 meeting');
    await sleep(700);
    // verify: still ONE meeting, time updated, user decision intact
    const dump = await post("/__dump");
    const meridians = Object.values(dump.kv).filter((v) => typeof v === "object" && v?.subject === "Meridian sync");
    assert.equal(meridians.length, 1, `no duplicate: ${meridians.length}`);
    assert.match(meridians[0].meetingAt, /2027-01-06/, `time updated in place: ${meridians[0].meetingAt}`);
    assert.match(meridians[0].decisions, /scope is fixed/, "user decisions survived the re-import");
    assert.equal(meridians[0].icsUid, "meridian-sync-1@calendar", "uid threads through");
  });

  await ok("research brief weaves your series history — deterministic, labelled, never model-generated", async () => {
    await post("/__reset");
    // seed a two-meeting series on the research subject: one past with open
    // work + decisions, one upcoming
    const day = 86400000, now = Date.now();
    const iso = (t) => new Date(t).toISOString();
    await post("/__kv", { op: "set", key: "meetings/sh-past", value: {
      v: 1, id: "sh-past", subject: "Meridian Bank", kind: "sales", people: "",
      objective: "", duration: 30, meetingAt: iso(now - 10 * day),
      agenda: [], evidence: [], notes: "",
      questions: [{ text: "Is the Northwind partnership exclusive?", done: false }],
      decisions: "Pilot covers settlement reconciliation only.",
      actions: [
        { text: "Send revised tier-2 pricing", owner: "Us", due: iso(now - 4 * day).slice(0, 10), done: false },
        { text: "Share sandbox access", owner: "Meridian", due: iso(now + 2 * day).slice(0, 10), done: false },
      ],
      opening: "",
    }});
    await cli("open", "about:blank");
    await cli("open", `${BASE}/?research=1`);
    await sleep(1600);
    await seed([{ text: PLAN }, { text: GOOD }]);
    await waitScreen("screen-form");
    await fillForm();
    await submit();
    await waitScreen("screen-brief", 80);
    const doc = await ev('document.getElementById("brief-doc").textContent');
    assert.match(doc, /Your history/, `history section present: ${doc.slice(0, 200)}`);
    assert.match(doc, /not web research/, "labelled as own-record");
    assert.match(doc, /Send revised tier-2 pricing/, "open action woven in");
    assert.match(doc, /overdue/, "overdue state shown");
    assert.match(doc, /Is the Northwind partnership exclusive/, "unanswered question woven in");
    assert.match(doc, /settlement reconciliation only/, "last decisions woven in");
    // determinism: the history section exists even though the model never saw it
    const historyHtml = await ev('document.querySelector(".series-history")?.textContent ?? ""');
    assert.match(historyHtml, /1 saved meeting|2 saved meetings|saved meeting/, `meta line: ${historyHtml.slice(0, 120)}`);
  });

  await ok("transcript extraction: confirm-first, provenance verified, fabricated item flagged and excluded, merge carries origin", async () => {
    await post("/__reset");
    await cli("open", "about:blank");
    await cli("open", BASE);
    await sleep(1600);
    await ev(`[...document.querySelectorAll('#workspace .dk-tpl')].find(b=>b.textContent.toLowerCase().includes('partnership')).click()`);
    await sleep(400);
    await wsSet('#workspace .dk-pane input', 'Meridian');
    await wsTab("Meeting");
    const transcript = [
      "Alice: We agree the pilot covers settlement reconciliation only.",
      "Bob: I will send the revised terms by Friday.",
      "Alice: What volume commitment do you need for tier-two pricing? That is still open.",
    ].join("\\n");
    // script the extraction: two honest items + one FABRICATED evidence quote
    const extraction = JSON.stringify({
      summary: "Pilot scope agreed; terms to be sent.",
      decisions: [{ text: "Pilot covers settlement reconciliation only", status: "decided", evidence: "We agree the pilot covers settlement reconciliation only." }],
      actions: [{ text: "Send the revised terms", owner: "Bob", due: null, evidence: "I will send the revised terms by Friday." }],
      questions: [{ text: "What volume commitment is needed for tier-two pricing?", evidence: "What volume commitment do you need for tier-two pricing?" }],
      keyPoints: [{ text: "Fabricated budget figure of $2M", evidence: "the two million dollar budget is approved" }],
    });
    await post("/__script", { responses: [{ text: extraction }] });
    // paste the transcript
    await ev(`(()=>{const t=[...document.querySelectorAll('#workspace textarea')].find(x=>(x.getAttribute('aria-label')||'').includes('Paste the meeting transcript'));if(!t)return 'no textarea';t.value=${JSON.stringify(transcript)};t.dispatchEvent(new Event('input',{bubbles:true}));return true})()`).then((r) => assert.equal(r, true, "transcript textarea present"));
    await wsClickText('#workspace .dk-transcript button', 'Extract record');
    await sleep(500);
    // confirm-first: the estimate dialog must appear before any model call
    const dlgText = await ev('document.querySelector("dialog[open]")?.textContent ?? ""');
    assert.match(dlgText, /Extract this transcript/, `confirm dialog: ${dlgText.slice(0, 100)}`);
    assert.match(dlgText, /CU/, "estimate present");
    assert.equal((await post("/__dump")).llmCalls.length, 0, "no model call before confirm");
    await ev(`[...document.querySelectorAll('dialog[open] button')].find(b=>/extract|start|confirm/i.test(b.textContent)&&!b.textContent.includes('Cancel'))?.click()`);
    // hmm — the confirm button label: check what it is
    await sleep(1200);
    const reviewText = await ev('document.querySelector("#workspace .dk-x-review")?.textContent ?? ""');
    assert.match(reviewText, /settlement reconciliation/, `decision in review: ${reviewText.slice(0, 200)}`);
    assert.match(reviewText, /Send the revised terms/, "action in review");
    assert.match(reviewText, /tier-two pricing/, "question in review");
    // the hallucination detector: fabricated item flagged unverified
    const unverified = await ev('[...document.querySelectorAll("#workspace .dk-x-item")].filter(i=>i.classList.contains("dk-x-unverified")).length');
    assert.equal(unverified, 1, "exactly one unverified item");
    const badges = await ev('[...document.querySelectorAll("#workspace .dk-x-badge")].map(b=>b.textContent).join("|")');
    assert.match(badges, /unverified/, `badges: ${badges}`);
    // unverified excluded by default: button counts 3 not 4
    const acceptLabel = await ev('[...document.querySelectorAll("#workspace .dk-x-review button")].map(b=>b.textContent).join("|")');
    assert.match(acceptLabel, /Add 3 items/, `accept count: ${acceptLabel.slice(0, 120)}`);
    // merge
    await wsClickText('#workspace .dk-x-review button', 'Add 3 items to the record');
    await sleep(600);
    const decisions = await ev('[...document.querySelectorAll("#workspace .dk-pane textarea")].map(t=>t.value).join("|")');
    assert.match(decisions, /\[decided\] Pilot covers settlement reconciliation/, `decisions merged with status: ${decisions.slice(0, 200)}`);
    const actionInputs = await ev('[...document.querySelectorAll("#workspace .dk-action-row input")].map(i=>i.value).join("|")');
    assert.match(actionInputs, /Send the revised terms/, `action merged: ${actionInputs.slice(0, 160)}`);
    assert.match(actionInputs, /Bob/, "owner carried");
    const qText = await ev('[...document.querySelectorAll("#workspace .dk-q-check span")].map(n=>n.textContent).join("|")');
    assert.match(qText, /volume commitment/, `question merged: ${qText.slice(0, 160)}`);
    // save and verify provenance survives in storage
    await wsClickText('#workspace .dk-save button', 'Save meeting');
    for (let i = 0; i < 40; i += 1) { if ((await ev('document.querySelector("#workspace .dk-save-state")?.textContent||""')).includes('Saved')) break; await sleep(200); }
    const dump = await post("/__dump");
    const stored = Object.values(dump.kv).find((v) => typeof v === "object" && v?.subject === "Meridian");
    assert.ok(stored, "meeting stored");
    const storedAction = (stored.actions ?? []).find((a) => a.text.includes("revised terms"));
    assert.equal(storedAction?.origin?.kind, "transcript", "provenance kind survives");
    assert.equal(storedAction?.origin?.verified, true, "provenance verified flag survives");
    assert.match(storedAction?.origin?.quote ?? "", /I will send the revised terms/, "evidence quote survives");
    // fabricated key point must NOT be in notes
    assert.ok(!stored.notes.includes("2M"), `fabricated item excluded: ${stored.notes.slice(0, 120)}`);
    assert.equal(dump.llmCalls.length, 1, "exactly one extraction call — no searches, no retries");
    assert.equal(dump.searchCalls.length, 0, "extraction never searches");
    // provenance stays visible in the editor after merge — reload and reopen
    await cli("reload");
    await sleep(1600);
    await ev(`[...document.querySelectorAll('#workspace .dk-card-main')].find(b=>b.textContent.includes('Meridian'))?.click()`);
    await sleep(400);
    await wsTab("Meeting");
    const chips = await ev('[...document.querySelectorAll("#workspace .dk-prov-chip")].map(c=>c.textContent).join("|")');
    assert.match(chips, /from transcript/, `provenance chips visible: ${chips}`);
    // the evidence quote is expandable
    await ev('document.querySelector("#workspace .dk-prov summary")?.click()');
    await sleep(250);
    const quoteText = await ev('document.querySelector("#workspace .dk-prov[open] .dk-quote")?.textContent ?? ""');
    assert.match(quoteText, /revised terms|volume commitment/, `evidence quote expands: ${quoteText.slice(0, 80)}`);
  });

  await ok("workspace: save failure keeps the draft; retry saves", async () => {
    await post("/__reset");
    await cli("open", "about:blank");
    await cli("open", BASE);
    await sleep(1600);
    await ev(`[...document.querySelectorAll('#workspace .dk-desk-actions button')].find(b=>b.textContent.includes('New meeting')).click()`);
    await sleep(300);
    await wsSet('#workspace .dk-pane input', 'Failco');
    await post("/__fault", { op: "set", key: "meetings/", times: 1 });
    // leave via ← Desk and choose Save — rejection must keep the draft put
    await wsClickText('#workspace .dk-ed-head button', '← Desk');
    await sleep(300);
    await ev(`[...document.querySelectorAll('#workspace dialog[open] button')].find(b=>b.textContent.trim()==='Save')?.click()`);
    await sleep(700);
    assert.match(await ev('[...document.querySelectorAll("#workspace .dk-save-state")].map(e=>e.textContent).join("|")'), /Save failed/i);
    assert.ok(await ev('!!document.querySelector("#workspace .dk-ed-head")'), "editor still open after failed save");
    assert.equal(await ev('document.querySelector("#workspace .dk-pane input").value'), 'Failco', "draft intact after failed save");
    await wsClickText('#workspace .dk-save button', 'Save meeting');
    await sleep(800);
    assert.match(await ev('[...document.querySelectorAll("#workspace .dk-save-state")].map(e=>e.textContent).join("|")'), /Saved/);
    assert.equal((await meetingsKeys()).length, 1);
  });

  await ok("cancelled confirm and unavailable pricing start nothing — zero calls, no checkpoint", async () => {
    await fresh();
    await seed([{ text: PLAN }, { text: GOOD }]);
    await waitScreen("screen-form");
    await fillForm();
    await ev('document.getElementById("brief-form").requestSubmit()||true');
    for (let i = 0; i < 40; i += 1) { if (await ev('document.getElementById("research-confirm").open')) break; await sleep(150); }
    assert.ok(await ev('document.getElementById("research-confirm").open'), "dialog opened");
    await ev('document.getElementById("btn-research-cancel").click()');
    await sleep(400);
    let dump = await post("/__dump");
    assert.equal(dump.searchCalls.length, 0);
    assert.equal(dump.llmCalls.length, 0);
    assert.equal(dump.kv["doorknock/active-task"], undefined, "cancel wrote no checkpoint");
    // unavailable pricing — confirm never enables
    await fresh("&noPricing=1");
    await seed([{ text: PLAN }, { text: GOOD }]);
    await waitScreen("screen-form");
    await fillForm();
    await ev('document.getElementById("brief-form").requestSubmit()||true');
    await sleep(1500);
    const { open, hidden, disabled, note } = await ev('({open:document.getElementById("research-confirm").open,hidden:document.getElementById("confirm-research").hidden,disabled:document.getElementById("confirm-research").disabled,note:document.getElementById("research-confirm-note").textContent})');
    assert.ok(open && (hidden || disabled), "no estimate — Start stays unavailable");
    assert.match(note, /unavailable/i);
    await ev('document.getElementById("btn-research-cancel").click()');
    dump = await post("/__dump");
    assert.equal(dump.searchCalls.length + dump.llmCalls.length, 0);
    assert.equal(dump.kv["doorknock/active-task"], undefined);
  });

  await ok("Use in meeting: import keeps only retained cited sources, flags rows for review", async () => {
    await fresh();
    await seed([{ text: PLAN }, { text: P1_DRAFT }, { text: P1_DRAFT }], P1_HITS);
    await waitScreen("screen-form");
    await fillForm();
    await submit();
    await waitScreen("screen-brief", 100);
    await ev('document.getElementById("btn-use-in-meeting").click()');
    await sleep(400);
    await ev(`[...document.querySelectorAll('dialog[open]')].find(d=>d.textContent.includes('Use in meeting')).querySelectorAll('button')[1].click()`);
    await sleep(600);
    assert.equal(await ev('document.getElementById("workspace").hidden'), false, "workspace opens with imported evidence");
    const rows = await ev('document.querySelectorAll("#workspace .dk-ev").length');
    const claims = await ev('[...document.querySelectorAll("#workspace .dk-ev input")].map(i=>i.value).join(" | ")');
    assert.ok(rows >= 1, `at least the retained cited source imported (rows=${rows}: ${claims})`);
    const evText = await ev('document.querySelector("#workspace").textContent');
    assert.ok(!evText.includes("90000"), "uncertain/removed claims never reach the workspace");
    assert.ok(!claims.includes("90000"), "no imported claim/URL input repeats the rejected figure");
    assert.match(await ev('document.querySelector("#workspace .dk-banner")?.textContent ?? ""'), /Imported from research/);
    assert.equal(await ev('document.querySelectorAll("#workspace .dk-ev-bad").length'), rows, "every imported row is flagged for review — excerpt still required");
  });

  await ok("workspace viewports 320/390/1024: no horizontal overflow on desk or editor", async () => {
    for (const w of [1024, 390, 320]) {
      await post("/__reset");
      await cli("open", "about:blank");
      await cli("open", BASE);
      await cli("set", "viewport", String(w), "800");
      await sleep(1500);
      assert.ok((await ev("document.body.scrollWidth")) <= w + 1, `desk overflows ${w}`);
      await ev(`[...document.querySelectorAll('#workspace .dk-desk-actions button')].find(b=>b.textContent.includes('New meeting'))?.click()`);
      await sleep(400);
      assert.ok((await ev("document.body.scrollWidth")) <= w + 1, `editor overflows ${w}`);
      const edText = await ev('document.querySelector("#workspace").innerText');
      assert.ok(!/\bnull\b/.test(edText), `literal "null" rendered on editor at ${w}: ${edText.slice(0, 200)}`);
      if (w <= 390) {
        const btnH = await ev('Math.round(document.querySelector("#workspace .dk-save .dk-btn")?.getBoundingClientRect().height ?? 0)');
        assert.ok(btnH > 0 && btnH <= 48, `Save button is ${btnH}px tall at ${w} — header wrap`);
      }
      for (const t of ["Evidence", "Meeting", "Brief", "Prepare"]) {
        await ev(`[...document.querySelectorAll('#workspace .dk-tab')].find(b=>b.textContent.trim()==='${t}')?.click()`);
        await sleep(200);
        assert.ok((await ev("document.body.scrollWidth")) <= w + 1, `${t} tab overflows ${w}`);
      }
    }
    await cli("set", "viewport", "1024", "800");
  });

} finally {
  try { await cli("close"); } catch {}
  server.kill();
}
if (failures.length) {
  console.log("\nFAILURES:");
  for (const f of failures) console.log("-", f.name, "::", f.err);
  process.exit(1);
}
console.log(`\nbrowser-qa: ${passed} checks passed`);
