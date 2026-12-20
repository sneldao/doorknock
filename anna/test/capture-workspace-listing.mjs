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

  console.log("workspace captures done");
} finally {
  server.kill();
  await cli("close").catch(() => {});
}
