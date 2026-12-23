// Workspace listing captures — v1.0 meeting workspace, driven through the
// real UI against the fake host. No model output involved: the workspace is
// the 0-Energy manual core, so every pixel is genuine product behavior.
// The built-in example meeting (Northwind partnership) carries a deliberate
// evidence inconsistency, so the needs-review flag is real product output.
// Rule: listing images must not show a named private individual.
// Usage: node test/capture-workspace-listing.mjs

import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { mkdir, readFile } from "node:fs/promises";

const run = promisify(execFile);
const here = dirname(fileURLToPath(import.meta.url));
const output = join(here, "../listing");
const SESSION = "doorknock-anna-ws-listing";
const PORT = "4622";
const BASE = `http://127.0.0.1:${PORT}`;
const cli = async (...a) => (await run("agent-browser", ["--session", SESSION, ...a])).stdout.trim();
const post = (p, b) => fetch(`${BASE}${p}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b || {}) }).then((r) => r.json());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fev = async (js) => JSON.parse(await cli("eval", `((${js}))(document)`));
const pngHeight = async (path) => (await readFile(path)).readUInt32BE(20);

async function shot(name, width, height) {
  await cli("set", "viewport", String(width), String(height));
  const contentH = JSON.parse(await cli("eval",
    "Math.ceil(document.querySelector('main').getBoundingClientRect().bottom + 12)"));
  await cli("set", "viewport", String(width), String(Math.max(height, contentH)));
  await fev("d=>document.activeElement?.blur()||true");
  await sleep(250);
  const path = join(output, name);
  await cli("screenshot", path);
  const h = await pngHeight(path);
  const slack = h - contentH;
  if (slack > 140) throw new Error(`${name}: ${slack}px of blank below the content (png ${h}px, content ${contentH}px)`);
  console.log("captured", name);
}

const clickText = (text) => fev(`d=>{
  const b=[...d.querySelectorAll("button")].find(x=>(x.textContent||"").trim().startsWith(${JSON.stringify(text)}));
  if(!b) throw new Error("button not found: "+${JSON.stringify(text)});
  b.click(); return true}`);

const clickTab = (label) => fev(`d=>{
  const b=[...d.querySelectorAll(".dk-tab")].find(x=>(x.textContent||"").trim()===${JSON.stringify(label)});
  if(!b) throw new Error("tab not found: "+${JSON.stringify(label)});
  b.click(); return true}`);

const server = spawn(process.execPath, [join(here, "fake-host-server.mjs")], { env: { ...process.env, PORT } });
try {
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("capture host did not start")), 8000);
    server.once("error", (e) => { clearTimeout(t); reject(e); });
    server.stdout.on("data", (d) => { if (String(d).includes("fake host on")) { clearTimeout(t); resolve(); } });
  });
  await mkdir(output, { recursive: true });
  await cli("open", "about:blank");
  await cli("set", "media", "light");
  await post("/__reset");

  // ── 1. empty desk with playbooks — the first-run promise ─────────────
  await cli("open", BASE);
  for (let i = 0; i < 40; i += 1) {
    if (await fev('d=>!!d.querySelector(".dk-templates")')) break;
    await sleep(250);
  }
  await shot("ws-home-1280.png", 1280, 800);
  await shot("ws-home-390.png", 390, 844);

  // ── 2. the example meeting in the editor — prepare tab ───────────────
  await clickText("Try an example");
  for (let i = 0; i < 40; i += 1) {
    if (await fev('d=>!!d.querySelector(".dk-tabs")')) break;
    await sleep(250);
  }
  await shot("ws-prepare-1280.png", 1280, 800);

  // ── 3. evidence tab — the needs-review flag is the differentiator ────
  await clickTab("Evidence");
  await sleep(400);
  await shot("ws-evidence-1280.png", 1280, 800);
  await shot("ws-evidence-390.png", 390, 844);

  // ── 4. save, then the live meeting tab with the clock running ────────
  await clickText("Save meeting");
  for (let i = 0; i < 40; i += 1) {
    if (await fev('d=>[...d.querySelectorAll(".dk-save-state")].some(s=>/Saved/.test(s.textContent||""))')) break;
    await sleep(250);
  }
  await clickTab("Meeting");
  await sleep(400);
  // start the clock if there is a start control
  await fev(`d=>{
    const b=[...d.querySelectorAll("button")].find(x=>/start|begin/i.test(x.textContent||""));
    if(b){b.click();return "started"} return "no-start"}`);
  await sleep(1200);
  // check off the first playbook question if rendered as a control
  await fev(`d=>{
    const c=[...d.querySelectorAll("input[type=checkbox]")][0];
    if(c){c.click();return "checked"} return "no-checkbox"}`);
  await sleep(400);
  await shot("ws-live-1280.png", 1280, 800);
  await shot("ws-live-390.png", 390, 844);

  // ── 5. back to the desk — the populated library ──────────────────────
  await clickText("← Desk");
  for (let i = 0; i < 40; i += 1) {
    if (await fev('d=>!!d.querySelector(".dk-desk-head") && !d.querySelector(".dk-welcome")')) break;
    await sleep(250);
  }
  await sleep(300);
  await shot("ws-desk-1280.png", 1280, 800);
  await shot("ws-desk-390.png", 390, 844);

  // ── 6. research pane — optional, confirm-first ───────────────────────
  await cli("open", `${BASE}/?research=1`);
  for (let i = 0; i < 40; i += 1) {
    if (await fev('d=>!!d.getElementById("in-subject")')) break;
    await sleep(250);
  }
  await fev(`d=>{
    d.getElementById("in-subject").value="Northwind";
    d.getElementById("in-kind").value="partnership";
    return true}`);
  await shot("ws-research-1280.png", 1280, 800);

  // ── 7. v1.1 series memory — seed a two-meeting thread with overdue work ──
  const day = 86400000;
  const now = Date.now();
  const iso = (t) => new Date(t).toISOString();
  const seedMeeting = (id, over) => post("/__kv", { op: "set", key: `meetings/${id}`, value: {
    v: 1, id,
    subject: "Meridian Systems partnership",
    kind: "partnership",
    people: "Meridian platform team",
    objective: "Agree the integration pilot scope and commercial frame",
    duration: 45,
    meetingAt: iso(now - 21 * day),
    agenda: [{ text: "Pilot scope", minutes: 20 }, { text: "Commercials", minutes: 20 }],
    questions: [
      { text: "Who signs off the pilot success criteria?", done: true },
      { text: "What volume commitment do they need for tier-2 pricing?", done: false },
    ],
    evidence: [],
    notes: "",
    decisions: "Pilot covers settlement reconciliation only, not payouts. Meridian to provide sandbox access before the next session.",
    actions: [
      { text: "Share pilot success-criteria draft", owner: "Us", due: iso(now - 14 * day).slice(0, 10), done: true },
      { text: "Send revised tier-2 pricing proposal", owner: "Us", due: iso(now - 7 * day).slice(0, 10), done: false },
      { text: "Confirm sandbox access is live", owner: "Meridian", due: iso(now - 3 * day).slice(0, 10), done: false },
    ],
    opening: "",
    ...over,
  }});
  await seedMeeting("cap-series-past", {});
  await seedMeeting("cap-series-next", {
    meetingAt: iso(now + 5 * day),
    questions: [], actions: [], decisions: "",
    objective: "Close the pilot commercial frame",
  });
  await post("/__kv", { op: "set", key: "meetings/cap-oneoff", value: {
    v: 1, id: "cap-oneoff",
    subject: "Quasar intake call",
    kind: "general", people: "", objective: "", duration: 30,
    meetingAt: iso(now + 3 * day),
    agenda: [], questions: [], evidence: [], notes: "", decisions: "", actions: [],
    opening: "",
  }});
  await cli("open", BASE);
  for (let i = 0; i < 40; i += 1) {
    if (await fev('d=>!!d.querySelector(".dk-series")')) break;
    await sleep(250);
  }
  await sleep(300);
  await shot("ws-series-1280.png", 1280, 800);
  await shot("ws-series-390.png", 390, 844);

  // ── 8. the series digest — open work across the whole thread ────────
  await fev(`d=>{
    const s=[...d.querySelectorAll(".dk-digest summary")][0];
    if(s){s.click();return "open"} return "no-digest"}`);
  await sleep(400);
  await shot("ws-series-digest-1280.png", 1280, 800);

  // ── 9. loud carryover — the dialog shows what carries before creation ──
  await fev(`d=>{
    const b=[...d.querySelectorAll('[aria-label^="Start follow-up meeting in the"]')][0];
    if(b){b.click();return "clicked"} return "no-button"}`);
  await sleep(500);
  await shot("ws-carryover-1280.png", 1280, 800);
  await fev('d=>{const dlg=d.querySelector("dialog[open]"); if(dlg) dlg.close(); return true}');
  await sleep(300);

  // ── 10. v1.2 transcript extraction review — the trust workflow ──────
  // open the past series meeting, go to Meeting tab, paste a transcript,
  // script an extraction with one fabricated item, capture the review
  await post("/__reset");
  await seedMeeting("cap-series-past", {});
  await seedMeeting("cap-series-next", {
    meetingAt: iso(now + 5 * day),
    questions: [], actions: [], decisions: "",
    objective: "Close the pilot commercial frame",
  });
  await cli("open", BASE);
  for (let i = 0; i < 40; i += 1) {
    if (await fev('d=>!!d.querySelector(".dk-series")')) break;
    await sleep(250);
  }
  await fev(`d=>{
    const c=[...d.querySelectorAll(".dk-card-main")].find(x=>x.textContent.includes("Meridian"));
    if(c){c.click();return "opened"} return "no-card"}`);
  await sleep(500);
  await fev(`d=>{
    const t=[...d.querySelectorAll(".dk-tab")].find(x=>x.textContent.trim()==="Meeting");
    if(t){t.click();return "tab"} return "no-tab"}`);
  await sleep(400);
  const transcriptText = [
    "Ava Reyes: We agree the pilot covers settlement reconciliation only, not payouts.",
    "Tom Okafor: I will send the revised tier-two pricing proposal by Friday.",
    "Ava Reyes: What volume commitment do you need for tier-two pricing? That is still open.",
    "Tom Okafor: Realistically we need a commitment conversation before end of quarter.",
  ].join("\n");
  const extractionJson = JSON.stringify({
    summary: "Pilot scope agreed as settlement-only; tier-two pricing proposal due Friday; volume commitment still open.",
    decisions: [
      { text: "Pilot covers settlement reconciliation only, not payouts", status: "decided", evidence: "We agree the pilot covers settlement reconciliation only, not payouts." },
    ],
    actions: [
      { text: "Send the revised tier-two pricing proposal", owner: "Tom Okafor", due: null, evidence: "I will send the revised tier-two pricing proposal by Friday." },
    ],
    questions: [
      { text: "What volume commitment is needed for tier-two pricing?", evidence: "What volume commitment do you need for tier-two pricing?" },
    ],
    keyPoints: [
      { text: "A two-million dollar annual commitment was approved", evidence: "the two million dollar annual commitment is approved" },
    ],
  });
  await post("/__script", { responses: [{ text: extractionJson }] });
  await fev(`d=>{
    const t=[...d.querySelectorAll("textarea")].find(x=>(x.getAttribute("aria-label")||"").includes("Paste the meeting transcript"));
    if(!t) return "no-textarea";
    t.value=${JSON.stringify(transcriptText)};
    t.dispatchEvent(new Event("input",{bubbles:true}));
    return "pasted"}`);
  await sleep(300);
  await fev(`d=>{
    const b=[...d.querySelectorAll(".dk-transcript button")].find(x=>x.textContent.trim()==="Extract record");
    if(b){b.click();return "clicked"} return "no-btn"}`);
  await sleep(700);
  // confirm the estimate dialog
  await fev(`d=>{
    const b=[...d.querySelectorAll("dialog[open] button")].find(x=>x.textContent.trim()==="Extract");
    if(b){b.click();return "confirmed"} return "no-confirm"}`);
  for (let i = 0; i < 40; i += 1) {
    if (await fev('d=>!!d.querySelector(".dk-x-review")')) break;
    await sleep(300);
  }
  await sleep(400);
  await shot("ws-extraction-1280.png", 1280, 800);
  console.log("workspace captures done");
} finally {
  server.kill();
  await cli("close").catch(() => {});
}
