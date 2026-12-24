// Doorknock — Anna App bundle entry. DOM + host wiring only; the run lives
// in brief.js, the audit in gate.js, persistence in recovery.js.

import { runBriefing, MEETING_KINDS, PipelineError } from "./brief.js";
import {
  ACTIVE_TASK_KEY,
  readActiveTask,
  writeCheckpoint,
  clearCheckpoint,
  saveBrief,
  readLastBrief,
  listBriefs,
} from "./recovery.js";
import { withTimeout, storageSet, storageGet, unwrap } from "./session.js";
import { citedUrls, briefAsText, briefAsTalkTrack } from "./copy.js";
import { consistencyScrub } from "./gate.js";
import { mountWorkspace } from "./workspace.js";
import { annaMeetingStore } from "./meeting-store.js";
import { estimateResearch, estimatePricing } from "./research-cost.js";
import { buildExtractionPrompt, parseExtraction, estimateTokens } from "./transcript.js";

const SDK_URL = "/static/anna-apps/_sdk/latest/index.js";
// Localhost test hook: the fake host sets __DOORKNOCK_BOOT_WATCHDOG_MS via
// ?watchdogms= so startup-failure cases do not need real 8s waits. Read at
// call time — the SDK sets the global when it loads.
const bootMs = () => globalThis.__DOORKNOCK_BOOT_WATCHDOG_MS ?? 8_000;

const $ = (id) => document.getElementById(id);
const els = {
  startupPanel: $("startup-panel"),
  startupMessage: $("startup-message"),
  startupRetry: $("btn-startup-retry"),
  startupHelp: $("startup-help"),
  root: $("root"),
  resumeBanner: $("resume-banner"),
  resumeText: $("resume-text"),
  btnResume: $("btn-resume"),
  btnStartOver: $("btn-start-over"),
  btnDiscard: $("btn-discard-checkpoint"),
  screens: {
    form: $("screen-form"),
    run: $("screen-run"),
    brief: $("screen-brief"),
    error: $("screen-error"),
  },
  form: $("brief-form"),
  subject: $("in-subject"),
  when: $("in-when"),
  kind: $("in-kind"),
  notes: $("in-notes"),
  people: $("in-people"),
  lastBriefCard: $("last-brief-card"),
  lastBriefLine: $("last-brief-line"),
  btnLastBrief: $("btn-last-brief"),
  libraryCard: $("library-card"),
  libraryList: $("library-list"),
  btnExampleShopify: $("btn-example-shopify"),
  btnExampleMonzo: $("btn-example-monzo"),
  btnKnock: $("btn-knock"),
  formError: $("form-error"),
  feed: $("run-feed"),
  stamp: $("brief-stamp"),
  meta: $("brief-meta"),
  doc: $("brief-doc"),
  stepper: $("stepper"),
  btnCopy: $("btn-copy"),
  btnCopyTalk: $("btn-copy-talk"),
  btnAgain: $("btn-again"),
  saveWarn: $("save-warn"),
  btnSaveRetry: $("btn-save-retry"),
  errorMessage: $("error-message"),
  btnErrorRetry: $("btn-error-retry"),
  btnErrorHome: $("btn-error-home"),
  btnCancelRun: $("btn-cancel-run"),
  workspaceEl: $("workspace"),
  researchEl: $("research"),
  btnWorkspace: $("btn-workspace"),
  researchConfirm: $("research-confirm"),
  rcTitle: $("research-confirm-title"),
  rcSummary: $("research-confirm-summary"),
  rcEstimate: $("research-confirm-estimate"),
  rcNote: $("research-confirm-note"),
  btnResearchCancel: $("btn-research-cancel"),
  btnResearchConfirm: $("confirm-research"),
  btnUseInMeeting: $("btn-use-in-meeting"),
  libraryError: $("library-error"),
  btnLibraryRetry: $("btn-library-retry"),
};

let anna = null;
let activeRunId = null; // late replies from an abandoned run mutate nothing
let lastRequest = null; // for Retry
let lastRounds = null; // sealed sweep — Retry must not pay for it twice
let currentBrief = null; // record for copy-as-text
let lastBriefRecord = null; // for "Last brief" reopen
let pendingCheckpoint = null;
let workspace = null; // mounted once after connect; never rebuilt
let confirming = false; // research confirmation is not reentrant

// Brief-record schema version. v0.2.0 records predate the audit-consistency
// fix and can carry a rejected claim unqualified in trusted prose; they are
// scrubbed at render time (never mutated in storage). v2 records were created
// under the one-evidence-standard gate and need no scrub.
const RECORD_VERSION = 2;

// ── panes — the workspace is the default surface; research is opt-in ────

function showWorkspacePane() {
  els.researchEl.hidden = true;
  els.workspaceEl.hidden = false;
}

function showResearchPane() {
  els.workspaceEl.hidden = true;
  els.researchEl.hidden = false;
}

function showScreen(name) {
  for (const [key, el] of Object.entries(els.screens)) {
    el.hidden = key !== name;
  }
  // "Back to meeting desk" stays available while a run is NOT in flight.
  els.btnWorkspace.hidden = name === "run";
  try {
    const order = { form: 0, run: 1, brief: 2, error: 0 };
    const steps = els.stepper?.querySelectorAll(".step") ?? [];
    steps.forEach((s) => {
      const key = s.dataset.step;
      const idx = key === "form" ? 0 : key === "run" ? 1 : 2;
      s.classList.toggle("active", idx <= (order[name] ?? 0));
    });
  } catch { /* stepper is cosmetic */ }
}

function showError(message, { retry = true } = {}) {
  els.errorMessage.textContent = message;
  els.btnErrorRetry.hidden = !retry;
  showScreen("error");
}

// ── startup ─────────────────────────────────────────────────────────────

function startupFail(message) {
  els.startupMessage.textContent = message;
  els.startupRetry.hidden = false;
  els.startupHelp.hidden = false;
}

async function connectHost() {
  const { AnnaAppRuntime } = await import(SDK_URL);
  return withTimeout(
    AnnaAppRuntime.connect(),
    bootMs(),
    "connecting to the host",
  );
}

async function boot() {
  els.startupRetry.hidden = true;
  els.startupHelp.hidden = true;
  els.startupMessage.textContent = "Opening your desk…";
  try {
    anna = await connectHost();
  } catch (e) {
    startupFail("Could not reach the host.");
    return;
  }

  try {
    anna.window?.set_title?.({ title: "Doorknock" });
  } catch { /* cosmetic */ }

  els.startupPanel.hidden = true;
  els.root.hidden = false;

  // The meeting workspace mounts FIRST and exactly once — a broken research
  // checkpoint or library read can never block the manual desk.
  workspace = mountWorkspace(els.workspaceEl, {
    store: annaMeetingStore(anna),
    storageLabel: "your Anna app storage",
    extractor: makeExtractor(),
    onResearch(req) {
      // deliberate transition only — subject/time/type, never notes/evidence
      prefillRequest({ subject: req.subject, kind: req.kind, meetingAt: req.meetingAt, notes: "", people: req.people ?? "" });
      if (!req.meetingAt) els.when.value = "";
      showResearchPane();
      showScreen("form");
    },
  });

  wireForm();
  wireButtons();
  wireEntryPayload();

  // Legacy research state is read independently — failures are nonblocking
  // and reported inside the research pane with a retry, never at startup.
  withTimeout(readActiveTask(anna), bootMs(), "reading your saved work")
    .then((task) => {
      if (task.status === "valid") {
        pendingCheckpoint = task.checkpoint;
        offerResume(task.checkpoint);
      } else if (task.status === "corrupt") {
        offerCorrupt();
      }
    })
    .catch(() => {
      els.resumeText.textContent =
        "The interrupted-run checkpoint could not be read — it has been left untouched.";
      els.btnResume.hidden = true;
      els.btnStartOver.hidden = true;
      els.btnDiscard.hidden = true;
      els.resumeBanner.hidden = false;
    });
  refreshLastBrief();
  refreshLibrary();
  showScreen("form");

  // Workspace is the default surface; ?research=1 deep-links the legacy desk
  // for regression QA and direct links.
  if (!new URLSearchParams(location.search).has("research")) {
    showWorkspacePane();
  } else {
    showResearchPane();
  }
}

// ── entry payload — prefill only, never starts a run ────────────────────

let pendingFocus = null;

function scrollToSection(id) {
  try {
    document.getElementById(id)?.scrollIntoView({ block: "start" });
    if (id) history.replaceState?.(null, "", `#${id}`);
  } catch { /* scroll is cosmetic */ }
}

async function openTalkView(focus) {
  // Deep link within the same single-instance window: best-effort host
  // open_view first (focuses + merges entry_payload on real hosts), then
  // in-place scroll so fake hosts and older runtimes still land correctly.
  // chat.append_artifact is intentionally NOT used: deprecated, no surface renders it.
  try {
    await anna?.window?.open_view?.({ view: "main", payload: { focus } });
  } catch { /* older host or single-view fallback */ }
  scrollToSection(focus);
}

function applyEntryPayload(payload) {
  if (!payload || typeof payload !== "object") return;
  // A focus deep link while the brief is open scrolls in place and is
  // consumed — the trailing showScreen("form") must not yank the reader off
  // the brief, and a consumed focus must not leak into the next run.
  let scrolled = false;
  if (typeof payload.focus === "string" && ["tldr", "developments", "talk", "sources", "uncertain"].includes(payload.focus)) {
    pendingFocus = payload.focus;
    if (!els.screens.brief.hidden && currentBrief) {
      scrollToSection(pendingFocus);
      pendingFocus = null;
      scrolled = true;
    }
  }
  if (!scrolled) {
    // Workspace-first arrivals prefill an UNSAVED meeting draft — subject,
    // kind and an optional explicit time only. Nothing is saved or run; a
    // dirty draft is protected by the workspace's own leave guard.
    const seed = {};
    if (typeof payload.subject === "string") seed.subject = payload.subject.slice(0, 120);
    if (typeof payload.kind === "string" && MEETING_KINDS.includes(payload.kind)) seed.kind = payload.kind;
    if (typeof payload.meetingAt === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(payload.meetingAt)) {
      seed.meetingAt = payload.meetingAt.slice(0, 16);
    }
    if (Object.keys(seed).length) {
      showWorkspacePane();
      workspace?.prefill(seed);
      return;
    }
    // An empty payload (a bare mention) keeps the meeting desk — it must
    // not yank the person into the optional research form.
    showWorkspacePane();
  }
}

function wireEntryPayload() {
  try {
    if (anna.entryPayload) applyEntryPayload(anna.entryPayload);
    anna.on?.("entry_payload", (p) => applyEntryPayload(p));
  } catch { /* payload wiring is best-effort */ }
}

// ── resume banner ───────────────────────────────────────────────────────

function offerResume(cp) {
  const drafting = cp.stage === "drafting";
  els.resumeText.textContent = drafting
    ? `A brief for “${cp.request.subject}” was cut off after the research sweep — resume without searching again?`
    : `A brief for “${cp.request.subject}” was interrupted mid-sweep — start it again?`;
  els.btnResume.hidden = false;
  els.btnStartOver.hidden = false;
  els.btnDiscard.hidden = false;
  els.btnResume.textContent = drafting ? "Resume this brief" : "Restart the run";
  els.resumeBanner.hidden = false;

  els.btnResume.onclick = () => {
    // The banner stays until the paid step is actually approved — a
    // cancelled confirmation must leave the resume controls intact.
    prefillRequest(cp.request);
    startRun(cp.request, drafting ? cp.rounds : null);
  };
  els.btnStartOver.onclick = async () => {
    els.resumeBanner.hidden = true;
    pendingCheckpoint = null;
    await clearCheckpoint(anna).catch(() => {});
    prefillRequest(cp.request);
  };
  els.btnDiscard.onclick = async () => {
    els.resumeBanner.hidden = true;
    pendingCheckpoint = null;
    await clearCheckpoint(anna).catch(() => {});
  };
}

function offerCorrupt() {
  els.resumeText.textContent =
    "A saved run could not be read — it may be from an older version. It has been left untouched; you can discard it or keep it.";
  els.btnResume.hidden = true;
  els.btnStartOver.hidden = true;
  els.btnDiscard.hidden = false;
  els.resumeBanner.hidden = false;
  els.btnDiscard.onclick = async () => {
    els.resumeBanner.hidden = true;
    await clearCheckpoint(anna).catch(() => {});
  };
}

function prefillRequest(req) {
  els.subject.value = req.subject ?? "";
  els.kind.value = MEETING_KINDS.includes(req.kind) ? req.kind : "general";
  els.notes.value = req.notes ?? "";
  els.people.value = req.people ?? "";
  if (typeof req.meetingAt === "string" && req.meetingAt) {
    // datetime-local accepts "YYYY-MM-DDTHH:mm"; other strings stay as notes
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(req.meetingAt)) {
      els.when.value = req.meetingAt.slice(0, 16);
    }
  }
}

// ── run ─────────────────────────────────────────────────────────────────

function wireForm() {
  const clearFormError = () => {
    if (els.formError.hidden) return;
    els.formError.hidden = true;
    els.formError.textContent = "";
    els.subject.removeAttribute("aria-invalid");
  };
  const showFormError = (message) => {
    els.formError.textContent = message;
    els.formError.hidden = false;
    els.subject.setAttribute("aria-invalid", "true");
    els.subject.focus();
  };
  // The window can be opened by a bare mention (open_app_view with no payload),
  // so an empty form is a normal arrival, not an error state — say what is
  // missing instead of silently swallowing the submit.
  els.subject.addEventListener("input", clearFormError);
  els.form.addEventListener("submit", (e) => {
    e.preventDefault();
    const req = {
      subject: els.subject.value.trim(),
      meetingAt: els.when.value || "unscheduled",
      kind: els.kind.value,
      notes: els.notes.value.trim(),
      people: els.people.value.trim(),
    };
    if (req.subject.length < 2) {
      showFormError("Tell Doorknock who you're meeting — a company name or a public-role person.");
      return;
    }
    clearFormError();
    startRun(req, null);
  });
}

function wireButtons() {
  els.startupRetry.onclick = () => boot();
  els.btnAgain.onclick = () => showScreen("form");
  els.btnCancelRun.onclick = () => {
    activeRunId = null; // in-flight work keeps running but can mutate nothing
    clearCheckpoint(anna).catch(() => {});
    showScreen("form");
  };
  els.btnErrorHome.onclick = () => showScreen("form");
  els.btnErrorRetry.onclick = () => {
    if (lastRequest) startRun(lastRequest, lastRounds);
    else showScreen("form");
  };
  els.btnCopy.onclick = () => {
    if (!currentBrief) return;
    const text = briefAsText(currentBrief);
    navigator.clipboard?.writeText(text).then(
      () => { els.btnCopy.textContent = "Copied"; setTimeout(() => (els.btnCopy.textContent = "Copy as text"), 1500); },
      () => { /* clipboard may be denied; no-op */ },
    );
  };
  els.btnCopyTalk.onclick = () => {
    if (!currentBrief) return;
    const text = briefAsTalkTrack(currentBrief);
    navigator.clipboard?.writeText(text).then(
      () => { els.btnCopyTalk.textContent = "Copied"; setTimeout(() => (els.btnCopyTalk.textContent = "Copy talk track"), 1500); },
      () => { /* clipboard may be denied; no-op */ },
    );
  };
  els.btnLastBrief.onclick = () => {
    if (lastBriefRecord) renderBrief(lastBriefRecord);
  };
  try {
    document.querySelectorAll("#brief-nav a").forEach((a) => {
      a.addEventListener("click", (e) => {
        const focus = (a.getAttribute("href") || "").replace("#", "");
        if (!focus) return;
        e.preventDefault();
        void openTalkView(focus);
      });
    });
  } catch { /* nav is progressive enhancement */ }
  els.btnExampleShopify.onclick = () => prefillExample("Shopify", "partnership");
  els.btnExampleMonzo.onclick = () => prefillExample("Monzo", "general");
  els.btnWorkspace.onclick = () => showWorkspacePane();
  els.btnLibraryRetry.onclick = () => void refreshLibrary();
  els.btnUseInMeeting.onclick = () => void offerImport();
  els.btnSaveRetry.onclick = async () => {
    if (!currentBrief) return;
    els.btnSaveRetry.disabled = true;
    try {
      await saveBrief(anna, currentBrief);
      await clearCheckpoint(anna);
      els.saveWarn.hidden = true;
    } catch { /* still failing — the warning stays */ }
    els.btnSaveRetry.disabled = false;
  };
}

// ── "Use in meeting" — reviewed research into the manual workspace ──────

/** Count importable developments on the currently rendered brief. */
function importableCount(record) {
  if (!record?.briefing?.keyDevelopments) return 0;
  const allowed = new Set(record.sources ?? []);
  return record.briefing.keyDevelopments.filter((d) =>
    (d?.sourceUrls ?? []).some((u) => allowed.has(u)),
  ).length;
}

/** Confirm, then hand the reviewed material to the workspace — additive
 *  only, never overwrites the current draft. */
async function offerImport() {
  if (!currentBrief || !workspace) return;
  const n = importableCount(currentBrief);
  if (!n) return;
  const dlg = document.createElement("dialog");
  dlg.className = "dk-dialog research-confirm";
  const h = document.createElement("h2");
  h.textContent = `Use in meeting?`;
  const p = document.createElement("p");
  p.className = "hint";
  const target = workspace.current()?.subject?.trim() || "a new meeting";
  p.textContent =
    `Add ${n} source-traced development${n === 1 ? "" : "s"} to "${target}" as user-supplied evidence? ` +
    `They'll be flagged as imported — check them against the original sources. Nothing else is copied.`;
  const actions = document.createElement("div");
  actions.className = "resume-actions";
  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.className = "knock small";
  cancel.textContent = "Cancel";
  const ok = document.createElement("button");
  ok.type = "button";
  ok.className = "knock";
  ok.textContent = "Add to meeting";
  actions.append(cancel, ok);
  dlg.append(h, p, actions);
  document.body.append(dlg);
  const done = () => {
    dlg.close();
    dlg.remove();
  };
  cancel.onclick = done;
  dlg.addEventListener("cancel", done, { once: true });
  ok.onclick = () => {
    done();
    const added = workspace.importBrief({
      briefing: currentBrief.briefing,
      sources: currentBrief.sources,
      subject: currentBrief.request?.subject,
      meetingAt: currentBrief.request?.meetingAt,
      kind: currentBrief.request?.kind,
    });
    if (added) showWorkspacePane();
  };
  dlg.showModal();
  cancel.focus();
}

// ── transcript extraction — the same confirm-first billing discipline ────

/** Extraction session: confirm exactly once per user intent, then the
 *  workspace drives one call per chunk. `extract` refuses to run without
 *  a live confirmed session — the billing gate cannot be bypassed by a
 *  rendering bug or a careless future edit. */
function makeExtractor() {
  let session = null; // {chunksLeft}
  return {
    /** Upfront estimate dialog for one extraction run. Resolves true only
     *  on explicit confirm — cancel/Escape starts nothing. */
    async confirmExtraction({ words, chunks }) {
      if (confirming) return false;
      confirming = true;
      try {
        const ok = await showExtractionConfirm({ words, chunks });
        if (ok) session = { chunksLeft: chunks };
        return ok;
      } finally {
        confirming = false;
      }
    },
    async extract(chunkText, meta) {
      if (!session) {
        const e = new Error("extraction has not been confirmed — refusing to make a billable call");
        e.code = "unconfirmed";
        throw e;
      }
      session.chunksLeft -= 1;
      if (session.chunksLeft <= 0) session = null;
      const reply = unwrap(
        await anna.llm.complete({
          messages: [{ role: "user", content: { type: "text", text: buildExtractionPrompt(chunkText, meta) } }],
          maxTokens: 4096,
          thinking: false,
        }),
      );
      if (reply?.stopReason === "maxTokens") {
        throw new Error("the extraction hit the token cap — the transcript chunk was too dense to structure");
      }
      const text = reply?.content?.text;
      if (typeof text !== "string") throw new Error("empty model reply");
      return parseExtraction(text);
    },
  };
}

/** The extraction confirm dialog reuses the research dialog's DOM — title,
 *  summary, estimate rows, note — since only one billable flow can be open
 *  at a time (the `confirming` guard). The estimate is honest arithmetic:
 *  chunk-count × per-chunk tokens at catalog pricing, no invented figures. */
function showExtractionConfirm({ words, chunks }) {
  return new Promise((resolve) => {
    els.rcTitle.textContent = "Extract this transcript?";
    els.btnResearchConfirm.textContent = "Extract";
    els.rcSummary.textContent = `${words.toLocaleString()} words · ${chunks} extraction part${chunks === 1 ? "" : "s"} · no searches — the transcript is the only input`;
    els.rcEstimate.replaceChildren();
    els.rcNote.textContent = "Reading model prices…";
    const row = (k, v) => {
      const dt = document.createElement("dt");
      dt.textContent = k;
      const dd = document.createElement("dd");
      dd.textContent = v;
      els.rcEstimate.append(dt, dd);
    };
    els.btnResearchConfirm.hidden = true;
    els.btnResearchConfirm.disabled = true;
    let alive = true;
    const done = (value) => {
      alive = false;
      try { els.researchConfirm.close(); } catch { /* already closed */ }
      resolve(value);
    };
    els.btnResearchConfirm.onclick = () => done(true);
    els.btnResearchCancel.onclick = () => done(false);
    els.researchConfirm.oncancel = () => done(false);
    els.researchConfirm.showModal();
    els.btnResearchCancel.focus();
    (async () => {
      let pricing = null;
      let basis = null;
      try {
        const catalog = unwrap(await withTimeout(
          anna.llm.catalog({ serviceType: "text" }),
          8000,
          "reading model prices",
        ));
        const picked = estimatePricing(catalog);
        if (picked) {
          pricing = picked.pricing;
          basis = picked.basis;
        }
      } catch { /* pricing stays unavailable */ }
      if (!alive) return;
      if (!pricing) {
        els.rcNote.textContent =
          "Cost estimate unavailable — the model catalog could not be read. Extraction can't start until pricing is readable. Nothing has been charged.";
        return;
      }
      // High-usage scenario, sized from measurement not theory: input is a
      // full 2000-word chunk plus the prompt overhead; output is priced at
      // 1.2 tokens per input word — above the densest extraction measured
      // against a real model (1.06), far below the 4096 theoretical cap
      // that made this estimate useless. Rounded up to tenths.
      const chunkWords = 2000;
      const inTokens = chunks * (estimateTokens("x ".repeat(chunkWords)) + 700);
      const outTokens = chunks * Math.ceil(chunkWords * 1.2);
      const cu = Math.ceil(((inTokens / 1e6) * pricing.inputCU + (outTokens / 1e6) * pricing.outputCU) * 10) / 10;
      row("Managed searches", "0 — extraction reads only the transcript");
      row("Model calls", `${chunks} extraction part${chunks === 1 ? "" : "s"}`);
      row("Tokens (high-usage scenario)", `${inTokens.toLocaleString()} in / ${outTokens.toLocaleString()} out`);
      row("Estimate", `≈ ${cu} CU`);
      els.rcNote.textContent = (basis === "worst-case"
        ? "Priced at the most expensive hosted model's rates — an upper bound. "
        : "") + "Estimate, not a cap — Anna reports CU; how CU maps to Energy is unconfirmed.";
      els.btnResearchConfirm.hidden = false;
      els.btnResearchConfirm.disabled = false;
    })();
  });
}

// ── research billing confirmation — every billable path stops here ──────

/** Show the estimate dialog. It opens immediately with the reviewed fields
 *  and a progress line while the model catalog is read (bounded); Cancel is
 *  always available and a late catalog reply is ignored once the dialog has
 *  resolved. Resolves true only on the explicit "Start research" action —
 *  on cancel/escape nothing is written and no checkpoint is touched. */
function showResearchConfirm(req, resume) {
  return new Promise((resolve) => {
    els.rcTitle.textContent = resume ? "Resume this research?" : "Start research?";
    els.btnResearchConfirm.textContent = resume ? "Resume research" : "Start research";
    // The request is disclosed verbatim — notes are never elided.
    els.rcSummary.textContent =
      `${req.subject} · ${req.meetingAt || "unscheduled"} · ${req.kind}` +
      (req.people ? ` — with: ${req.people}` : "") +
      (req.notes ? ` — notes: “${req.notes}”` : "");
    els.rcEstimate.replaceChildren();
    els.rcNote.textContent = "Reading model prices…";
    const row = (k, v) => {
      const dt = document.createElement("dt");
      dt.textContent = k;
      const dd = document.createElement("dd");
      dd.textContent = v;
      els.rcEstimate.append(dt, dd);
    };
    els.btnResearchConfirm.hidden = true;
    els.btnResearchConfirm.disabled = true;
    let alive = true;
    const done = (value) => {
      alive = false;
      try { els.researchConfirm.close(); } catch { /* already closed */ }
      resolve(value);
    };
    els.btnResearchConfirm.onclick = () => done(true);
    els.btnResearchCancel.onclick = () => done(false);
    els.researchConfirm.oncancel = () => done(false); // single handler — Escape/backdrop
    els.researchConfirm.showModal();
    els.btnResearchCancel.focus(); // default focus is Cancel — never confirm
    (async () => {
      let est = null;
      let basis = null;
      try {
        const catalog = unwrap(await withTimeout(
          anna.llm.catalog({ serviceType: "text" }),
          8000,
          "reading model prices",
        ));
        const picked = estimatePricing(catalog);
        if (picked) {
          est = estimateResearch(picked.pricing, resume);
          basis = picked.basis;
        }
      } catch { /* pricing stays unavailable */ }
      if (!alive) return; // cancelled while the catalog was in flight
      if (!est) {
        els.rcNote.textContent =
          "Cost estimate unavailable — the model catalog could not be read or returned no CU pricing. Research can't start until pricing is readable. Nothing has been charged.";
        return;
      }
      row("Managed searches", resume ? "0 (sweep already sealed)" : `${est.searches} × ~13.8 CU basic`);
      row("Model calls", resume ? "drafts only — no re-search" : "plan + up to 2 drafts + 1 longer retry");
      row("Tokens (high-usage scenario)", `${est.inputTokens.toLocaleString()} in / ${est.outputTokens.toLocaleString()} out`);
      row("Estimate", `≈ ${est.cu} CU`);
      els.rcNote.textContent = basis === "worst-case"
        ? "Your selected model is outside Anna's hosted catalog, so this is priced at the most expensive hosted model's rates — an upper bound. If you run your own key, model tokens cost you 0 CU here and only the managed searches apply. " + est.disclaimer
        : est.disclaimer;
      els.btnResearchConfirm.hidden = false;
      els.btnResearchConfirm.disabled = false;
    })();
  });
}

/** Guarded wrapper: show the confirm dialog and only then run. Not
 *  reentrant; a cancelled confirm writes nothing and starts nothing. */
async function startRun(req, sealedRounds) {
  if (confirming) return;
  confirming = true;
  try {
    const ok = await showResearchConfirm(req, Boolean(sealedRounds));
    if (ok) void runConfirmed(req, sealedRounds);
  } finally {
    confirming = false;
  }
}

async function runConfirmed(req, sealedRounds) {
  const runId = `run-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  activeRunId = runId;
  els.resumeBanner.hidden = true; // approved — the resume prompt is consumed
  lastRequest = req;
  lastRounds = sealedRounds ?? null;
  els.feed.replaceChildren();
  showScreen("run");

  const emit = (ev) => {
    if (activeRunId !== runId) return; // stale run: ignore its late events
    renderFeed(ev);
  };

  try {
    if (!sealedRounds) {
      await writeCheckpoint(anna, { v: 1, id: runId, stage: "sweeping", request: req }).catch(() => {});
    }
    // Guard every provider invocation — after Cancel/abandon no new
    // searches or drafts may start, even mid-pipeline.
    const current = () => {
      if (activeRunId !== runId) throw new PipelineError("cancelled", "Research cancelled.");
    };
    const guarded = {
      ...anna,
      web: { ...anna.web, search: (args) => { current(); return anna.web.search(args); } },
      llm: { ...anna.llm, complete: (args) => { current(); return anna.llm.complete(args); } },
    };
    const result = await runBriefing(guarded, req, emit, {
      rounds: sealedRounds ?? undefined,
      sweepSealed: async (rounds) => {
        if (activeRunId !== runId) return; // an abandoned run writes nothing
        lastRounds = rounds;
        await writeCheckpoint(anna, {
          v: 1, id: runId, stage: "drafting", request: req, rounds,
        }).catch(() => {});
      },
    });
    if (activeRunId !== runId) return;

    const sourceMeta = {};
    for (const h of (result.rounds ?? []).flatMap((r) => r.hits ?? [])) {
      if (h?.url && !sourceMeta[h.url]) sourceMeta[h.url] = { title: h.title || h.url, published: h.published || "" };
    }
    const record = {
      v: RECORD_VERSION,
      ts: Date.now(),
      request: req,
      briefing: result.briefing,
      uncertain: result.uncertain,
      verdict: result.verdict,
      sources: result.sources,
      sourceMeta,
    };
    try {
      await saveBrief(anna, record);
      await clearCheckpoint(anna);
      els.saveWarn.hidden = true;
    } catch {
      // The brief still shows; the person can retry the save.
      els.saveWarn.hidden = false;
    }

    renderBrief(record);
    refreshLastBrief();
    refreshLibrary();
  } catch (e) {
    if (activeRunId !== runId) return; // cancelled — the run is already abandoned
    const msg =
      e instanceof PipelineError
        ? e.message
        : `The run failed — ${e?.message ?? "something went wrong"}.`;
    showError(msg);
  }
}

// ── feed rendering ──────────────────────────────────────────────────────

function feedRow(tag, cls, text) {
  const row = document.createElement("div");
  row.className = "feed-row";
  const t = document.createElement("span");
  t.className = "agent-tag";
  t.textContent = tag;
  const s = document.createElement("span");
  s.className = cls;
  s.textContent = text;
  row.append(t, s);
  return row;
}

function renderFeed(ev) {
  if (ev.type === "stage") {
    els.feed.append(
      feedRow(ev.agent ?? "DESK", "feed-note soft", `${ev.stage}${ev.note ? ` — ${ev.note}` : ""}`),
    );
  } else if (ev.type === "search") {
    els.feed.append(
      feedRow(
        "SCOUT",
        "search-chip",
        `${ev.query.toUpperCase()} … ${ev.hits} HIT${ev.hits === 1 ? "" : "S"} (${ev.topic === "news" ? "news·month" : "background"})`,
      ),
    );
  } else if (ev.type === "sources") {
    els.feed.append(
      feedRow("AUDITOR", "feed-note soft", `source transcript sealed — ${ev.urls.length} URLs recorded`),
    );
  } else if (ev.type === "gate") {
    els.feed.append(
      feedRow("AUDITOR", `feed-note ${ev.verdict.pass ? "pass" : "fail"}`, ev.verdict.verdictLine),
    );
    for (const f of ev.verdict.findings ?? []) {
      els.feed.append(feedRow("AUDITOR", "feed-note soft", `· ${f.detail}`));
    }
  }
}

// ── brief rendering ─────────────────────────────────────────────────────

function hostOf(u) {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return u;
  }
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function devCard(d, uncertain, num, srcIndex) {
  const card = el("div", `dev-card${uncertain ? " uncertain" : ""}`);
  card.append(el("span", "dev-num", String(num).padStart(2, "0")));
  const head = el("p", "dev-head", d.headline);
  if (!uncertain && d.sourceUrls?.length) {
    // margin citation markers [n] link into the numbered source list
    for (const u of d.sourceUrls) {
      const n = srcIndex.get(u);
      if (!n) continue;
      const cite = el("a", "cite", `[${n}]`);
      cite.href = `#src-${n}`;
      cite.title = u;
      head.append(cite);
    }
  }
  card.append(head, el("p", "dev-soft", d.summary));
  if (!uncertain) {
    const why = el("p", "dev-soft");
    why.append(el("b", "", "Why it matters: "), document.createTextNode(d.whyItMatters));
    card.append(why);
  }
  return card;
}

function relAge(published) {
  const t = Date.parse(published || "");
  if (Number.isNaN(t)) return "";
  const d = Math.max(0, Math.round((Date.now() - t) / 86400000));
  if (d <= 0) return "today";
  if (d === 1) return "1d ago";
  if (d < 30) return `${d}d ago`;
  return new Date(t).toLocaleDateString();
}

function renderBrief(raw) {
  // Legacy records (pre-v2) are enforced for internal consistency here, at
  // the single render choke point — every surface that shows or copies a
  // brief goes through renderBrief first, and copies read currentBrief.
  const record = raw?.v === RECORD_VERSION ? raw : consistencyScrub(raw);
  const { briefing: b, uncertain = [], verdict, sources = [], request } = record;
  const { cited, fetched } = citedUrls(record);
  els.stamp.textContent = `${verdict?.pass ? "Source-traced" : "Repaired"} · grounding ${((verdict?.score ?? 0) * 100).toFixed(0)}%`;
  els.stamp.classList.toggle("pass", Boolean(verdict?.pass));
  els.meta.textContent = `${cited.length} cited · ${sources.length} fetched · 30-day window`;
  els.doc.replaceChildren();
  els.doc.append(els.stamp); // the stamp presses onto the sheet's top-right corner

  const mast = el("div", "brief-mast");
  mast.append(el("span", "mono-label", b.masthead));
  mast.append(el("span", "mono-label", new Date(record.ts).toLocaleDateString()));
  els.doc.append(mast, el("hr", "doc-rule-double"));
  const tldr = el("section", "tldr");
  tldr.id = "tldr";
  tldr.append(el("span", "talk-flag", "60-sec version — read this at the door"));
  tldr.append(el("h3", "", b.headline));
  tldr.append(el("p", "dev-soft", b.situation));
  const talkPreview = el("ul");
  for (const p of b.discussionPoints.slice(0, 3)) talkPreview.append(el("li", "", p));
  tldr.append(talkPreview);
  if (uncertain.length) {
    const note = el("a", "tldr-uncertain-note",
      `${uncertain.length} claim${uncertain.length === 1 ? "" : "s"} could not be source-traced — see Uncertain below`);
    note.href = "#uncertain";
    note.addEventListener("click", (e) => { e.preventDefault(); scrollToSection("uncertain"); });
    tldr.append(note);
  }
  els.doc.append(tldr);

  // Your history with this counterparty — deterministic rollup of your own
  // meeting records, never model-generated, labelled as such. This is the
  // half of preparation no web search can produce.
  const history = workspace?.seriesHistory?.(request?.subject ?? "");
  if (history) {
    const { digest } = history;
    const sec = el("section", "series-history");
    sec.id = "series-history";
    const held = digest.counts.held;
    const lastDated = digest.decisionLog.length ? digest.decisionLog[digest.decisionLog.length - 1].meetingAt : null;
    sec.append(el("span", "mono-label series-history-label", `Your history — from ${digest.counts.total} saved meeting${digest.counts.total === 1 ? "" : "s"}, not web research`));
    const bits = [];
    if (held) bits.push(`${held} held`);
    if (digest.counts.upcoming) bits.push(`${digest.counts.upcoming} scheduled`);
    if (lastDated) bits.push(`last decisions recorded ${String(lastDated).slice(0, 10)}`);
    if (bits.length) sec.append(el("p", "series-history-meta", bits.join(" · ")));
    if (digest.openActions.length) {
      sec.append(el("span", "mono-label", "Still open going in"));
      const ul = el("ul", "series-history-list");
      for (const a of digest.openActions.slice(0, 5)) {
        const meta = [];
        if (a.owner) meta.push(a.owner);
        if (a.due) meta.push(`due ${a.due}`);
        if (a.overdueDays) meta.push(`${a.overdueDays}d overdue`);
        else if (a.ageDays) meta.push(`${a.ageDays}d open`);
        const li = el("li", a.overdueDays ? "series-overdue" : "", `${a.text}${meta.length ? ` — ${meta.join(" · ")}` : ""}`);
        ul.append(li);
      }
      sec.append(ul);
    }
    if (digest.openQuestions.length) {
      sec.append(el("span", "mono-label", "Unanswered from before"));
      const ul = el("ul", "series-history-list");
      for (const q of digest.openQuestions.slice(0, 4)) {
        ul.append(el("li", "", `${q.text}${q.ageDays ? ` — open ${q.ageDays}d` : ""}`));
      }
      sec.append(ul);
    }
    if (digest.decisionLog.length) {
      const last = digest.decisionLog[digest.decisionLog.length - 1];
      sec.append(el("span", "mono-label", "Decided last time"));
      sec.append(el("p", "series-history-decisions", last.decisions.length > 280 ? `${last.decisions.slice(0, 280)}…` : last.decisions));
    }
    els.doc.append(sec);
    els.doc.append(el("hr", "doc-rule"));
  }

  els.doc.append(el("h2", "", b.headline));
  els.doc.append(el("p", "", b.situation));

  els.doc.append(el("hr", "doc-rule"));
  const devHead = el("span", "mono-label", "Key developments — last 30 days");
  devHead.id = "developments";
  els.doc.append(devHead);
  // [n] markers number the CITED list only — same order, same anchors
  const srcIndex = new Map(cited.map((u, i) => [u, i + 1]));
  b.keyDevelopments.forEach((d, i) => els.doc.append(devCard(d, false, i + 1, srcIndex)));

  if (uncertain.length) {
    const zone = el("div", "uncertain-zone");
    zone.id = "uncertain";
    zone.append(el("span", "mono-label uncertain-label", "Uncertain — treat with caution (could not be source-traced)"));
    uncertain.forEach((d, i) => zone.append(devCard(d, true, b.keyDevelopments.length + i + 1, srcIndex)));
    els.doc.append(zone);
  }

  els.doc.append(el("hr", "doc-rule"));
  const talkHead = el("span", "mono-label", "Talk track — what to say, what to ask");
  talkHead.id = "talk";
  els.doc.append(talkHead);
  const cols = el("div", "brief-cols");
  const c1 = el("div");
  c1.append(el("span", "mono-label", "Discussion points"));
  const ul1 = el("ul");
  for (const p of b.discussionPoints) ul1.append(el("li", "", p));
  c1.append(ul1);
  const c2 = el("div");
  c2.append(el("span", "mono-label", "Open questions"));
  const ul2 = el("ul");
  for (const q of b.openQuestions) ul2.append(el("li", "", q));
  c2.append(ul2);
  cols.append(c1, c2);
  els.doc.append(cols);

  els.doc.append(el("hr", "doc-rule-double"));
  const srcHead = el("span", "mono-label", `Cited sources (${cited.length})`);
  srcHead.id = "sources";
  els.doc.append(srcHead);
  const meta = record.sourceMeta ?? {};
  const ol = el("ol", "src-list");
  cited.forEach((u, i) => {
    const li = el("li");
    li.id = `src-${i + 1}`;
    const a = el("a", "", `${hostOf(u)} — ${u}`);
    a.href = u;
    a.target = "_blank";
    a.rel = "noreferrer";
    li.append(a);
    const age = relAge(meta[u]?.published);
    if (age) li.append(el("span", "src-age", age));
    ol.append(li);
  });
  els.doc.append(ol);
  if (fetched.length) {
    const det = el("details", "src-extra");
    det.append(el("summary", "mono-label", `Also fetched, not used (${fetched.length})`));
    const ul = el("ul", "src-list");
    for (const u of fetched) {
      const li = el("li");
      const a = el("a", "", `${hostOf(u)} — ${u}`);
      a.href = u;
      a.target = "_blank";
      a.rel = "noreferrer";
      li.append(a);
      ul.append(li);
    }
    det.append(ul);
    els.doc.append(det);
  }
  if (verdict?.verdictLine) els.doc.append(el("p", "colophon", verdict.verdictLine));

  currentBrief = record;
  els.btnUseInMeeting.disabled = importableCount(record) === 0;
  showScreen("brief");
  try {
    const subj = record.request?.subject ? ` — ${record.request.subject}` : "";
    anna?.window?.set_title?.({ title: `Doorknock${subj}`.slice(0, 80) })?.catch?.(() => {});
  } catch { /* cosmetic */ }
  if (pendingFocus) {
    const f = pendingFocus;
    pendingFocus = null;
    scrollToSection(f);
  }
}

/** Prefill the form from an example — meeting time defaults to the next
 *  full hour so Knock is immediately valid. */
function prefillExample(subject, kind) {
  els.subject.value = subject;
  els.kind.value = kind;
  els.notes.value = "";
  if (!els.when.value) {
    const d = new Date(Date.now() + 3600_000);
    d.setMinutes(0, 0, 0);
    const pad = (n) => String(n).padStart(2, "0");
    els.when.value = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:00`;
  }
  els.btnKnock.focus();
}

async function refreshLibrary() {
  try {
    const items = await listBriefs(anna);
    els.libraryError.hidden = true;
    if (!items.length) {
      els.libraryCard.hidden = true;
      return;
    }
    els.libraryList.replaceChildren();
    for (const it of items) {
      const li = document.createElement("li");
      const b = document.createElement("button");
      b.type = "button";
      b.className = "textlink";
      const mt = Date.parse(it.meetingAt || "");
      const isUp = !Number.isNaN(mt) && mt >= Date.now() - 86400000;
      const date = !Number.isNaN(mt) ? new Date(mt).toLocaleDateString() : (it.ts ? new Date(it.ts).toLocaleDateString() : "");
      b.textContent = `${isUp ? "● " : ""}${it.subject || "Brief"} — ${it.headline.slice(0, 80)}${date ? ` (${date})` : ""}${it.kind && it.kind !== "general" ? ` · ${it.kind}` : ""}`;
      b.onclick = async () => {
        try {
          const record = await storageGet(anna, it.key);
          if (record?.briefing?.headline) renderBrief(record);
        } catch { /* library entry unreadable — stay on the form */ }
      };
      li.append(b);
      const talk = document.createElement("button");
      talk.type = "button";
      talk.className = "textlink talk-link";
      talk.textContent = "Talk →";
      talk.setAttribute("aria-label", `Open talk track for ${it.subject || "brief"}`);
      talk.onclick = async () => {
        try {
          const record = await storageGet(anna, it.key);
          if (record?.briefing?.headline) {
            renderBrief(record);
            await openTalkView("talk");
          }
        } catch { /* stay on the form */ }
      };
      li.append(talk);
      els.libraryList.append(li);
    }
    els.libraryCard.hidden = false;
  } catch {
    // A failed research-pane read is visible with a retry — never blocking.
    els.libraryError.hidden = false;
    els.libraryCard.hidden = false;
  }
}

async function refreshLastBrief() {
  try {
    const record = await readLastBrief(anna);
    if (record?.briefing?.headline) {
      lastBriefRecord = record;
      els.lastBriefLine.textContent = `“${record.briefing.headline}” — ${record.request?.subject ?? ""}`;
      els.lastBriefCard.hidden = false;
      return;
    }
  } catch { /* no last brief — fine */ }
  els.lastBriefCard.hidden = true;
}

boot();
