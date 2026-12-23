// Meeting workspace UI — framework-independent DOM mount, shared between the
// Anna bundle and the web app. No host imports, no network, no inline
// handlers; all user text goes through textContent/value so nothing
// unchecked is ever interpolated into HTML.

import {
  createMeeting,
  nextMeeting,
  playbook,
  checkEvidence,
  askMeeting,
  formatMeeting,
  validMeeting,
  safeUrlKey,
  MEETING_KINDS,
} from "./meeting.js";
import { deskIllustration, playbookIcon, magnifierIcon } from "./desk-art.js";
import { groupSeries, seriesDigest, carryoverPreview, nextMeetingSelective, seriesCarryoverPool, nextInSeries, askSeries, seriesKey } from "./series.js";
import { parseIcs, icsToMeetings, exportIcs, parseInviteText } from "./ics.js";
import { parseTranscript, renderSegments, chunkSegments, verifyExtraction, mergeExtractions, unverifiedCount, extractionToCandidates } from "./transcript.js";

const TABS = [
  ["prepare", "Prepare"],
  ["evidence", "Evidence"],
  ["meeting", "Meeting"],
  ["brief", "Brief"],
];

const KIND_NAME = {
  general: "General",
  sales: "Sales",
  partnership: "Partnership",
  bizdev: "Business development",
  investor: "Investor",
};

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "class") node.className = v;
    else if (k === "text") node.textContent = v;
    else if (k.startsWith("on")) {
      if (typeof v === "function") node.addEventListener(k.slice(2), v);
    } else if (k === "value") node.value = v;
    else if (k === "checked") node.checked = !!v;
    else node.setAttribute(k, v === true ? "" : String(v));
  }
  for (const c of children.flat()) {
    if (c == null) continue;
    node.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return node;
}

const btn = (label, onclick, cls = "dk-btn", attrs = {}) =>
  el("button", { type: "button", class: cls, onclick, ...attrs }, label);

const clone = (o) => JSON.parse(JSON.stringify(o));

/** `YYYY-MM-DDTHH:mm` in *local* wall time — datetime-local values compare
 *  correctly against it, so upcoming/past grouping follows the user's clock,
 *  not UTC. */
function localNow() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Compact human date/time: "28 Dec 2026" or "28 Dec 2026, 19:03" — every
 *  user-facing render of meetingAt goes through this so raw ISO never
 *  leaks into the desk, series meta or digests. Lexicographic comparisons
 *  still use the raw string elsewhere. */
function fmtWhen(raw) {
  if (!raw) return "no date";
  const d = new Date(raw.includes("T") || raw.includes(" ") ? raw : `${raw}T00:00`);
  if (Number.isNaN(d.getTime())) return raw.slice(0, 10);
  const date = d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  const hasTime = /T\d{2}:\d{2}|\s\d{2}:\d{2}/.test(raw);
  if (!hasTime) return date;
  return `${date}, ${d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", hour12: false })}`;
}

function exampleMeeting() {
  const day = (offset) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
  return createMeeting({
    subject: "Northwind partnership (example)",
    kind: "partnership",
    duration: 30,
    people: "Alex North (Northwind)",
    objective: "Agree a small, reversible pilot for the joint onboarding flow.",
    opening: "I think there's a real fit here — let me start with where we see the overlap.",
    agenda: [
      { text: "Goals on both sides", minutes: 5 },
      { text: "Where we overlap", minutes: 10 },
      { text: "Pilot scope and owners", minutes: 10 },
      { text: "Next steps", minutes: 5 },
    ],
    questions: [
      { text: "What does success look like for your team in the first quarter?", done: false },
      { text: "Who owns the integration on your side?", done: false },
    ],
    evidence: [
      {
        claim: "Northwind cut onboarding time by 40%",
        url: "https://example.com/northwind-onboarding",
        excerpt: "Northwind's new onboarding flow reduced setup time by 40% across pilot accounts.",
        quote: "reduced setup time by 40%",
        published: day(-3),
      },
      {
        claim: "Northwind raised $50M last year",
        url: "https://example.com/northwind-funding",
        excerpt: "The company announced a $30M round led by existing investors.",
        quote: "",
        published: day(-45),
      },
    ],
  });
}

/**
 * mountWorkspace(root, {store, storageLabel, onResearch})
 * store: {list():Promise<Meeting[]>, save(doc):Promise<void>, remove(id):Promise<void>}
 * onResearch({subject,meetingAt,kind}) fires ONLY on a deliberate button press.
 * Returns {prefill, importBrief, current, destroy}.
 */
export function mountWorkspace(root, { store, storageLabel = "local storage", onResearch, onLiving, extractor = null } = {}) {
  let alive = true;
  let view = "desk"; // 'desk' | 'editor'
  let tab = "prepare";
  let meetings = [];
  let deskError = "";
  let deskLoading = true;
  let search = "";
  let deskFilter = "all"; // all | upcoming | undated | earlier | followups
  let deskMode = "series"; // series | date — series is the relationship view
  let importState = null; // {drafts: [{draft, recurring, allDay, include, seriesMatch}], errors: []} while reviewing
  // Transcript extraction flow — UI-local state, never part of the record
  // until the user accepts items in the review. `extraction` holds the
  // verified, merged result; `include` is the set of accepted item keys.
  let transcriptState = null; // {raw, parsed, running, extraction, error, include:Map, note}

  const seriesAnswers = {}; // seriesKey -> latest series-ask reply (survives re-render)
  const seriesOpen = new Set(); // seriesKeys whose digest panel is expanded — render() must not collapse the answer the user just asked for
  let deskStatus = "";
  let doc = null; // working copy; saved form lives in `meetings`
  let dirty = false;
  let saving = false;
  let statusMsg = "";
  let statusKind = ""; // '' | 'err'
  let briefText = ""; // last Ask answer or clipboard fallback, scoped to this doc+tab
  let copyMsg = "";
  let stampOnce = false; // true for exactly one render after a successful save
  // meeting timer — Date.now deltas, never tick counting
  let agendaIndex = 0;
  let timerStart = null; // ms epoch while running
  let elapsedBase = 0; // seconds accumulated before the current running span
  let timerId = null;

  const dialog = el("dialog", { class: "dk-dialog" });
  const live = el("div", { role: "status", class: "dk-live", "aria-live": "polite" });
  const screen = el("div", { class: "dk-screen" });
  const wrap = el("div", { class: "dk-workspace" }, dialog, screen, live);
  root.append(wrap);

  const onBeforeUnload = (e) => {
    if (!dirty || saving) return;
    e.preventDefault();
    e.returnValue = "";
  };
  window.addEventListener("beforeunload", onBeforeUnload);

  function announce(msg, isErr = false) {
    statusMsg = msg;
    statusKind = isErr ? "err" : "";
    live.textContent = msg;
  }

  /** Every mutation goes through here — marks the doc dirty, clears stale
   *  answers/clipboard notes and the save error, updates the indicator
   *  in place without a re-render (typing keeps focus). */
  function markDirty() {
    dirty = true;
    statusMsg = "";
    statusKind = "";
    briefText = "";
    copyMsg = "";
    const s = wrap.querySelector(".dk-save .dk-save-state");
    if (s) {
      s.textContent = "Unsaved changes";
      s.classList.remove("dk-save-err");
    }
    const box = wrap.querySelector(".dk-save .dk-prep-box");
    if (box) {
      const checks = preparation(doc);
      const t = box.querySelector(".dk-prep-text");
      if (t) t.textContent = `Prep ${checks.filter((c) => c.ok).length}/4`;
      box.querySelectorAll(".dk-seg").forEach((seg, i) => seg.classList.toggle("dk-seg-on", !!checks[i]?.ok));
      box.querySelectorAll(".dk-prep-list li").forEach((li, i) => {
        li.classList.toggle("dk-done", !!checks[i]?.ok);
        const live = li.querySelector(".dk-live");
        if (live) live.textContent = checks[i]?.ok ? "Done: " : "To do: ";
      });
    }
  }

  /** Preparation checklist — 4 named criteria, not a verification score. */
  const PREP_ITEMS = [
    ["objective", (m) => !!m.objective?.trim()],
    ["agenda fits the time budget", (m) => m.agenda.some((a) => a.text.trim()) && m.agenda.reduce((n, a) => n + a.minutes, 0) === m.duration],
    ["questions prepared", (m) => m.questions.some((q) => q.text.trim())],
    ["source checks", (m) => m.evidence.length > 0 && checkEvidence(m.evidence).every((c) => !c.issues.length && c.freshness !== "stale")],
  ];
  function preparation(m) {
    return PREP_ITEMS.map(([name, ok]) => ({ name, ok: ok(m) }));
  }
  const prepCount = (m) => preparation(m).filter((p) => p.ok).length;

  function confirmBox(title, body, choices) {
    return new Promise((resolve) => {
      dialog.replaceChildren(
        el("h2", { text: title }),
        el("p", { text: body }),
        el(
          "div",
          { class: "dk-dialog-actions" },
          choices.map(([label, value, cls]) =>
            btn(label, () => {
              dialog.close();
              resolve(value);
            }, cls ?? "dk-btn"),
          ),
        ),
      );
      dialog.oncancel = () => resolve("cancel"); // one handler — never stacks
      dialog.showModal();
    });
  }

  /** Loud carryover: before a follow-up meeting exists, show exactly what
   *  would come forward — unresolved actions with their ages and overdue
   *  state, unanswered questions, and what was decided last time — and let
   *  each item be opted out. The old silent copy made the series memory
   *  invisible; this panel is where the user learns the thread exists. */
  /** Shared carryover dialog body. `preview` is {actions, questions,
   *  decisionsRecap, empty} with items carrying whatever key shape the
   *  caller uses; keyOf(kind, item) extracts it. onStart receives the
   *  drop sets and produces the follow-up meeting. */
  function openCarryoverDialog({ title, preview, keyOf, onStart }) {
    const boxes = [];
    const itemRow = (kind, item) => {
      const box = el("input", { type: "checkbox", checked: "", "aria-label": `carry forward: ${item.text}` });
      box.checked = true;
      boxes.push({ kind, key: keyOf(kind, item), box });
      const bits = [item.text];
      if (item.owner) bits.push(`owner: ${item.owner}`);
      if (item.due) bits.push(`due: ${item.due}`);
      const meta = [];
      if (item.overdueDays) meta.push(`${item.overdueDays}d overdue`);
      else if (item.ageDays !== null && item.ageDays > 0) meta.push(`${item.ageDays}d old`);
      return el(
        "label",
        { class: "dk-carry-item" },
        box,
        el("span", { class: "dk-carry-text", text: bits.join(" — ") }),
        meta.length ? el("span", { class: "dk-carry-age", text: meta.join(" ") }) : null,
        item.overdueDays ? el("span", { class: "dk-overdue", text: "overdue" }) : null,
      );
    };
    const startWith = (drop) => {
      dialog.close();
      const target = onStart(drop);
      if (target) void openMeeting(target, { fresh: true });
    };
    const confirm = btn("Start with selected", () => {
      const drop = { actions: new Set(), questions: new Set() };
      for (const { kind, key, box } of boxes) {
        if (!box.checked) drop[kind].add(key);
      }
      startWith(drop);
    }, "dk-btn dk-primary");
    dialog.replaceChildren(
      el("h2", { text: title }),
      preview.empty
        ? el("p", { text: "Nothing unresolved carries forward — the follow-up starts clean." })
        : el("p", { class: "dk-note", text: "Unresolved work comes forward. Uncheck anything the follow-up should drop." }),
      preview.decisionsRecap
        ? el(
            "div",
            { class: "dk-carry-decisions" },
            el("h3", { text: "Decided last time" }),
            el("p", { text: preview.decisionsRecap }),
          )
        : null,
      preview.actions.length
        ? el(
            "div",
            { class: "dk-carry-group" },
            el("h3", { text: `Open actions (${preview.actions.length})` }),
            ...preview.actions.map((a) => itemRow("actions", a)),
          )
        : null,
      preview.questions.length
        ? el(
            "div",
            { class: "dk-carry-group" },
            el("h3", { text: `Unanswered questions (${preview.questions.length})` }),
            ...preview.questions.map((q) => itemRow("questions", q)),
          )
        : null,
      el(
        "div",
        { class: "dk-dialog-actions" },
        confirm,
        btn("Start empty", () => {
          startWith({
            actions: new Set(preview.actions.map((a) => keyOf("actions", a))),
            questions: new Set(preview.questions.map((q) => keyOf("questions", q))),
          });
        }, "dk-btn"),
        btn("Cancel", () => dialog.close(), "dk-btn"),
      ),
    );
    dialog.oncancel = () => {};
    dialog.showModal();
  }

  /** Per-meeting follow-up: carries this meeting's unresolved work, opted
   *  out by original item index. */
  function carryoverDialog(m) {
    openCarryoverDialog({
      title: `Next meeting with ${m.subject?.trim() || "this counterparty"}`,
      preview: carryoverPreview(m),
      keyOf: (kind, item) => item.index,
      onStart: (drop) => nextMeetingSelective(m, drop),
    });
  }

  /** Series follow-up: the pool is the whole thread's unresolved work,
   *  deduped across chained copies — opted out by normalised text. */
  function carryoverSeriesDialog(g) {
    openCarryoverDialog({
      title: `Next meeting in the ${g.subject} series`,
      preview: seriesCarryoverPool(g.meetings),
      keyOf: (kind, item) => item.key,
      onStart: (drop) => nextInSeries(g.meetings, drop),
    });
  }

  function guardLeave() {
    if (saving) return Promise.resolve("cancel"); // never navigate mid-write
    if (!dirty) return Promise.resolve("discard");
    return confirmBox(
      "Unsaved changes",
      "This meeting has unsaved changes. Save them before leaving?",
      [
        ["Save", "save", "dk-btn dk-primary"],
        ["Discard", "discard", "dk-btn"],
        ["Stay", "cancel", "dk-btn"],
      ],
    );
  }

  // ---------- persistence ----------

  const initialList = (async () => {
    try {
      const list = await store.list();
      if (!alive) return;
      meetings = list.filter(validMeeting);
      deskError = "";
    } catch {
      if (!alive) return;
      deskError = `Could not load meetings from ${storageLabel} — stored data was left untouched.`;
    }
    deskLoading = false;
    if (alive && view === "desk") render();
  })();

  /** Returns true on success. Never reports success on a rejected store —
   *  the draft stays dirty so nothing is silently lost. */
  async function saveMeeting() {
    if (!doc || saving) return false;
    const snapshot = clone(doc); // immutable: later edits can't mutate mid-save
    saving = true;
    screen.inert = true;
    render();
    try {
      await initialList.catch(() => {}); // never race the first read
      await store.save(snapshot);
      if (!alive) return false;
      const idx = meetings.findIndex((m) => m.id === snapshot.id);
      if (idx >= 0) meetings[idx] = snapshot;
      else meetings.push(snapshot);
      if (doc && doc.id === snapshot.id) dirty = false;
      announce("Saved.");
      stampOnce = true;
      return true;
    } catch {
      if (alive) announce("Save failed — your edits are still here. Try saving again.", true);
      return false;
    } finally {
      saving = false;
      screen.inert = false;
      if (alive) render();
    }
  }

  async function removeMeeting(id) {
    const m = meetings.find((x) => x.id === id);
    const yes = await confirmBox(
      "Delete meeting?",
      `"${m?.subject || "Untitled"}" will be permanently removed from ${storageLabel}.`,
      [
        ["Delete", "delete", "dk-btn dk-danger"],
        ["Cancel", "cancel", "dk-btn"],
      ],
    );
    if (yes !== "delete" || !alive) return;
    try {
      await store.remove(id);
      if (!alive) return;
      meetings = meetings.filter((x) => x.id !== id);
      deskStatus = "";
      announce("Deleted.");
    } catch {
      if (!alive) return;
      deskStatus = "Delete failed — the record was left in place. Try again.";
      announce(deskStatus, true);
    }
    render();
  }

  // ---------- navigation ----------

  async function openMeeting(target, { fresh } = {}) {
    const verdict = await guardLeave();
    if (!alive || verdict === "cancel") return;
    if (verdict === "save" && !(await saveMeeting())) return;
    if (!alive) return;
    doc = fresh ? target : clone(target);
    dirty = !!fresh;
    view = "editor";
    tab = "prepare";
    briefText = "";
    copyMsg = "";
    agendaIndex = 0;
    elapsedBase = 0;
    stopTimer();
    announce("");
    render();
  }

  function newMeeting(seed) {
    void openMeeting(createMeeting(seed), { fresh: true });
  }

  async function backToDesk() {
    const verdict = await guardLeave();
    if (!alive || verdict === "cancel") return;
    if (verdict === "save" && !(await saveMeeting())) return;
    if (!alive) return;
    doc = null;
    dirty = false;
    stopTimer();
    view = "desk";
    render();
  }

  function research() {
    if (!onResearch) return;
    // The transition carries only what the research form exists to review:
    // subject, time, kind — and attendee names, because attendee research is
    // the feature and the user reviews/edits the prefilled form before
    // anything billable happens. Notes, evidence, agenda and decisions NEVER
    // cross — freeform private content has no place in a search query.
    onResearch({
      subject: doc?.subject?.trim() ?? "",
      meetingAt: doc?.meetingAt ?? "",
      kind: doc?.kind ?? "general",
      people: doc?.people?.trim() ?? "",
    });
  }

  /** Web-only hand-off to the living brief. The draft is cloned — the living
   *  view works on its own copy until applyLiving commits it back. */
  function launchLiving() {
    if (!alive || saving || !onLiving) return;
    if (timerRunning()) {
      elapsedBase = currentElapsed();
      stopTimer();
    }
    onLiving(doc ? clone(doc) : null, dirty);
  }

  // ---------- timer ----------

  const timerRunning = () => timerStart !== null;
  const currentElapsed = () =>
    elapsedBase + (timerStart !== null ? Math.max(0, (Date.now() - timerStart) / 1000) : 0);

  function stopTimer() {
    if (timerId !== null) clearInterval(timerId);
    timerId = null;
    timerStart = null;
  }

  function pauseTimer() {
    elapsedBase = currentElapsed();
    stopTimer();
    render();
  }

  function startTimer() {
    if (timerRunning()) return;
    timerStart = Date.now();
    timerId = setInterval(() => {
      if (!alive) return stopTimer();
      const t = wrap.querySelector("[data-timer]");
      if (t) t.textContent = timerText();
    }, 250);
    render();
  }

  function resetTimer() {
    elapsedBase = 0;
    if (timerRunning()) timerStart = Date.now();
    render();
  }

  function timerText() {
    const item = doc?.agenda?.[agendaIndex];
    const budget = (item?.minutes ?? 0) * 60;
    const left = Math.round(budget - currentElapsed());
    const mm = Math.floor(Math.abs(left) / 60);
    const ss = Math.abs(left) % 60;
    return `${left < 0 ? "+" : ""}${mm}:${String(ss).padStart(2, "0")}`;
  }

  // Any structural change to the agenda plan restarts the meeting clock —
  // a stale countdown must never carry into a different plan.
  function resetPlan() {
    agendaIndex = 0;
    elapsedBase = 0;
    stopTimer();
  }

  function nextAgendaItem() {
    if (agendaIndex < doc.agenda.length - 1) {
      agendaIndex += 1;
      elapsedBase = 0;
      if (timerRunning()) timerStart = Date.now();
    } else {
      // last item completed — stop the clock
      agendaIndex = doc.agenda.length;
      pauseTimer();
      return;
    }
    render();
  }

  // ---------- mutate + mark dirty ----------

  function edit(fn) {
    fn(doc);
    markDirty();
    render();
  }

  // ---------- renderers ----------

  function deskView() {
    const now = new Date();
    const folio = now.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });

    const empty = !deskLoading && !meetings.length && !deskError && !importState;
    const kids = [
      el(
        "header",
        { class: `dk-desk-head${empty ? " dk-welcome" : ""}` },
        el(
          "div",
          { class: "dk-desk-title" },
          el("p", { class: "dk-kicker", text: folio }),
          el("h1", { class: "dk-masthead" }, "Meeting ", el("em", { text: "desk" })),
          el(
            "div",
            { class: "dk-desk-actions" },
            btn("+ New meeting", () => newMeeting(), "dk-btn dk-primary"),
            btn("Try an example", () => void openMeeting(exampleMeeting(), { fresh: true }), "dk-btn dk-quiet"),
            // Import belongs in first-run reach — a new user's most natural
            // first act is bringing their calendar in, and the populated-desk
            // tools don't exist yet when the desk is empty.
            empty ? btn("Import calendar", () => importDialog(), "dk-btn dk-quiet") : null,
            onLiving ? btn("Living brief ↗", launchLiving, "dk-btn dk-quiet dk-underline") : null,
          ),
        ),
        empty ? deskIllustration() : null,
      ),
    ];

    if (deskLoading) kids.push(el("p", { class: "dk-note", text: "Loading…" }));
    if (deskError) kids.push(el("p", { class: "dk-error", role: "alert", text: deskError }));
    if (deskStatus) kids.push(el("p", { class: "dk-error", role: "alert", text: deskStatus }));

    if (empty) {
      kids.push(
        el(
          "section",
          { class: "dk-templates", "aria-label": "Playbooks" },
          el(
            "div",
            { class: "dk-tpl-head" },
            el("p", { class: "dk-kicker", text: "Playbooks" }),
            el("span", { class: "dk-tpl-meta", text: "30 min each" }),
          ),
          MEETING_KINDS.map((kind) =>
            el(
              "button",
              {
                type: "button",
                class: "dk-tpl",
                onclick: () => newMeeting({ kind, duration: 30, ...playbook(kind, 30) }),
              },
              playbookIcon(kind),
              el("span", { class: "dk-tpl-name", text: KIND_NAME[kind] ?? kind }),
              el("span", { class: "dk-tpl-arrow", "aria-hidden": "true", text: "→" }),
            ),
          ),
        ),
      );
    }

    if (meetings.length || importState) {
      const repaint = () => {
        const list = wrap.querySelector(".dk-desk-list");
        if (list) list.replaceWith(currentDeskList());
      };
      kids.push(
        el(
          "div",
          { class: "dk-row dk-desk-tools" },
          el("input", {
            class: "dk-input dk-search dk-grow",
            type: "search",
            placeholder: "Search subject, type, people…",
            "aria-label": "Search meetings",
            value: search,
            oninput: (e) => {
              search = e.target.value;
              repaint();
            },
          }),
          el(
            "select",
            {
              class: "dk-input dk-filter",
              "aria-label": "Filter meetings",
              onchange: (e) => {
                deskFilter = e.target.value;
                repaint();
              },
            },
            (deskMode === "date"
              ? [["all", "All"], ["upcoming", "Upcoming"], ["undated", "Undated"], ["earlier", "Earlier"], ["followups", "Open follow-ups"]]
              : [["all", "All"], ["followups", "Open follow-ups"]]
            ).map(([v, l]) =>
              el("option", { value: v, text: l, selected: deskFilter === v ? "" : null }),
            ),
          ),
          el(
            "div",
            { class: "dk-viewtoggle", role: "group", "aria-label": "Desk layout" },
            btn("Series", () => { deskMode = "series"; if (!["all", "followups"].includes(deskFilter)) deskFilter = "all"; repaint(); }, `dk-btn dk-small${deskMode === "series" ? " dk-toggle-on" : " dk-quiet"}`),
            btn("By date", () => { deskMode = "date"; repaint(); }, `dk-btn dk-small${deskMode === "date" ? " dk-toggle-on" : " dk-quiet"}`),
          ),
          btn("Import calendar", () => importDialog(), "dk-btn dk-small dk-quiet", { title: "Import an .ics file or paste a calendar invite — nothing is saved until you review it" }),
        ),
      );
      kids.push(currentDeskList());
    }

    // quiet ruled utility line — optional research is a secondary action
    kids.push(
      el(
        "div",
        { class: "dk-utility" },
        onResearch
          ? el(
              "button",
              { type: "button", class: "dk-utility-btn", onclick: () => onResearch({ subject: "", meetingAt: "", kind: "general" }) },
              magnifierIcon(),
              "Research (optional AI)",
            )
          : null,
        el("p", { class: "dk-storage", text: `Saved in ${storageLabel} · no AI required` }),
      ),
    );
    return kids;
  }

  function currentDeskList() {
    const now = localNow();
    const match = (m) => {
      if (!search.trim()) return true;
      const hay = `${m.subject} ${m.kind} ${m.people}`.toLowerCase();
      return hay.includes(search.trim().toLowerCase());
    };
    if (deskMode === "series") return seriesDeskList(match);
    if (importState) return importReviewList();
    const upcoming = meetings.filter((m) => m.meetingAt && m.meetingAt >= now && match(m)).sort((a, b) => a.meetingAt.localeCompare(b.meetingAt));
    const undated = meetings.filter((m) => !m.meetingAt && match(m));
    const past = meetings.filter((m) => m.meetingAt && m.meetingAt < now && match(m)).sort((a, b) => b.meetingAt.localeCompare(a.meetingAt));
    const openFollow = (m) => (m.actions ?? []).some((a) => a.text.trim() && !a.done) || (m.questions ?? []).some((q) => q.text.trim() && !q.done);
    if (deskFilter === "followups") {
      const rows = meetings.filter((m) => openFollow(m) && match(m));
      return deskList([], [], [], rows);
    }
    return deskList(
      deskFilter === "all" || deskFilter === "upcoming" ? upcoming : [],
      deskFilter === "all" || deskFilter === "undated" ? undated : [],
      deskFilter === "all" || deskFilter === "earlier" ? past : [],
    );
  }

  /** The relationship view: meetings grouped into series threads. A series
   *  is a counterparty, not an event — the desk leads with what the thread
   *  still owes you (open work aggregated across every meeting in it). */
  function seriesDeskList(match) {
    if (importState) return importReviewList();
    const hasOpenWork = (m) =>
      (m.actions ?? []).some((a) => a.text.trim() && !a.done) ||
      (m.questions ?? []).some((q) => q.text.trim() && !q.done);
    const matched = meetings.filter(match).filter((m) => deskFilter !== "followups" || hasOpenWork(m));
    const groups = groupSeries(matched);
    const multi = groups.filter((g) => g.size > 1);
    const single = groups.filter((g) => g.size === 1);
    const today = new Date().toISOString().slice(0, 10);
    const kids = [];
    if (!groups.length) {
      kids.push(el("p", { class: "dk-note", text: "Nothing matches that search." }));
    }
    for (const g of multi) kids.push(seriesSection(g, today));
    if (single.length) {
      kids.push(
        el(
          "section",
          {},
          el("h2", { class: "dk-desk-group", text: "One-off meetings" }),
          ...single.map((g) => deskRow(g.meetings[0])),
        ),
      );
    }
    return el("div", { class: "dk-desk-list" }, ...kids);
  }

  function seriesSection(g, today) {
    const digest = seriesDigest(g.meetings, today);
    const overdue = digest.openActions.filter((a) => a.overdueDays).length;
    const upcoming = g.meetings.filter((m) => m.meetingAt && m.meetingAt >= localNow()).sort((a, b) => a.meetingAt.localeCompare(b.meetingAt))[0];
    const metaBits = [`${g.size} meetings`];
    if (upcoming) metaBits.push(`next ${fmtWhen(upcoming.meetingAt)}`);
    if (digest.openActions.length) metaBits.push(`${digest.openActions.length} open action${digest.openActions.length === 1 ? "" : "s"}`);
    if (digest.decisionLog.length) metaBits.push(`${digest.decisionLog.length} decision record${digest.decisionLog.length === 1 ? "" : "s"}`);
    return el(
      "section",
      { class: "dk-series" },
      el(
        "div",
        { class: "dk-series-head" },
        el(
          "div",
          { class: "dk-series-title" },
          el("h2", { class: "dk-series-subject", text: g.subject }),
          el("span", { class: "dk-series-meta", text: metaBits.join(" · ") }),
          overdue ? el("span", { class: "dk-overdue", text: `${overdue} overdue` }) : null,
        ),
        el(
          "div",
          { class: "dk-series-actions" },
          btn("Next meeting", () => carryoverSeriesDialog(g), "dk-btn dk-small", { "aria-label": `Start follow-up meeting in the ${g.subject} series` }),
        ),
      ),
      seriesDigestPanel(g, digest, today),
      ...[...g.meetings].sort((a, b) => (b.meetingAt || "").localeCompare(a.meetingAt || "")).map(deskRow),
    );
  }

  /** The thread made visible: timeline, aggregated open work with ages,
   *  the decision log, and a series-scoped ask. Collapsed by default —
   *  the header already carries the summary. */
  function seriesDigestPanel(g, digest, today) {
    const fmt = (m) => (m ? fmtWhen(m) : "undated");
    const timeline = g.meetings
      .filter((m) => m.meetingAt)
      .map((m) => `${fmt(m.meetingAt)}${m.meetingAt >= localNow() ? " (scheduled)" : ""}`)
      .join(" → ");
    const askBox = el("input", {
      class: "dk-input dk-grow",
      placeholder: "Ask across the series — e.g. what did we decide?",
      maxlength: 400,
      "aria-label": `Ask across the ${g.subject} series`,
    });
    const answer = seriesAnswers[g.key]
      ? el("pre", { class: "dk-answer", role: "status", text: seriesAnswers[g.key] })
      : null;
    return el(
      "details",
      {
        class: "dk-digest",
        open: seriesOpen.has(g.key) ? "" : null,
        ontoggle: (e) => {
          if (e.currentTarget.open) seriesOpen.add(g.key);
          else seriesOpen.delete(g.key);
        },
      },
      el("summary", { text: `Series thread — timeline, open work, decisions` }),
      el(
        "div",
        { class: "dk-digest-body" },
        timeline ? el("p", { class: "dk-timeline", text: timeline }) : el("p", { class: "dk-note", text: "No dated meetings yet." }),
        digest.openActions.length
          ? el(
              "div",
              {},
              el("h4", { text: `Open actions across the series (${digest.openActions.length})` }),
              el(
                "ul",
                { class: "dk-openwork" },
                digest.openActions.slice(0, 8).map((a) =>
                  el(
                    "li",
                    {},
                    `${a.text} — from ${fmt(a.meetingAt)}`,
                    a.owner ? ` · ${a.owner}` : "",
                    a.due ? ` · due ${a.due}` : "",
                    a.overdueDays ? ` · ${a.overdueDays}d overdue` : a.ageDays ? ` · ${a.ageDays}d old` : "",
                  ),
                ),
                digest.openActions.length > 8 ? el("li", { class: "dk-note", text: `…and ${digest.openActions.length - 8} more` }) : null,
              ),
            )
          : el("p", { class: "dk-note", text: "No open actions anywhere in the series." }),
        digest.decisionLog.length
          ? el(
              "div",
              {},
              el("h4", { text: "Decision log" }),
              el(
                "ul",
                { class: "dk-openwork" },
                digest.decisionLog.slice(-4).map((d) => el("li", {}, `${fmt(d.meetingAt)} — ${d.decisions.length > 140 ? `${d.decisions.slice(0, 140)}…` : d.decisions}`)),
              ),
            )
          : null,
        el(
          "form",
          {
            class: "dk-ask-form",
            onsubmit: (e) => {
              e.preventDefault();
              const q = askBox.value.trim();
              if (!q) return;
              seriesAnswers[g.key] = askSeries(g.meetings, q) ?? "That question is not series-shaped — open a meeting and ask it there.";
              askBox.value = "";
              render();
            },
          },
          askBox,
          btn("Ask", null, "dk-btn", { type: "submit" }),
        ),
        answer,
      ),
    );
  }

  /** Import review — drafts never save silently. Every row shows what will
   *  be stored and whether it joins an existing series. */
  function importReviewList() {
    const s = importState;
    const toggle = btn("Save 0 meetings", () => void saveImport(), "dk-btn dk-primary");
    const refresh = () => {
      const n = s.drafts.filter((d) => d.include).length;
      toggle.textContent = `Save ${n} meeting${n === 1 ? "" : "s"}`;
      toggle.disabled = !n;
    };
    s.refreshImportCount = refresh;
    const rows = s.drafts.map((d, i) =>
      el(
        "article",
        { class: "dk-card dk-import-row" },
        el(
          "label",
          { class: "dk-carry-item" },
          (() => {
            const box = el("input", { type: "checkbox", "aria-label": `include ${d.draft.subject}` });
            box.checked = d.include;
            box.onchange = () => { d.include = box.checked; refresh(); };
            return box;
          })(),
          el(
            "span",
            { class: "dk-carry-text" },
            el("strong", { text: d.draft.subject || "Untitled" }),
            ` — ${fmtWhen(d.draft.meetingAt)} · ${d.draft.duration} min`,
            d.draft.people ? ` · ${d.draft.people.slice(0, 80)}` : "",
          ),
          d.recurring ? el("span", { class: "dk-series-chip", text: "recurring" }) : null,
          d.seriesMatch ? el("span", { class: "dk-series-chip dk-chip-join", text: `joins series: ${d.seriesMatch}` }) : null,
          d.existingMatch
            ? d.changes.length
              ? el("span", { class: "dk-series-chip dk-chip-join", text: `re-import — updates ${d.changes.join(" + ")}` })
              : el("span", { class: "dk-series-chip", text: "already imported — unchanged" })
            : null,
        ),
      ),
    );
    queueMicrotask(refresh);
    return el(
      "div",
      { class: "dk-desk-list" },
      el(
        "section",
        { class: "dk-import-review" },
        el("h2", { class: "dk-desk-group", text: `Import review — ${s.drafts.length} meeting${s.drafts.length === 1 ? "" : "s"} found` }),
        s.errors.length
          ? el("ul", { class: "dk-import-errors" }, s.errors.map((e) => el("li", { class: "dk-note", text: e })))
          : null,
        ...rows,
        el(
          "div",
          { class: "dk-dialog-actions" },
          toggle,
          btn("Cancel import", () => { importState = null; render(); }, "dk-btn"),
        ),
      ),
    );
  }

  async function saveImport() {
    const s = importState;
    if (!s) return;
    const chosen = s.drafts.filter((d) => d.include);
    if (!chosen.length) return;
    let saved = 0;
    let updated = 0;
    const failures = [];
    for (const item of chosen) {
      try {
        await initialList.catch(() => {});
        if (item.existingMatch) {
          // Update in place: scheduling fields are calendar-owned and move
          // with the re-import; notes, evidence, decisions, actions and
          // anything the user wrote are never touched.
          const target = item.existingMatch;
          const merged = {
            ...target,
            meetingAt: item.draft.meetingAt,
            people: item.draft.people,
            duration: item.draft.duration,
          };
          await store.save(merged);
          const idx = meetings.findIndex((m) => m.id === target.id);
          if (idx >= 0) meetings[idx] = merged;
          updated += 1;
        } else {
          await store.save(item.draft);
          const idx = meetings.findIndex((m) => m.id === item.draft.id);
          if (idx >= 0) meetings[idx] = item.draft;
          else meetings.push(item.draft);
          saved += 1;
        }
      } catch {
        failures.push(item.draft.subject || "Untitled");
      }
    }
    importState = null;
    deskStatus = failures.length
      ? `Imported ${saved}, updated ${updated}; ${failures.length} failed to save (${failures.join(", ")}) — try again.`
      : "";
    if (!failures.length) {
      const bits = [];
      if (saved) bits.push(`imported ${saved}`);
      if (updated) bits.push(`updated ${updated} in place`);
      announce(bits.length ? `${bits.join(", ")} — calendar re-imports update rather than duplicate.` : "Nothing new to import.");
    }
    render();
  }

  /** Import entry: a file picker for .ics plus paste boxes for raw calendar
   *  text or a copied invite. Nothing is written at this point — parsing
   *  only fills the review screen. */
  function importDialog() {
    const fileInput = el("input", { type: "file", accept: ".ics,text/calendar", class: "dk-input" });
    const paste = el("textarea", { class: "dk-input dk-import-paste", rows: 6, placeholder: "…or paste .ics content here", "aria-label": "Paste .ics content" });
    const invite = el("textarea", { class: "dk-input dk-import-paste", rows: 4, placeholder: "…or paste a calendar invite email here (single meeting)", "aria-label": "Paste a calendar invite" });
    const errLine = el("p", { class: "dk-error", role: "alert" });
    const openParsed = (text) => {
      const { events, errors } = parseIcs(text);
      if (!events.length) {
        errLine.textContent = errors.length ? errors.join("; ") : "No events found in that input.";
        return;
      }
      const existing = new Set(meetings.map((m) => seriesKey(m.subject)).filter(Boolean));
      const seen = new Set();
      const byUid = new Map(meetings.filter((m) => m.icsUid).map((m) => [m.icsUid, m]));
      const drafts = icsToMeetings(events).map((d) => {
        const key = seriesKey(d.draft.subject);
        let seriesMatch = null;
        if (key && existing.has(key)) {
          seriesMatch = meetings.find((m) => seriesKey(m.subject) === key)?.subject?.trim() ?? null;
        } else if (key && seen.has(key)) {
          seriesMatch = "another imported meeting";
        }
        if (key) seen.add(key);
        // Re-import merge: the calendar's own UID says this event is already
        // here. Detect what actually changed; unchanged events default out.
        let existingMatch = null;
        let changes = [];
        if (d.uid && byUid.has(d.uid)) {
          existingMatch = byUid.get(d.uid);
          if (existingMatch.meetingAt !== d.draft.meetingAt) changes.push("time");
          if ((existingMatch.people ?? "") !== (d.draft.people ?? "")) changes.push("people");
          if ((existingMatch.duration ?? 30) !== d.draft.duration) changes.push("duration");
        }
        return {
          ...d,
          include: !existingMatch || changes.length > 0, // unchanged re-imports default out — nothing to do
          seriesMatch,
          existingMatch,
          changes,
        };
      });
      dialog.close();
      importState = { drafts, errors };
      deskMode = "series";
      render();
    };
    dialog.replaceChildren(
      el("h2", { text: "Import calendar" }),
      el("p", { class: "dk-note", text: "Files and pasted text never leave this app — parsing is local, and nothing is saved until the review screen. No calendar account is connected, ever." }),
      fileInput,
      paste,
      invite,
      errLine,
      el(
        "div",
        { class: "dk-dialog-actions" },
        btn("Review .ics import", () => {
          const file = fileInput.files?.[0];
          if (file) {
            file.text().then(openParsed, () => { errLine.textContent = "Could not read that file."; });
          } else if (paste.value.trim()) {
            openParsed(paste.value);
          } else {
            errLine.textContent = "Choose an .ics file or paste its content first.";
          }
        }, "dk-btn dk-primary"),
        btn("Use pasted invite", () => {
          const parsed = parseInviteText(invite.value);
          if (!parsed) {
            errLine.textContent = "Could not find invite details in that text — paste the invite body with its When/Who lines.";
            return;
          }
          dialog.close();
          void openMeeting(createMeeting(parsed), { fresh: true });
        }, "dk-btn"),
        btn("Cancel", () => dialog.close(), "dk-btn"),
      ),
    );
    fileInput.onchange = () => { paste.value = ""; };
    dialog.oncancel = () => {};
    dialog.showModal();
  }

  function deskList(upcoming, undated, past, followups = null) {
    const group = (label, rows) =>
      rows.length
        ? el(
            "section",
            {},
            el("h2", { class: "dk-desk-group", text: label }),
            ...rows.map(deskRow),
          )
        : null;
    const nothing = !upcoming.length && !undated.length && !past.length && !(followups ?? []).length;
    return el(
      "div",
      { class: "dk-desk-list" },
      followups ? group("Open follow-ups", followups) : null,
      group("Upcoming", upcoming),
      group("Undated", undated),
      group("Earlier", past),
      nothing ? el("p", { class: "dk-note", text: "Nothing matches that view." }) : null,
    );
  }

  function deskRow(m) {
    const open = (m.actions ?? []).filter((a) => a.text.trim() && !a.done);
    const today = new Date().toISOString().slice(0, 10);
    const overdueCount = open.filter((a) => a.due?.trim() && a.due.trim().slice(0, 10) < today).length;
    const when = fmtWhen(m.meetingAt);
    const first = open[0];
    const detail = first
      ? ` — ${first.text.trim()}${first.owner?.trim() ? ` (${first.owner.trim()}${first.due?.trim() ? `, due ${first.due.trim()}` : ""})` : first.due?.trim() ? ` (due ${first.due.trim()})` : ""}`
      : "";
    return el(
      "article",
      { class: "dk-card" },
      el(
        "button",
        { type: "button", class: "dk-card-main", onclick: () => void openMeeting(m) },
        el("span", { class: "dk-card-subject", text: `${m.livingExample ? "Example · " : ""}${m.subject || "Untitled meeting"}` }),
        el("span", { class: "dk-card-meta", text: `${when} · ${m.kind}${m.people ? ` · ${m.people}` : ""}` }),
        el("span", {
          class: "dk-card-meta dk-prep",
          text: `Prep ${prepCount(m)}/4`,
          title: `Still needed: ${preparation(m).filter((x) => !x.ok).map((x) => x.name).join("; ") || "nothing — ready"}`,
        }),
        open.length
          ? el("span", { class: `dk-card-open${overdueCount ? " dk-open-overdue" : ""}`, text: `${open.length} open action${open.length === 1 ? "" : "s"}${overdueCount ? ` — ${overdueCount} overdue` : ""}${detail}` })
          : null,
      ),
      el(
        "div",
        { class: "dk-card-actions" },
        btn("Duplicate", () => {
          const copy = clone(m);
          copy.id = crypto.randomUUID();
          copy.meetingAt = "";
          void openMeeting(copy, { fresh: true });
        }, "dk-btn dk-small", { "aria-label": `Duplicate ${m.subject || "meeting"}` }),
        btn("Next meeting", () => carryoverDialog(m), "dk-btn dk-small", { "aria-label": `Start follow-up meeting after ${m.subject || "meeting"}` }),
        btn("Delete", () => void removeMeeting(m.id), "dk-btn dk-small dk-danger", { "aria-label": `Delete ${m.subject || "meeting"}` }),
      ),
    );
  }

  function editorView() {
    return [
      el(
        "header",
        { class: "dk-ed-head" },
        btn("← Desk", () => void backToDesk(), "dk-btn dk-small"),
        onLiving ? btn("Living brief ↗", launchLiving, "dk-btn dk-small dk-quiet dk-underline") : null,
        el("h1", { class: "dk-ed-title", text: `${doc.livingExample ? "Example · " : ""}${doc.subject?.trim() || "New meeting"}` }),
        el(
          "nav",
          { class: "dk-tabs", "aria-label": "Workspace sections" },
          TABS.map(([id, label]) =>
            btn(label, () => {
              if (tab === "meeting" && id !== "meeting" && timerRunning()) {
                elapsedBase = currentElapsed(); // pause the meeting clock off-tab
                stopTimer();
              }
              tab = id;
              briefText = "";
              copyMsg = "";
              render();
            }, `dk-tab${tab === id ? " dk-tab-on" : ""}`, { "aria-current": tab === id ? "page" : null }),
          ),
        ),
        el(
          "div",
          { class: "dk-save" },
          (() => {
            const checks = preparation(doc);
            return el(
              "details",
              {
                class: "dk-prep-box",
                onfocusout: (e) => {
                  if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false;
                },
                onkeydown: (e) => {
                  if (e.key === "Escape") e.currentTarget.open = false;
                },
              },
              el(
                "summary",
                { class: "dk-prep", title: "Preparation checklist" },
                el(
                  "span",
                  { class: "dk-prep-segs", "aria-hidden": "true" },
                  checks.map((c) => el("i", { class: `dk-seg${c.ok ? " dk-seg-on" : ""}` })),
                ),
                el("span", { class: "dk-prep-text", text: `Prep ${checks.filter((c) => c.ok).length}/4` }),
                el("span", { class: "dk-caret", "aria-hidden": "true", text: "▾" }),
              ),
              el(
                "ul",
                { class: "dk-prep-list" },
                checks.map((c) =>
                  el(
                    "li",
                    { class: c.ok ? "dk-done" : "" },
                    el("span", { class: "dk-live", text: c.ok ? "Done: " : "To do: " }),
                    c.name,
                  ),
                ),
              ),
            );
          })(),
          el(
            "span",
            {
              class: `dk-save-state${statusKind === "err" ? " dk-save-err" : ""}`,
              role: "status",
            },
            !saving && !dirty && statusMsg === "Saved."
              ? el("span", { class: `dk-stamp${stampOnce ? " dk-stamp-anim" : ""}`, "aria-hidden": "true", text: "✓" })
              : null,
            saving ? "Saving…" : statusMsg || (dirty ? "Unsaved changes" : "Saved"),
          ),
          btn("Save meeting", () => void saveMeeting(), "dk-btn dk-primary", { disabled: saving || null }),
          el("span", { class: "dk-storage", text: `Storage: ${storageLabel}` }),
        ),
      ),
      doc.importNotice
        ? el("p", { class: "dk-banner", role: "note", text: "Imported from research — check each claim against the original sources before relying on it." })
        : null,
      tab === "prepare" ? prepareTab() : tab === "evidence" ? evidenceTab() : tab === "meeting" ? meetingTab() : briefTab(),
    ];
  }

  // ---------- Prepare ----------

  function field(label, input) {
    return el("label", { class: "dk-field" }, el("span", { class: "dk-label", text: label }), input);
  }

  function updateBudget() {
    const used = doc.agenda.reduce((s, a) => s + (Number(a.minutes) || 0), 0);
    const b = wrap.querySelector(".dk-budget");
    if (!b) return;
    const over = used - doc.duration;
    b.textContent = `Agenda ${used}/${doc.duration} min — ${over > 0 ? `${over} min over` : over === 0 ? "fits exactly" : `${-over} min spare`}`;
    b.className = `dk-budget ${over > 0 ? "dk-over" : over === 0 ? "dk-fit" : "dk-under"}`;
  }

  function prepareTab() {
    const used = doc.agenda.reduce((s, a) => s + (Number(a.minutes) || 0), 0);
    const budgetCls = used > doc.duration ? "dk-over" : used === doc.duration ? "dk-fit" : "dk-under";
    const budgetMsg = used > doc.duration ? `${used - doc.duration} min over` : used === doc.duration ? "fits exactly" : `${doc.duration - used} min spare`;

    const applyPlaybook = async () => {
      const hasManual = doc.agenda.some((a) => a.text.trim()) || doc.questions.some((q) => q.text.trim());
      if (hasManual) {
        const choice = await confirmBox(
          "Use playbook?",
          "This replaces the current agenda and adds the playbook's questions. Your existing questions are kept.",
          [
            ["Replace agenda, keep questions", "replace", "dk-btn dk-primary"],
            ["Cancel", "cancel", "dk-btn"],
          ],
        );
        if (choice !== "replace" || !alive) return;
      }
      const plan = playbook(doc.kind, doc.duration);
      resetPlan();
      edit((d) => {
        d.agenda = plan.agenda;
        d.questions = [...d.questions, ...plan.questions];
        if (!d.opening.trim()) d.opening = plan.opening;
      });
    };

    return el(
      "section",
      { class: "dk-pane" },
      el(
        "div",
        { class: "dk-grid" },
        field(
          "Meeting with",
          el("input", {
            class: "dk-input",
            value: doc.subject,
            placeholder: "e.g. Stripe partnership",
            maxlength: 200,
            oninput: (e) => {
              doc.subject = e.target.value;
              markDirty();
              const t = wrap.querySelector(".dk-ed-title");
              if (t) t.textContent = `${doc.livingExample ? "Example · " : ""}${doc.subject.trim() || "New meeting"}`;
            },
          }),
        ),
        field(
          "When (local time)",
          el("input", {
            class: "dk-input",
            type: "datetime-local",
            value: doc.meetingAt,
            oninput: (e) => {
              doc.meetingAt = e.target.value;
              markDirty();
            },
          }),
        ),
        field(
          "Type",
          el(
            "select",
            {
              class: "dk-input",
              onchange: (e) => {
                doc.kind = e.target.value;
                markDirty();
                const pb = wrap.querySelector("[data-playbook]");
                if (pb) pb.textContent = `Use ${doc.kind} playbook`;
              },
            },
            MEETING_KINDS.map((k) => el("option", { value: k, selected: k === doc.kind }, k)),
          ),
        ),
        field(
          "Duration (minutes)",
          el("input", {
            class: "dk-input",
            type: "number",
            min: 5,
            max: 480,
            value: doc.duration,
            oninput: (e) => {
              const n = Math.round(Number(e.target.value));
              if (Number.isFinite(n)) doc.duration = Math.min(480, Math.max(5, n));
              markDirty();
              updateBudget();
            },
            onchange: (e) => {
              e.target.value = doc.duration;
            },
          }),
        ),
        field(
          "People & contacts",
          el("input", {
            class: "dk-input",
            value: doc.people,
            placeholder: "e.g. Priya (BD lead), Sam (eng)",
            maxlength: 400,
            oninput: (e) => {
              doc.people = e.target.value;
              markDirty();
            },
          }),
        ),
      ),
      field(
        "Objective",
        el("textarea", {
          class: "dk-input dk-area",
          rows: 2,
          maxlength: 1000,
          placeholder: "What would make this a win?",
          value: doc.objective,
          oninput: (e) => {
            doc.objective = e.target.value;
            markDirty();
          },
        }),
      ),
      field(
        "Opening line",
        el("textarea", {
          class: "dk-input dk-area",
          rows: 2,
          maxlength: 1000,
          value: doc.opening,
          oninput: (e) => {
            doc.opening = e.target.value;
            markDirty();
          },
        }),
      ),
      el(
        "div",
        { class: "dk-row" },
        btn(`Use ${doc.kind} playbook`, () => void applyPlaybook(), "dk-btn", { "data-playbook": "" }),
        onResearch ? btn("Research (optional AI)", research, "dk-btn") : null,
        el("span", { class: `dk-budget ${budgetCls}`, text: `Agenda ${used}/${doc.duration} min — ${budgetMsg}` }),
      ),
      el(
        "div",
        { class: "dk-subhead" },
        el("h2", { text: "Agenda" }),
        btn("Add item", () => { resetPlan(); edit((d) => d.agenda.push({ text: "", minutes: 5 })); }, "dk-btn dk-small"),
      ),
      el(
        "ol",
        { class: "dk-agenda" },
        doc.agenda.map((a, i) =>
          el(
            "li",
            { class: "dk-agenda-row" },
            el("input", {
              class: "dk-input dk-grow",
              value: a.text,
              placeholder: "Agenda item",
              "aria-label": `Agenda item ${i + 1}`,
              oninput: (e) => {
                a.text = e.target.value;
                markDirty();
              },
            }),
            el("input", {
              class: "dk-input dk-min",
              type: "number",
              min: 1,
              max: 480,
              value: a.minutes,
              "aria-label": `Minutes for item ${i + 1}`,
              oninput: (e) => {
                const n = Math.round(Number(e.target.value));
                if (Number.isFinite(n)) a.minutes = Math.min(480, Math.max(1, n));
                markDirty();
                updateBudget();
              },
            }),
            btn("↑", () => { resetPlan(); edit((d) => d.agenda.splice(i - 1, 0, d.agenda.splice(i, 1)[0])); }, "dk-btn dk-icon", { "aria-label": `Move item ${i + 1} up`, disabled: i === 0 || null }),
            btn("↓", () => { resetPlan(); edit((d) => d.agenda.splice(i + 1, 0, d.agenda.splice(i, 1)[0])); }, "dk-btn dk-icon", { "aria-label": `Move item ${i + 1} down`, disabled: i === doc.agenda.length - 1 || null }),
            btn("×", () => { resetPlan(); edit((d) => d.agenda.splice(i, 1)); }, "dk-btn dk-icon", { "aria-label": `Remove item ${i + 1}` }),
          ),
        ),
      ),
      el(
        "div",
        { class: "dk-subhead" },
        el("h2", { text: "Questions" }),
        btn("Add question", () => edit((d) => d.questions.push({ text: "", done: false })), "dk-btn dk-small"),
      ),
      el(
        "ul",
        { class: "dk-questions" },
        doc.questions.map((q, i) =>
          el(
            "li",
            { class: "dk-q-row" },
            el("input", {
              class: "dk-input dk-grow",
              value: q.text,
              placeholder: "Question",
              "aria-label": `Question ${i + 1}`,
              oninput: (e) => {
                q.text = e.target.value;
                markDirty();
              },
            }),
            btn("×", () => edit((d) => { d.questions.splice(i, 1); delete d.tablePlan; }), "dk-btn dk-icon", { "aria-label": `Remove question ${i + 1}` }),
          ),
        ),
      ),
    );
  }

  // ---------- Evidence ----------

  function updateEvidenceStatus() {
    const checked = checkEvidence(doc.evidence);
    const flagged = checked.filter((c) => c.issues.length).length;
    const staleN = checked.filter((c) => c.freshness === "stale" || c.freshness === "future").length;
    const counts = wrap.querySelector(".dk-counts");
    if (counts) counts.textContent = `${doc.evidence.length} source(s) · ${flagged} needing review · ${staleN} stale or future-dated`;
    wrap.querySelectorAll(".dk-ev").forEach((fs, i) => {
      const c = checked[i];
      if (!c) return;
      fs.classList.toggle("dk-ev-bad", c.issues.length > 0);
      const badge = fs.querySelector(".dk-ev-status");
      if (!badge) return;
      badge.textContent = c.issues.length ? `Needs review: ${c.issues.join("; ")}` : `OK — ${c.freshness}`;
      badge.className = `dk-ev-status ${c.issues.length ? "dk-flag" : "dk-ok"}`;
    });
  }

  function evidenceTab() {
    const checked = checkEvidence(doc.evidence);
    const flagged = checked.filter((c) => c.issues.length).length;
    const staleN = checked.filter((c) => c.freshness === "stale" || c.freshness === "future").length;
    return el(
      "section",
      { class: "dk-pane" },
      el("h2", { text: "Evidence" }),
      el("p", {
        class: "dk-note",
        text: "Checks quotes and figures against your excerpts, not whether a claim is true.",
      }),
      el(
        "details",
        { class: "dk-how" },
        el("summary", { text: "How checks work" }),
        el("p", { text: "URLs aren't fetched. Quotes must match exactly, apart from spacing. Numbers are normalized; currency and meaning aren't checked." }),
      ),
      el("p", {
        class: "dk-counts",
        text: `${doc.evidence.length} source(s) · ${flagged} needing review · ${staleN} stale or future-dated`,
      }),
      el(
        "div",
        {},
        doc.evidence.map((row, i) => evidenceRow(row, i, checked[i])),
      ),
      btn(
        "Add source",
        () => edit((d) => d.evidence.push({ claim: "", url: "", excerpt: "", quote: "", published: "" })),
        "dk-btn",
      ),
    );
  }

  function evidenceRow(row, i, check) {
    const update = (k) => (e) => {
      row[k] = e.target.value;
      // a hand-edited row is no longer a verbatim provider pull — drop the
      // origin tag (and its caption offset) so it can't be mislabeled later
      if (k !== "published" && (row.origin === "caption" || row.origin === "post")) {
        delete row.origin;
        delete row.startMs;
      }
      markDirty();
    };
    return el(
      "fieldset",
      { class: `dk-ev${check.issues.length ? " dk-ev-bad" : ""}` },
      el("legend", { text: `Source ${i + 1}` }),
      el(
        "div",
        { class: "dk-ev-grid" },
        field(
          "Claim",
          el("input", { class: "dk-input", value: row.claim, "aria-label": `Claim for source ${i + 1}`, oninput: update("claim"), onblur: updateEvidenceStatus }),
        ),
        field(
          "Source URL",
          el("input", { class: "dk-input", value: row.url, type: "url", placeholder: "https://…", "aria-label": `URL for source ${i + 1}`, oninput: update("url"), onblur: updateEvidenceStatus }),
        ),
        field(
          "Published",
          el("input", { class: "dk-input", value: row.published, type: "date", "aria-label": `Publication date for source ${i + 1}`, oninput: update("published"), onblur: updateEvidenceStatus }),
        ),
      ),
      field(
        "Source excerpt",
        el("textarea", { class: "dk-input dk-area", rows: 3, value: row.excerpt, "aria-label": `Excerpt for source ${i + 1}`, oninput: update("excerpt"), onblur: updateEvidenceStatus }),
      ),
      field(
        "Exact quote (optional)",
        el("input", { class: "dk-input", value: row.quote, "aria-label": `Quote for source ${i + 1}`, oninput: update("quote"), onblur: updateEvidenceStatus }),
      ),
      el(
        "div",
        { class: "dk-row" },
        el("span", { class: `dk-ev-status ${check.issues.length ? "dk-flag" : "dk-ok"}`, text: check.issues.length ? `Needs review: ${check.issues.join("; ")}` : `OK — ${check.freshness}` }),
        btn("Check", updateEvidenceStatus, "dk-btn dk-small"),
        btn(
          "Remove",
          () =>
            edit((d) => {
              d.evidence.splice(i, 1);
              // keep pinned-agenda links aligned: drop the one that pointed
              // at the removed row, shift later indices down — topics stay
              for (const a of d.agenda) {
                if (a.evidenceIndex === i) delete a.evidenceIndex;
                else if (Number.isInteger(a.evidenceIndex) && a.evidenceIndex > i) a.evidenceIndex--;
              }
              delete d.tablePlan; // suggested seat indexes no longer line up
            }),
          "dk-btn dk-small dk-danger",
          { "aria-label": `Remove source ${i + 1}` },
        ),
      ),
    );
  }

  // ---------- Meeting ----------

  function meetingTab() {
    const item = doc.agenda[agendaIndex];
    const nextItem = doc.agenda[agendaIndex + 1];
    const done = agendaIndex >= doc.agenda.length && doc.agenda.length > 0;
    return el(
      "section",
      { class: "dk-pane" },
      el("h2", { text: "Run the meeting" }),
      doc.agenda.length
        ? el(
            "div",
            { class: "dk-timer-box" },
            el("p", { class: "dk-timer-now", text: done ? "Agenda complete" : `Now: ${item.text || "(untitled)"}` }),
            nextItem ? el("p", { class: "dk-note", text: `Next: ${nextItem.text || "(untitled)"}` }) : null,
            el("p", { class: "dk-timer", "data-timer": "", text: done ? "0:00" : timerText() }),
            el(
              "div",
              { class: "dk-row" },
              done
                ? btn("Restart agenda", () => {
                    agendaIndex = 0;
                    elapsedBase = 0;
                    startTimer();
                  }, "dk-btn dk-primary")
                : timerRunning()
                  ? btn("Pause", pauseTimer, "dk-btn")
                  : btn("Start", startTimer, "dk-btn dk-primary"),
              !done ? btn("Reset", resetTimer, "dk-btn") : null,
              !done
                ? btn("Next item →", nextAgendaItem, "dk-btn")
                : null,
            ),
          )
        : el("p", { class: "dk-note", text: "No agenda yet — add items in Prepare." }),
      el("h2", { text: "Questions" }),
      el(
        "ul",
        { class: "dk-questions" },
        doc.questions.map((q, i) =>
          el(
            "li",
            { class: "dk-q-check" },
            el(
              "label",
              {},
              el("input", {
                type: "checkbox",
                checked: q.done,
                onchange: (e) => edit((d) => (d.questions[i].done = e.target.checked)),
              }),
              el("span", { class: q.done ? "dk-done" : "", text: q.text || "(empty question)" }),
              q.origin?.kind === "transcript"
                ? el("details", { class: "dk-prov" },
                    el("summary", { class: `dk-prov-chip${q.origin.verified ? "" : " dk-prov-bad"}`, text: q.origin.verified ? "from transcript" : "unverified extraction" }),
                    el("blockquote", { class: "dk-quote", text: q.origin.quote }))
                : null,
            ),
          ),
        ),
      ),
      field(
        "Meeting notes",
        el("textarea", {
          class: "dk-input dk-area",
          rows: 4,
          value: doc.notes,
          oninput: (e) => {
            doc.notes = e.target.value;
            markDirty();
          },
        }),
      ),
      field(
        "Decisions",
        el("textarea", {
          class: "dk-input dk-area",
          rows: 3,
          value: doc.decisions,
          placeholder: "What was decided, plainly",
          oninput: (e) => {
            doc.decisions = e.target.value;
            markDirty();
          },
        }),
      ),
      el(
        "div",
        { class: "dk-subhead" },
        el("h2", { text: "Actions" }),
        btn("Add action", () => edit((d) => d.actions.push({ text: "", owner: "", due: "", done: false })), "dk-btn dk-small"),
      ),
      doc.actions.map((a, i) =>
        el(
          "div",
          { class: "dk-action-row" },
          el("input", {
            type: "checkbox",
            checked: a.done,
            "aria-label": `Mark action ${i + 1} complete`,
            onchange: (e) => edit((d) => (d.actions[i].done = e.target.checked)),
          }),
          el("input", { class: "dk-input dk-grow", value: a.text, placeholder: "Action", "aria-label": `Action ${i + 1}`, oninput: (e) => { a.text = e.target.value; markDirty(); } }),
          el("input", { class: "dk-input dk-owner", value: a.owner, placeholder: "Owner", "aria-label": `Owner for action ${i + 1}`, oninput: (e) => { a.owner = e.target.value; markDirty(); } }),
          el("input", { class: "dk-input dk-due", type: "date", value: a.due, "aria-label": `Due date for action ${i + 1}`, oninput: (e) => { a.due = e.target.value; markDirty(); } }),
          btn("×", () => edit((d) => d.actions.splice(i, 1)), "dk-btn dk-icon", { "aria-label": `Remove action ${i + 1}` }),
          a.origin?.kind === "transcript"
            ? el("details", { class: "dk-prov dk-prov-action" },
                el("summary", { class: `dk-prov-chip${a.origin.verified ? "" : " dk-prov-bad"}`, text: a.origin.verified ? "from transcript" : "unverified extraction" }),
                el("blockquote", { class: "dk-quote", text: a.origin.quote }))
            : null,
        ),
      ),
      transcriptSection(),
    );
  }

  // ---------- Transcript extraction ----------

  /** The transcript import flow: paste → confirm-first extraction (the
   *  billing gate lives in the injected extractor, never here) → review with
   *  mechanical provenance → merge selected items into the record. The
   *  transcript itself is not stored — only accepted items, each carrying
   *  its evidence quote. */
  function transcriptSection() {
    const kids = [
      el("h2", { text: "Transcript" }),
    ];
    if (!extractor) {
      kids.push(el("p", { class: "dk-note", text: "Transcript extraction needs a host model and is available in the Anna app. You can still paste notes above by hand." }));
      return el("section", { class: "dk-transcript" }, ...kids);
    }
    const st = transcriptState;
    if (!st || st.step === "paste") {
      const area = el("textarea", {
        class: "dk-input dk-area",
        rows: 6,
        placeholder: "Paste the meeting transcript — speaker labels and timestamps are picked up automatically (Zoom, Meet, Otter, Granola exports all work)",
        "aria-label": "Paste the meeting transcript",
        value: st?.raw ?? "",
        oninput: (e) => {
          const raw = e.target.value;
          transcriptState = { ...(transcriptState ?? {}), step: "paste", raw };
          stats.textContent = statsLine(raw);
        },
      });
      const stats = el("p", { class: "dk-note", text: statsLine(st?.raw ?? "") });
      const extractBtn = btn("Extract record", () => void runExtraction(area.value), "dk-btn dk-primary");
      kids.push(
        el("p", { class: "dk-note", text: "Extraction uses the host model with an upfront estimate you confirm first. Every extracted item must quote the transcript verbatim — anything whose quote can't be found is flagged unverified, and nothing enters the record until you accept it in review." }),
        area,
        stats,
        el("div", { class: "dk-row" }, extractBtn),
      );
      return el("section", { class: "dk-transcript" }, ...kids);
    }
    if (st.step === "running") {
      kids.push(el("p", { class: "dk-note", role: "status", text: st.note ?? "Extracting…" }));
      return el("section", { class: "dk-transcript" }, ...kids);
    }
    if (st.step === "error") {
      kids.push(
        el("p", { class: "dk-error", role: "alert", text: st.error }),
        el("div", { class: "dk-row" },
          btn("Try again", () => void runExtraction(st.raw), "dk-btn"),
          btn("Back to transcript", () => { transcriptState = { step: "paste", raw: st.raw }; render(); }, "dk-btn dk-quiet"),
        ),
      );
      return el("section", { class: "dk-transcript" }, ...kids);
    }
    // step === "review"
    kids.push(transcriptReview(st));
    return el("section", { class: "dk-transcript" }, ...kids);
  }

  function statsLine(raw) {
    if (!raw?.trim()) return "";
    const t = parseTranscript(raw);
    const chunks = chunkSegments(t.segments);
    const bits = [`${t.wordCount.toLocaleString()} words`];
    if (t.format === "labeled") bits.push("speaker labels detected");
    if (chunks.length > 1) bits.push(`extracted in ${chunks.length} parts`);
    return bits.join(" · ");
  }

  async function runExtraction(raw) {
    if (!raw?.trim()) {
      announce("Paste a transcript first.", true);
      return;
    }
    const parsed = parseTranscript(raw);
    if (!parsed.segments.length) {
      announce("That transcript is empty.", true);
      return;
    }
    const chunkList = chunkSegments(parsed.segments);
    transcriptState = { step: "running", raw, note: "Preparing extraction…" };
    render();
    try {
      // The billing gate: one explicit confirm per user intent, upfront
      // estimate included. Cancel returns to the paste step — nothing ran.
      const confirmed = await extractor.confirmExtraction({ words: parsed.wordCount, chunks: chunkList.length });
      if (!confirmed) {
        transcriptState = { step: "paste", raw };
        render();
        return;
      }
      const chunks = chunkList;
      const parts = [];
      for (let i = 0; i < chunks.length; i += 1) {
        transcriptState.note = chunks.length > 1 ? `Extracting part ${i + 1} of ${chunks.length}…` : "Extracting…";
        render();
        const part = await extractor.extract(renderSegments(chunks[i]), { part: i + 1, parts: chunks.length });
        parts.push(part);
      }
      const merged = mergeExtractions(parts);
      const verified = verifyExtraction(merged, raw);
      const candidates = extractionToCandidates(verified);
      transcriptState = {
        step: "review",
        raw,
        extraction: verified,
        candidates,
        include: new Map(), // key -> false when the user unchecks; default include
      };
      render();
    } catch (e) {
      if (e?.code === "cancelled" || /cancelled/i.test(e?.message ?? "")) {
        transcriptState = { step: "paste", raw };
      } else {
        transcriptState = { step: "error", raw, error: `Extraction failed: ${e?.message ?? e}` };
      }
      render();
    }
  }

  /** The review screen. Sections with checkboxes (default include), status
   *  badges, verified/unverified chips, expandable evidence quotes. */
  function transcriptReview(st) {
    const { candidates, extraction } = st;
    const bad = unverifiedCount(extraction);
    const kids = [];
    if (extraction.summary) kids.push(el("p", { class: "dk-note", text: extraction.summary }));
    kids.push(
      el("p", {
        class: bad ? "dk-warn" : "dk-note",
        text: bad
          ? `${bad} item${bad === 1 ? "" : "s"} could not be found verbatim in the transcript — shown as unverified, excluded by default.`
          : "Every item's evidence was found verbatim in the transcript.",
      }),
    );

    const groups = [];
    if (candidates.decisions.length) groups.push(["Decisions", candidates.decisions, "decisions"]);
    if (candidates.actions.length) groups.push(["Actions", candidates.actions, "actions"]);
    if (candidates.questions.length) groups.push(["Open questions", candidates.questions, "questions"]);
    if (candidates.keyPoints.length) groups.push(["Key points", candidates.keyPoints, "keyPoints"]);
    if (!groups.length) {
      kids.push(el("p", { class: "dk-note", text: "Nothing extractable was found — the transcript may be too short or too unstructured." }));
    }

    for (const [title, items, gk] of groups) {
      kids.push(el("h3", { class: "dk-subhead", text: `${title} (${items.length})` }));
      items.forEach((it, idx) => {
        const key = `${gk}:${idx}`;
        const verified = it.origin.verified;
        // explicit user choice always wins; untouched items default to
        // included iff verified — unverified starts excluded, never hidden.
        const included = st.include.has(key) ? st.include.get(key) : verified;
        const box = el("input", {
          type: "checkbox",
          checked: included,
          "aria-label": `Include ${title.slice(0, -1)}: ${it.text.slice(0, 60)}`,
          onchange: (e) => { st.include.set(key, e.target.checked); refreshTranscriptCount(); },
        });
        const bits = [it.text];
        if (gk === "decisions") bits.push(it.status === "proposed" ? "proposed" : "decided");
        if (gk === "actions" && (it.owner || it.due)) {
          const meta = [];
          if (it.owner) meta.push(`owner: ${it.owner}`);
          if (it.due) meta.push(`due: ${it.due}`);
          bits.push(meta.join(" · "));
        }
        const quote = el("details", { class: "dk-ev-quote" },
          el("summary", { text: "evidence" }),
          el("blockquote", { class: "dk-quote", text: it.origin.quote }));
        kids.push(
          el("div", { class: `dk-x-item${verified ? "" : " dk-x-unverified"}` },
            el("label", { class: "dk-x-row" },
              box,
              el("span", { class: "dk-x-text", text: bits.join(" — ") }),
              el("span", {
                class: `dk-x-badge${verified ? " dk-x-ok" : " dk-x-bad"}`,
                text: verified ? "in transcript" : "unverified",
                title: verified ? "The evidence quote appears verbatim in the transcript" : "The evidence quote does NOT appear in the transcript — the model may have invented or paraphrased this item",
              }),
            ),
            quote,
          ),
        );
      });
    }

    const accept = btn("Add 0 items to the record", () => mergeExtractionIntoRecord(st), "dk-btn dk-primary");
    const countSelected = () => {
      let n = 0;
      for (const [, items, gk] of groups) {
        items.forEach((it, idx) => {
          const key = `${gk}:${idx}`;
          if (st.include.has(key) ? st.include.get(key) : it.origin.verified) n += 1;
        });
      }
      return n;
    };
    const refreshTranscriptCount = () => {
      accept.textContent = `Add ${countSelected()} item${countSelected() === 1 ? "" : "s"} to the record`;
    };
    refreshTranscriptCount();
    kids.push(
      el("div", { class: "dk-row" },
        accept,
        btn("Discard extraction", () => { transcriptState = { step: "paste", raw: st.raw }; render(); }, "dk-btn dk-quiet"),
      ),
    );
    return el("div", { class: "dk-x-review" }, ...kids);
  }

  /** The merge: accepted items enter the record with provenance. Decisions
   *  append as status-prefixed lines to the decisions text; key points append
   *  to notes; actions and questions join their lists. Nothing already
   *  present (same normalized text) is duplicated. */
  function mergeExtractionIntoRecord(st) {
    const { candidates } = st;
    const chosen = (items, gk) =>
      items.filter((it, idx) => {
        const key = `${gk}:${idx}`;
        return st.include.has(key) ? st.include.get(key) : it.origin.verified;
      });
    edit((d) => {
      const norm = (s) => String(s ?? "").replace(/\s+/g, " ").trim().toLowerCase();
      const newDecisions = chosen(candidates.decisions, "decisions");
      if (newDecisions.length) {
        const lines = newDecisions.map((x) => `- [${x.status}] ${x.text}`);
        d.decisions = d.decisions.trim() ? `${d.decisions.trim()}\n${lines.join("\n")}` : lines.join("\n");
      }
      const newPoints = chosen(candidates.keyPoints, "keyPoints");
      if (newPoints.length) {
        const lines = newPoints.map((x) => `- ${x.text}`);
        const header = "Key points from the transcript:";
        d.notes = d.notes.trim() ? `${d.notes.trim()}\n\n${header}\n${lines.join("\n")}` : `${header}\n${lines.join("\n")}`;
      }
      const haveAction = new Set((d.actions ?? []).map((a) => norm(a.text)));
      for (const a of chosen(candidates.actions, "actions")) {
        if (haveAction.has(norm(a.text))) continue;
        d.actions.push({ text: a.text, owner: a.owner ?? "", due: a.due ?? "", done: false, origin: a.origin });
      }
      const haveQ = new Set((d.questions ?? []).map((q) => norm(q.text)));
      for (const q of chosen(candidates.questions, "questions")) {
        if (haveQ.has(norm(q.text))) continue;
        d.questions.push({ text: q.text, done: false, origin: q.origin });
      }
    });
    announce("Extraction merged into the record — review the items below before saving.");
    transcriptState = null;
  }

  // ---------- Brief ----------

  function briefTab() {
    const quickTop = ["What should I ask?", "What is outstanding?"];
    const quickMore = [
      "What should I say first?",
      "What is the objective?",
      "What did we decide?",
      "When did we last meet?",
      "Which sources need review?",
      "Show evidence 1",
    ];
    // Series-shaped questions ("what did we decide", "outstanding", "when
    // did we last meet") span the whole thread when one exists; everything
    // else answers from this meeting only — scope is always stated.
    const seriesMs = meetings.filter((x) => seriesKey(x.subject) && seriesKey(x.subject) === seriesKey(doc.subject));
    const askHere = (q) => {
      if (seriesMs.length > 1) {
        const wide = askSeries(seriesMs, q);
        if (wide) return wide;
      }
      return askMeeting(doc, q);
    };
    const chip = (q) =>
      btn(q, () => {
        briefText = askHere(q);
        render();
        wrap.querySelector(".dk-answer")?.scrollIntoView({ block: "nearest" });
      }, "dk-btn dk-chip");
    return el(
      "section",
      { class: "dk-pane dk-brief-pane" },
      el("h2", { text: "Brief" }),
      el("div", { class: "dk-print-sheet" }, renderPrintable()),
      el(
        "div",
        { class: "dk-row dk-exports" },
        btn("Copy text", () => void copyOut("text"), "dk-btn"),
        btn("Copy follow-up email", () => void copyOut("followup"), "dk-btn"),
        btn("Download .md", downloadMd, "dk-btn"),
        btn("Download .ics", downloadIcs, "dk-btn", { title: exportIcs(doc) ? "Add this meeting back to your calendar" : "Needs a subject and a date/time" }),
        btn("Print", () => window.print(), "dk-btn"),
        copyMsg ? el("span", { class: "dk-note", role: "status", text: copyMsg }) : null,
      ),
      el(
        "div",
        { class: "dk-ask" },
        el("h3", { class: "dk-ask-head", text: "Ask this brief" }),
        el("p", { class: "dk-note", text: seriesMs.length > 1 ? `Series-shaped questions span all ${seriesMs.length} meetings on this subject; the rest answer from this meeting only.` : "From this meeting only." }),
        el(
          "div",
          { class: "dk-quick" },
          quickTop.map(chip),
          el(
            "details",
            { class: "dk-more" },
            el("summary", { text: "More questions" }),
            el("div", { class: "dk-quick" }, quickMore.map(chip)),
          ),
        ),
        el(
          "form",
          {
            class: "dk-ask-form",
            onsubmit: (e) => {
              e.preventDefault();
              const input = e.target.querySelector("input");
              if (input.value.trim()) {
                briefText = askHere(input.value);
                input.value = "";
                render();
                wrap.querySelector(".dk-answer")?.scrollIntoView({ block: "nearest" });
              }
            },
          },
          el("input", { class: "dk-input dk-grow", placeholder: "e.g. What is outstanding?", maxlength: 400, "aria-label": "Ask a question about this meeting" }),
          btn("Ask", null, "dk-btn", { type: "submit" }),
        ),
        briefText ? el("pre", { class: "dk-answer", role: "status", text: briefText }) : null,
      ),
    );
  }

  function renderPrintable() {
    const checked = checkEvidence(doc.evidence);
    const flagged = (doc.evidence ?? []).map((r, i) => ({ r, c: checked[i] })).filter(({ c }) => c.issues.length);
    return el(
      "article",
      { class: "dk-sheet" },
      el("h3", { text: `${doc.livingExample ? "Example · " : ""}${doc.subject?.trim() || "Untitled meeting"}` }),
      el("p", { class: "dk-note", text: [doc.meetingAt.replace("T", " "), doc.kind, doc.people].filter(Boolean).join(" · ") }),
      doc.objective?.trim() ? el("p", {}, el("strong", { text: "Objective: " }), doc.objective.trim()) : null,
      doc.opening?.trim() ? el("p", {}, el("strong", { text: "Opening: " }), doc.opening.trim()) : null,
      doc.agenda.length
        ? el(
            "div",
            {},
            el("h4", { text: `Agenda — ${doc.agenda.reduce((n, a) => n + a.minutes, 0)}/${doc.duration} min` }),
            el("ol", {}, doc.agenda.map((a) => el("li", { text: `${a.text || "(untitled)"} — ${a.minutes} min` }))),
          )
        : null,
      doc.questions.some((q) => q.text.trim())
        ? el(
            "div",
            {},
            el("h4", { text: `Questions — ${doc.questions.filter((q) => q.done).length}/${doc.questions.filter((q) => q.text.trim()).length} answered` }),
            el("ul", {}, doc.questions.filter((q) => q.text.trim()).map((q) => el("li", { text: `${q.done ? "☑" : "☐"} ${q.text.trim()}` }))),
          )
        : null,
      doc.evidence.length
        ? el(
            "div",
            {},
            el("h4", { text: `Evidence — ${doc.evidence.length} user-supplied source(s), ${flagged.length} needing review` }),
            ...doc.evidence.map((r, i) =>
              el(
                "p",
                { class: checked[i].issues.length ? "dk-flag" : "" },
                `${i + 1}. ${r.claim || "(no claim)"} — ${r.url || "no source"}`,
                r.quote?.trim() ? ` — “${r.quote.trim()}”` : "",
                checked[i].issues.length ? ` [NEEDS REVIEW: ${checked[i].issues.join("; ")}]` : "",
                r.published ? ` (${r.published}, ${checked[i].freshness})` : ` (${checked[i].freshness})`,
              ),
            ),
          )
        : null,
      doc.notes?.trim() ? el("div", {}, el("h4", { text: "Notes" }), el("p", { text: doc.notes.trim() })) : null,
      doc.decisions?.trim() ? el("div", {}, el("h4", { text: "Decisions" }), el("p", { text: doc.decisions.trim() })) : null,
      doc.actions.some((a) => a.text.trim())
        ? el(
            "div",
            {},
            el("h4", { text: "Actions" }),
            el(
              "ul",
              {},
              doc.actions.filter((a) => a.text.trim()).map((a) =>
                el("li", { text: `${a.done ? "☑" : "☐"} ${a.text.trim()}${a.owner.trim() ? ` — ${a.owner.trim()}` : ""}${a.due.trim() ? `, due ${a.due.trim()}` : ""}` }),
              ),
            ),
          )
        : null,
    );
  }

  async function copyOut(format) {
    const origin = doc;
    const text = formatMeeting(doc, format);
    try {
      await navigator.clipboard.writeText(text);
      if (!alive || doc !== origin || tab !== "brief") return; // never leak into another doc
      copyMsg = "Copied.";
      briefText = "";
    } catch {
      if (!alive || doc !== origin || tab !== "brief") return;
      copyMsg = "Clipboard blocked — select and copy the text below.";
      briefText = text; // selectable fallback for THIS doc/tab only
    }
    render();
  }

  function downloadIcs() {
    const ics = exportIcs(doc);
    if (!ics) {
      copyMsg = "Add a subject and a date/time before exporting to a calendar.";
      render();
      return;
    }
    const blob = new Blob([ics], { type: "text/calendar" });
    const a = el("a", { href: URL.createObjectURL(blob), download: `${(doc.subject || "meeting").replace(/[^a-z0-9]+/gi, "-").slice(0, 60)}.ics` });
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function downloadMd() {
    const blob = new Blob([formatMeeting(doc, "markdown")], { type: "text/markdown" });
    const a = el("a", { href: URL.createObjectURL(blob), download: `${(doc.subject || "meeting").replace(/[^a-z0-9]+/gi, "-").slice(0, 60)}.md` });
    a.click();
    URL.revokeObjectURL(a.href);
  }

  // ---------- render ----------

  function render() {
    if (!alive) return;
    const children = view === "desk" ? deskView() : editorView();
    screen.replaceChildren(...children.filter(Boolean));
    stampOnce = false; // the ink stamp animates exactly once after a save
  }

  render();

  return {
    /** Open a new UNSAVED draft — never overwrites dirty work silently. */
    prefill(seed) {
      if (!alive) return;
      void openMeeting(createMeeting(seed), { fresh: true });
    },
    /** The doc being edited, or null — for "Use in meeting" decisions. */
    current() {
      return doc;
    },
    /** Series rollup for a research subject, computed fresh over the
     *  in-memory meetings — the brief's "your history" section. Returns
     *  null when the subject has no series content worth showing. */
    seriesHistory(subject) {
      const key = seriesKey(subject);
      if (!key) return null;
      const ms = meetings.filter((m) => seriesKey(m.subject) === key);
      if (!ms.length) return null;
      const digest = seriesDigest(ms);
      const hasContent = digest.openActions.length || digest.openQuestions.length || digest.decisionLog.length || digest.counts.held;
      if (!hasContent) return null;
      return { meetings: ms, digest };
    },
    /** Commit a living-brief snapshot to the SAME editor draft (not saved). */
    applyLiving(snapshot) {
      if (!alive || saving || !validMeeting(snapshot) || (doc && doc.id !== snapshot.id)) return false;
      if (doc && JSON.stringify(doc) === JSON.stringify(snapshot)) {
        view = "editor";
        tab = "prepare";
        render();
        return true; // identical snapshot (e.g. just saved) — nothing new to dirty
      }
      doc = clone(snapshot);
      view = "editor";
      tab = "prepare";
      resetPlan();
      markDirty();
      render();
      return true;
    },
    /** Save the currently open draft (after applyLiving) via the normal path. */
    saveLiving: () => saveMeeting(),
    /** Add reviewed research material as user-supplied evidence rows on the
     *  current doc (a fresh unsaved draft if none is open). Only retained
     *  developments with a safe cited URL are imported; the quote is kept
     *  verbatim when present, else the excerpt is left blank so the row is
     *  flagged for review. Never overwrites existing content. */
    importBrief({ briefing, sources, subject, meetingAt, kind } = {}) {
      if (!alive) return 0;
      const freshLiving = !!onLiving && !doc;
      const qMap = new Map(); // original openQuestions index -> kept index
      if (!doc) {
        doc = createMeeting({
          subject: typeof subject === "string" ? subject : "",
          kind: MEETING_KINDS.includes(kind) ? kind : "general",
          meetingAt: typeof meetingAt === "string" ? meetingAt : "",
        });
        // Advisory panel order + retained open questions seed a NEW draft
        // only — never overwrite fields on an existing document. Web-only
        // metadata (onLiving is only provided on the web mount).
        if (onLiving) {
          const names = Array.isArray(briefing?.livingLayout) ? briefing.livingLayout : [];
          const layout = names
            .filter((n) => ["EvidenceRail", "SourceLens", "QuestionDeck", "AgendaPreview"].includes(n))
            .filter((n, i, a) => a.indexOf(n) === i)
            .slice(0, 4);
          if (layout.length) doc.livingLayout = layout;
          const kept = (Array.isArray(briefing?.openQuestions) ? briefing.openQuestions : [])
            .map((q, i) => ({ q, i }))
            .filter((x) => typeof x.q === "string" && x.q.trim())
            .slice(0, 6);
          doc.questions = kept.map((x) => ({ text: x.q.trim(), done: false }));
          kept.forEach((x, j) => qMap.set(x.i, j));
        }
        dirty = true;
        view = "editor";
      }
      const allowed = new Set(Array.isArray(sources) ? sources : []);
      let added = 0;
      // original keyDevelopments index -> first evidence row it produced
      const devIndex = new Map();
      for (const [index, d] of (briefing?.keyDevelopments ?? []).entries()) {
        if (typeof d?.headline !== "string" || !d.headline.trim()) continue;
        const urls = (d.sourceUrls ?? []).filter((u) => allowed.has(u) && safeUrlKey(u));
        // A verbatim quote is only attributable when the development cites
        // exactly one source — never pinned onto the first of several URLs.
        const quote = urls.length === 1 && typeof d.evidenceQuote === "string" ? d.evidenceQuote.trim() : "";
        for (const url of urls) {
          if (!devIndex.has(index)) devIndex.set(index, doc.evidence.length);
          doc.evidence.push({ claim: d.headline.trim(), url, excerpt: "", quote, published: "" });
          added += 1;
        }
      }
      // advisory comparison plan — remap keyDevelopments/openQuestions
      // indexes to actual retained rows; reject anything filtered or invalid
      const tp = briefing?.tablePlan;
      if (freshLiving && tp && typeof tp === "object") {
        const left = devIndex.get(tp.left);
        const right = devIndex.get(tp.right);
        const question = qMap.get(tp.question);
        if (
          Number.isInteger(left) && Number.isInteger(right) && left !== right &&
          Number.isInteger(question) &&
          ["scope", "budget", "blocker"].includes(tp.tool)
        ) {
          doc.tablePlan = { left, right, question, tool: tp.tool };
        }
      }
      if (added) {
        doc.importNotice = true;
        markDirty();
        briefText = "";
        copyMsg = "";
        tab = "evidence"; // imported rows land here for review
      }
      view = "editor";
      render();
      return added;
    },
    destroy() {
      alive = false;
      stopTimer();
      window.removeEventListener("beforeunload", onBeforeUnload);
      if (dialog.open) dialog.close();
      wrap.remove();
    },
  };
}
