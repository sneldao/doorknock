"use client";

// The Living Brief — an interactive, visual workflow over the same meeting
// record the workspace edits. OpenUI Lang composes the panel spread; all
// trusted data stays in React context, never inside the program text.

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Renderer, defineComponent, createLibrary } from "@openuidev/react-lang";
import { z } from "zod";
import { parseMeeting } from "@/lib/intake";
import {
  adjustSlot,
  clone,
  composeLiving,
  draftFromIntake,
  exampleLiving,
  checkEvidence,
  safeUrlKey,
  formatMeeting,
  pinEvidenceToAgenda,
  pinQuestionToAgenda,
  playbook,
  rebalance,
  EXAMPLE_SENTENCE,
  type AgendaItem,
  type EvidenceCheck,
  type EvidenceRow,
  type LivingMeeting,
  type LivingStage,
} from "@/lib/living-brief";
import { composeTable, initialTable, type TableState } from "@/lib/table";
import {
  DeskTray,
  Knocker,
  TableProvider,
  PerspectiveTableC,
  SourceMomentC,
  CompareSourcesC,
  ConversationForkC,
  PilotLabC,
  BudgetLabC,
  BlockerPlanC,
  EmptySeatC,
} from "./perspective-table";
import { DeskArrival, DeskClock, FileTab, DoorScene, InkStamp, LetterGlyph, PencilUnderline, Pushpin, ReviewPencil } from "./desk-objects";
import "./living-brief.css";

// ── controller context ────────────────────────────────────────────────────

interface Clock {
  idx: number;
  running: boolean;
  startTs: number | null;
  base: number; // seconds accumulated on the current item
}
interface Plan {
  total: number;
  locks: Set<number>;
  minutes: number[];
}
interface Ctx {
  m: LivingMeeting;
  checks: EvidenceCheck[];
  lens: number;
  setLens(i: number): void;
  patch(fn: (d: LivingMeeting) => void): void;
  pinEvidence(i: number): void;
  pinQuestion(i: number): void;
  pinnedQuestion(i: number): boolean;
  pinnedIdx: number; // agenda row most recently pinned (tinted)
  stamp: "agreement" | "blocker" | null; // ink stamp set by a real commit, shown on follow-up
  clock: Clock;
  setClock(next: Partial<Clock>): void;
  plan: Plan;
  setPlan(next: Plan): void;
  pending: boolean; // an un-applied time proposal exists
  goStage(s: LivingStage): void;
  startMeeting(): void;
  table: TableState;
  setTable(fn: (t: TableState) => TableState): void;
}
const LivingCtx = createContext<Ctx | null>(null);
const useCtx = () => {
  const c = useContext(LivingCtx);
  if (!c) throw new Error("living context missing");
  return c;
};

const fmtClock = (secs: number) => {
  const mm = Math.floor(Math.abs(secs) / 60);
  const ss = Math.floor(Math.abs(secs) % 60);
  return `${secs < 0 ? "+" : ""}${mm}:${String(ss).padStart(2, "0")}`;
};

const SEG_COLORS = ["#235742", "#8fae9a", "#d9a441", "#a34a2a", "#6c7f8a", "#3f6b57"];

function Ribbon({ items, minutes, label, scale, pinned }: {
  items: AgendaItem[];
  minutes: number[];
  label: string;
  scale: number;
  pinned?: number;
}) {
  return (
    <div className="lb-ribbon" role="img" aria-label={label}>
      <span className="lb-ribbon-label">{label}</span>
      <div className="lb-ribbon-track">
        {items.map((a, i) => {
          const v = minutes[i] ?? a.minutes;
          const pct = scale > 0 ? (100 * v) / scale : 0;
          return (
            <span
              key={i}
              className={`lb-seg${i === pinned ? " lb-seg-pinned" : ""}`}
              style={{ flexBasis: `${pct}%`, backgroundColor: SEG_COLORS[i % SEG_COLORS.length] }}
              title={`${a.text || "Untitled"} — ${v} min`}
            >
              {pct >= 8 ? <span className="lb-seg-n">{v}′</span> : null}
            </span>
          );
        })}
      </div>
    </div>
  );
}

function Padlock({ locked }: { locked: boolean }) {
  return locked ? (
    <svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
      <rect x="3" y="7" width="10" height="7" rx="1" fill="currentColor" fillOpacity=".18" />
      <path d="M5 7V5a3 3 0 016 0v2" />
    </svg>
  ) : (
    <svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
      <rect x="3" y="7" width="10" height="7" rx="1" />
      <path d="M5 7V5a3 3 0 016-1.4" />
    </svg>
  );
}

// ── views (fed by context, addressed by the Lang program) ──────────────────

function RailView({ items }: { items: number[] }) {
  const { m, checks, lens, setLens } = useCtx();
  const rows = items.filter((i) => Number.isInteger(i) && i >= 0 && i < m.evidence.length);
  const dated = rows
    .filter((i) => m.evidence[i].published)
    .sort((a, b) => m.evidence[a].published.localeCompare(m.evidence[b].published));
  const undated = rows.filter((i) => !m.evidence[i].published);
  const ordered = [...dated, ...undated];
  return (
    <section className="lb-rail" aria-label="Evidence timeline">
      <h3 className="lb-h">Evidence</h3>
      {ordered.length === 0 ? (
        <p className="lb-note">Nothing cited yet — add a source or paste excerpts in the Evidence editor.</p>
      ) : (
        <ol className="lb-rail-list">
          {ordered.map((i) => {
            const c = checks[i];
            const bad = c.issues.length > 0;
            return (
              <li key={i} className={`lb-rail-item${i === lens ? " lb-on" : ""}${bad ? " lb-flagged" : ""}`}>
                <button
                  type="button"
                  className="lb-rail-btn"
                  aria-pressed={i === lens}
                  onClick={() => setLens(i)}
                >
                  <span className="lb-node" aria-hidden="true">{i + 1}</span>
                  <span className="lb-rail-body">
                    <span className="lb-rail-claim">{m.evidence[i].claim || "(no claim)"}</span>
                    <span className="lb-rail-meta">
                      {m.evidence[i].published || "undated"}
                      {bad ? " · needs review" : ` · ${c.freshness}`}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      )}
      <details className="lb-addsrc-form">
        <summary>Add a source</summary>
        <AddSourceForm />
      </details>
    </section>
  );
}

function AddSourceForm() {
  const { patch } = useCtx();
  const [claim, setClaim] = useState("");
  const [url, setUrl] = useState("");
  const [excerpt, setExcerpt] = useState("");
  const [date, setDate] = useState("");
  const add = () => {
    if (!claim.trim() && !excerpt.trim()) return;
    patch((d) => d.evidence.push({ claim: claim.trim(), url: url.trim(), excerpt: excerpt.trim(), quote: "", published: date }));
    setClaim(""); setUrl(""); setExcerpt(""); setDate("");
  };
  return (
    <div className="lb-addsrc-fields">
      <input className="lb-in" value={claim} placeholder="Claim" aria-label="Claim" onChange={(e) => setClaim(e.target.value)} />
      <input className="lb-in" value={url} placeholder="URL" aria-label="URL" onChange={(e) => setUrl(e.target.value)} />
      <textarea className="lb-in" rows={2} value={excerpt} placeholder="Excerpt" aria-label="Excerpt" onChange={(e) => setExcerpt(e.target.value)} />
      <input className="lb-in" type="date" value={date} aria-label="Date" onChange={(e) => setDate(e.target.value)} />
      <button type="button" className="lb-btn lb-small" onClick={add}>Add</button>
    </div>
  );
}

function Highlighted({ text, quote }: { text: string; quote: string }) {
  if (quote && text.includes(quote)) {
    const [before, after] = text.split(quote, 2);
    return (
      <p className="lb-excerpt">
        {before}
        <mark>{quote}</mark>
        {after}
      </p>
    );
  }
  return <p className="lb-excerpt">{text || "(no excerpt pasted yet)"}</p>;
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url || "no URL";
  }
}

function LensView({ index }: { index: number }) {
  const { m, checks, pinEvidence, pinnedIdx, patch } = useCtx();
  const row: EvidenceRow | undefined = m.evidence[index];
  if (!row) return <section className="lb-lens"><p className="lb-note">Pick a source from the rail.</p></section>;
  const c = checks[index];
  const bad = c.issues.length > 0;
  const safe = safeUrlKey(row.url);
  const already = m.agenda.some((a) => a.evidenceIndex === index);
  return (
    <section className={`lb-lens${bad ? " lb-flagged" : ""}`} aria-label={`Source ${index + 1}`}>
      <p className="lb-clip-kicker">Source {index + 1} · {c.freshness}</p>
      <h3 className="lb-clip-claim">{row.claim || "(no claim)"}</h3>
      <Highlighted text={row.excerpt} quote={row.quote} />
      {bad ? (
        <p className="lb-flag dkobj-flagwrap" role="note">
          <ReviewPencil /> Needs review: {c.issues.join("; ")}
          <PencilUnderline />
        </p>
      ) : null}
      <details className="lb-edit-excerpt" key={index}>
        <summary>{row.excerpt.trim() ? "Edit excerpt" : "Add excerpt"}</summary>
        <textarea
          className="lb-in"
          rows={3}
          value={row.excerpt}
          aria-label={`Excerpt for source ${index + 1}`}
          onChange={(e) =>
            patch((d) => {
              const r = d.evidence[index];
              r.excerpt = e.target.value;
              // a hand-edited excerpt is no longer a verbatim provider pull
              if (r.origin === "caption" || r.origin === "post") delete r.origin;
            })
          }
        />
        <input
          className="lb-in"
          type="date"
          value={row.published}
          aria-label={`Date for source ${index + 1}`}
          onChange={(e) => patch((d) => (d.evidence[index].published = e.target.value))}
        />
      </details>
      <p className="lb-clip-meta">
        {safe ? <a href={row.url} target="_blank" rel="noreferrer">{hostOf(row.url)}</a> : <span>{hostOf(row.url)}</span>}
        {row.published ? ` · ${row.published}` : ""}
      </p>
      <button
        type="button"
        className="lb-btn lb-primary"
        disabled={bad || already}
        title={bad ? "Resolve the flags above before pinning" : undefined}
        onClick={() => pinEvidence(index)}
      >
        {already ? (m.agenda.findIndex((a) => a.evidenceIndex === index) === pinnedIdx ? "Pinned — on the plan" : "Pinned to agenda") : "Pin to agenda"}
      </button>
    </section>
  );
}

function DeckView() {
  const { m, patch, pinQuestion, pinnedQuestion, pending } = useCtx();
  return (
    <section className="lb-deck" aria-label="Questions">
      <h3 className="lb-h">Questions</h3>
      {m.questions.length === 0 ? <p className="lb-note">No questions yet — add them in Prepare or from research.</p> : null}
      <ul className="lb-deck-list">
        {m.questions.map((q, i) => (
          <li key={i} className="lb-deck-item">
            <label className="lb-deck-check">
              <input
                type="checkbox"
                checked={q.done}
                onChange={(e) => patch((d) => (d.questions[i].done = e.target.checked))}
              />
              <span className={q.done ? "lb-done" : ""}>
                {q.text || "(empty question)"}
                {Array.isArray(q.sourceUrls) && q.sourceUrls.length ? (
                  <span className="lb-qsrc">
                    {q.sourceUrls.map((u, j) =>
                      typeof u === "string" && safeUrlKey(u) ? (
                        <a key={j} href={u} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
                          source {j + 1}
                        </a>
                      ) : null,
                    )}
                  </span>
                ) : null}
              </span>
            </label>
            <button
              type="button"
              className="lb-pin"
              disabled={pinnedQuestion(i) || pending}
              title={pinnedQuestion(i) ? "Already on the agenda" : pending ? "Apply or revert the proposal first" : "Pin to agenda"}
              onClick={() => pinQuestion(i)}
              aria-label={`Pin question ${i + 1} to agenda`}
            >
              {pinnedQuestion(i) ? "Pinned" : "Pin →"}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function PreviewView() {
  const { m } = useCtx();
  const total = m.agenda.reduce((s, a) => s + a.minutes, 0);
  return (
    <section className="lb-preview" aria-label="Agenda">
      <h3 className="lb-h">Agenda · {total}/{m.duration} min</h3>
      <ol className="lb-preview-list">
        {m.agenda.map((a, i) => (
          <li key={i} className="lb-preview-item">
            <span className="lb-preview-text">{a.text || "(untitled)"}</span>
            <span className="lb-preview-min">{a.minutes}′</span>
          </li>
        ))}
        {m.agenda.length === 0 ? <li className="lb-note">No agenda yet.</li> : null}
      </ol>
    </section>
  );
}

const DURATIONS = [20, 30, 45, 60];

function ComposerView() {
  const { m, plan, setPlan, patch, pinnedIdx, startMeeting, pending, setClock } = useCtx();
  const proposed = plan.minutes;
  const sum = proposed.reduce((s, x) => s + x, 0);
  const exact = sum === plan.total && proposed.every((v) => Number.isInteger(v) && v >= 1);
  const [appliedMsg, setAppliedMsg] = useState("");
  // chips and sliders act on the CURRENT proposal, not the saved agenda —
  // locks taken after dragging still see the dragged values
  const current = m.agenda.map((a, i) => ({ ...a, minutes: proposed[i] ?? a.minutes }));
  const scale = Math.max(m.duration, plan.total, sum, 1);

  const chipNext = (total: number) => rebalance(current, total, plan.locks);
  const chipBlocked = (total: number) => chipNext(total) === null;
  const applyChip = (total: number) => {
    const next = chipNext(total);
    if (!next) return;
    setAppliedMsg("");
    setPlan({ total, locks: plan.locks, minutes: next.map((a) => a.minutes) });
  };
  const slide = (i: number, v: number) => {
    const next = adjustSlot(current, plan.total, plan.locks, i, v);
    if (next) {
      setAppliedMsg("");
      setPlan({ ...plan, minutes: next.map((a) => a.minutes) });
    }
  };
  const toggleLock = (i: number) => {
    const locks = new Set(plan.locks);
    if (locks.has(i)) locks.delete(i);
    else locks.add(i);
    setAppliedMsg("");
    setPlan({ ...plan, locks });
  };
  const revert = () => {
    setAppliedMsg("");
    setPlan({ total: m.duration, locks: new Set(), minutes: m.agenda.map((a) => a.minutes) });
  };
  const apply = () => {
    if (!exact || !m.agenda.length) return;
    patch((d) => {
      d.duration = plan.total;
      d.agenda.forEach((a, i) => (a.minutes = proposed[i]));
    });
    setClock({ idx: 0, base: 0, startTs: null, running: false });
    setAppliedMsg("Plan updated.");
  };

  return (
    <section className="lb-composer" aria-label="Time composer">
      <h3 className="lb-h">Time — {plan.total} min</h3>
      <div className="lb-chips" role="group" aria-label="Duration">
        {DURATIONS.map((d) => (
          <button
            key={d}
            type="button"
            className={`lb-chip${plan.total === d ? " lb-chip-on" : ""}`}
            disabled={chipBlocked(d)}
            title={chipBlocked(d) ? "Locked minutes leave no room — unlock a row or revert" : undefined}
            onClick={() => applyChip(d)}
          >
            {d} min
          </button>
        ))}
      </div>

      {m.agenda.length === 0 ? (
        <div className="lb-note">
          <button
            type="button"
            className="lb-btn"
            onClick={() =>
              patch((d) => {
                d.agenda = playbook(d.kind, d.duration).agenda;
              })
            }
          >
            Use {m.duration} min playbook
          </button>{" "}
          — seeds the {m.kind} agenda, or pin a source/question first.
        </div>
      ) : (
        <>
          <div className="lb-ribbons">
            <Ribbon items={m.agenda} minutes={m.agenda.map((a) => a.minutes)} label={`Before · ${m.duration} min`} scale={scale} />
            <Ribbon items={m.agenda} minutes={proposed} label={`Proposed · ${plan.total} min`} scale={scale} pinned={pinnedIdx >= 0 ? pinnedIdx : undefined} />
          </div>
          <ol className="lb-bars">
            {m.agenda.map((a, i) => (
              <li key={i} className={`lb-bar-row${i === pinnedIdx ? " lb-pinned" : ""}`}>
                <span className="lb-bar-name">
                  <span className="lb-swatch" style={{ backgroundColor: SEG_COLORS[i % SEG_COLORS.length] }} aria-hidden="true" />
                  {i === pinnedIdx ? <Pushpin /> : null}
                  {a.text || "(untitled)"}
                </span>
                <input
                  type="range"
                  min={1}
                  max={plan.total}
                  value={proposed[i] ?? a.minutes}
                  disabled={plan.locks.has(i)}
                  aria-label={`Minutes for ${a.text || `item ${i + 1}`}`}
                  onChange={(e) => slide(i, Number(e.target.value))}
                />
                <span className="lb-bar-min">{proposed[i] ?? a.minutes}′</span>
                <button
                  type="button"
                  className={`lb-lock${plan.locks.has(i) ? " lb-lock-on" : ""}`}
                  aria-pressed={plan.locks.has(i)}
                  title={plan.locks.has(i) ? "Unlock — let this row be rebalanced" : "Lock — keep exactly these minutes"}
                  aria-label={`${plan.locks.has(i) ? "Unlock" : "Lock"} ${a.text || `item ${i + 1}`}`}
                  onClick={() => toggleLock(i)}
                >
                  <Padlock locked={plan.locks.has(i)} />
                </button>
              </li>
            ))}
          </ol>
        </>
      )}
      <p className={`lb-sum ${exact ? "lb-fit" : "lb-over"}`} role="status">
        Proposal {sum}/{plan.total} min — {exact ? "fits exactly" : `${Math.abs(plan.total - sum)} min ${sum > plan.total ? "over" : "spare"}`}
      </p>
      {pending ? <p className="lb-pending-note">Apply or revert this proposal first.</p> : null}
      {appliedMsg ? <p className="lb-applied" role="status">{appliedMsg}</p> : null}
      <div className="lb-row">
        <button type="button" className="lb-btn lb-primary" disabled={!exact || m.agenda.length === 0} onClick={apply}>
          Apply {plan.total} min
        </button>
        <button type="button" className="lb-btn" onClick={revert}>Revert</button>
        {!pending && m.agenda.length ? (
          <button type="button" className="lb-quiet" onClick={startMeeting}>Start meeting →</button>
        ) : null}
      </div>
    </section>
  );
}

function ClockView() {
  const { m, clock, setClock, goStage } = useCtx();
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!clock.running || !clock.startTs) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [clock.running, clock.startTs]);
  if (m.agenda.length === 0) {
    return (
      <section className="lb-clock" aria-label="Meeting clock">
        <p className="lb-note">No agenda yet — set timings first.</p>
        <button type="button" className="lb-btn lb-primary" onClick={() => goStage("plan")}>
          Plan the meeting →
        </button>
      </section>
    );
  }
  const item = m.agenda[clock.idx];
  const done = clock.idx >= m.agenda.length;
  const elapsed =
    clock.base + (clock.running && clock.startTs ? Math.max(0, (now - clock.startTs) / 1000) : 0);
  const budget = (item?.minutes ?? 0) * 60;
  const frac = budget > 0 ? Math.min(1, elapsed / budget) : 0;
  const pause = () =>
    setClock({
      running: false,
      startTs: null,
      base: clock.base + (clock.startTs ? Math.max(0, (Date.now() - clock.startTs) / 1000) : 0),
    });
  return (
    <section className="lb-clock" aria-label="Meeting clock">
      <DeskClock elapsed={elapsed} fraction={frac} overdue={elapsed > budget} running={clock.running} done={done} />
      <p className="lb-clock-time">{fmtClock(budget - elapsed)}</p>
      <p className="lb-clock-now">{done ? "Agenda complete" : `Now: ${item?.text || "(untitled)"}`}</p>
      <div className="lb-row">
        {done ? (
          <button type="button" className="lb-btn lb-primary" onClick={() => setClock({ idx: 0, base: 0, running: true, startTs: Date.now() })}>
            Restart
          </button>
        ) : clock.running ? (
          <button type="button" className="lb-btn" onClick={pause}>Pause</button>
        ) : (
          <button type="button" className="lb-btn lb-primary" onClick={() => setClock({ running: true, startTs: Date.now() })}>
            Start
          </button>
        )}
        {!done ? <button type="button" className="lb-btn" onClick={() => setClock({ base: 0, startTs: clock.running ? Date.now() : null })}>Reset</button> : null}
        {!done ? (
          <button
            type="button"
            className="lb-btn"
            onClick={() => {
              const idx = clock.idx + 1;
              if (idx >= m.agenda.length) setClock({ idx, running: false, startTs: null, base: 0 });
              else setClock({ idx, base: 0, startTs: clock.running ? Date.now() : null });
            }}
          >
            Next →
          </button>
        ) : null}
      </div>
    </section>
  );
}

function BoardView() {
  const { m, patch } = useCtx();
  return (
    <section className="lb-board" aria-label="Decisions and actions">
      <h3 className="lb-h">While you talk</h3>
      <ul className="lb-deck-list">
        {m.questions.map((q, i) =>
          q.text.trim() ? (
            <li key={i} className="lb-deck-item">
              <label className="lb-deck-check">
                <input type="checkbox" checked={q.done} onChange={(e) => patch((d) => (d.questions[i].done = e.target.checked))} />
                <span className={q.done ? "lb-done" : ""}>
                  {q.text}
                  {Array.isArray(q.sourceUrls) && q.sourceUrls.length ? (
                    <span className="lb-qsrc">
                      {q.sourceUrls.map((u, j) =>
                        typeof u === "string" && safeUrlKey(u) ? (
                          <a key={j} href={u} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
                            source {j + 1}
                          </a>
                        ) : null,
                      )}
                    </span>
                  ) : null}
                </span>
              </label>
            </li>
          ) : null,
        )}
      </ul>
      <label className="lb-field">
        <span>Decisions</span>
        <textarea rows={3} value={m.decisions} onChange={(e) => patch((d) => (d.decisions = e.target.value))} placeholder="What was decided, plainly" />
      </label>
      <div className="lb-actions-head">
        <span className="lb-h">Actions</span>
        <button type="button" className="lb-btn lb-small" onClick={() => patch((d) => d.actions.push({ text: "", owner: "", due: "", done: false }))}>
          + Add
        </button>
      </div>
      {m.actions.map((a, i) => (
        <div key={i} className="lb-action-row">
          <input type="checkbox" checked={a.done} aria-label={`Action ${i + 1} done`} onChange={(e) => patch((d) => (d.actions[i].done = e.target.checked))} />
          <input className="lb-in" value={a.text} placeholder="Action" aria-label={`Action ${i + 1}`} onChange={(e) => patch((d) => (d.actions[i].text = e.target.value))} />
          <input className="lb-in lb-owner" value={a.owner} placeholder="Owner" aria-label={`Owner ${i + 1}`} onChange={(e) => patch((d) => (d.actions[i].owner = e.target.value))} />
          <input className="lb-in lb-due" type="date" value={a.due} aria-label={`Due ${i + 1}`} onChange={(e) => patch((d) => (d.actions[i].due = e.target.value))} />
        </div>
      ))}
    </section>
  );
}

function ThroughView() {
  const { m, patch, stamp } = useCtx();
  const [copyMsg, setCopyMsg] = useState("");
  const [fallback, setFallback] = useState("");
  const copy = async () => {
    const text = formatMeeting(m, "followup");
    try {
      await navigator.clipboard.writeText(text);
      setCopyMsg("Copied.");
      setFallback("");
    } catch {
      setCopyMsg("Clipboard blocked — select the text below.");
      setFallback(text);
    }
  };
  const open = m.actions.filter((a) => a.text.trim() && !a.done);
  return (
    <section className="lb-through" aria-label="Follow-through">
      <h3 className="lb-h lb-through-head">
        What carries forward
        {stamp ? <InkStamp label={stamp === "blocker" ? "Action assigned" : "Recorded"} /> : null}
      </h3>
      <div className="lb-through-cols">
        <div className="lb-col">
          <h4 className="lb-sub">Decided</h4>
          {m.decisions.trim() ? (
            <ul className="lb-decided">
              {m.decisions.trim().split("\n").filter(Boolean).map((d, i) => (
                <li key={i}><span className="lb-tick" aria-hidden="true">✓</span>{d}</li>
              ))}
            </ul>
          ) : (
            <p className="lb-note">No decisions recorded yet.</p>
          )}
        </div>
        <div className="lb-col">
          <h4 className="lb-sub">
            {m.actions.some((a) => a.text.trim())
              ? open.length === 0
                ? "Actions · All done"
                : `Actions · ${open.length} open`
              : "Actions"}
          </h4>
          <ul className="lb-deck-list">
            {m.actions.map((a, i) =>
              a.text.trim() ? (
                <li key={i} className="lb-deck-item">
                  <label className="lb-deck-check">
                    <input type="checkbox" checked={a.done} onChange={(e) => patch((d) => (d.actions[i].done = e.target.checked))} />
                    <span className={a.done ? "lb-done" : ""}>
                      {a.text}
                      {a.owner.trim() || a.due.trim() ? (
                        <span className="lb-action-meta">
                          {a.owner.trim() ? a.owner.trim() : ""}
                          {a.owner.trim() && a.due.trim() ? " · " : ""}
                          {a.due.trim() ? `due ${a.due.trim()}` : ""}
                        </span>
                      ) : null}
                    </span>
                  </label>
                </li>
              ) : null,
            )}
            {!m.actions.some((a) => a.text.trim()) ? <li className="lb-note">No actions yet — add them during the meeting.</li> : null}
          </ul>
        </div>
      </div>
      <div className="lb-postdesk">
        <details className="lb-letter">
          <summary><LetterGlyph /><span>Preview email</span></summary>
          <pre className="lb-letter-body">{formatMeeting(m, "followup")}</pre>
        </details>
        <div className="lb-row">
          <button type="button" className="lb-btn" onClick={() => void copy()}>Copy follow-up email</button>
          {copyMsg ? <span className="lb-note" role="status">{copyMsg}</span> : null}
        </div>
        {fallback ? <pre className="lb-fallback">{fallback}</pre> : null}
        <p className="lb-note">Nothing is sent automatically.</p>
      </div>
    </section>
  );
}

// ── OpenUI library ────────────────────────────────────────────────────────

const EvidenceRail = defineComponent({
  name: "EvidenceRail",
  description: "Chronological rail of cited evidence rows",
  props: z.object({ items: z.array(z.number().int().nonnegative()) }),
  component: ({ props }) => <RailView items={props.items} />,
});
const SourceLens = defineComponent({
  name: "SourceLens",
  description: "Inspect one cited claim against its excerpt",
  props: z.object({ index: z.number().int().nonnegative() }),
  component: ({ props }) => <LensView index={props.index} />,
});
const QuestionDeck = defineComponent({
  name: "QuestionDeck",
  description: "Open questions with pin-to-agenda",
  props: z.object({}),
  component: () => <DeckView />,
});
const AgendaPreview = defineComponent({
  name: "AgendaPreview",
  description: "Timed agenda overview",
  props: z.object({}),
  component: () => <PreviewView />,
});
const TimeComposer = defineComponent({
  name: "TimeComposer",
  description: "Rebalance agenda minutes with locks and chips",
  props: z.object({}),
  component: () => <ComposerView />,
});
const MeetingClock = defineComponent({
  name: "MeetingClock",
  description: "Circular per-item countdown",
  props: z.object({}),
  component: () => <ClockView />,
});
const DecisionBoard = defineComponent({
  name: "DecisionBoard",
  description: "Capture decisions, actions and check off questions live",
  props: z.object({}),
  component: () => <BoardView />,
});
const FollowThrough = defineComponent({
  name: "FollowThrough",
  description: "Decisions, outstanding actions and the follow-up copy",
  props: z.object({}),
  component: () => <ThroughView />,
});

const PANELS = [EvidenceRail, SourceLens, QuestionDeck, AgendaPreview, TimeComposer, MeetingClock, DecisionBoard, FollowThrough];
const Canvas = defineComponent({
  name: "Canvas",
  description: "Meeting spread",
  props: z.object({
    panels: z.array(
      z.union([
        EvidenceRail.ref,
        SourceLens.ref,
        QuestionDeck.ref,
        AgendaPreview.ref,
        TimeComposer.ref,
        MeetingClock.ref,
        DecisionBoard.ref,
        FollowThrough.ref,
        PerspectiveTableC.ref,
        SourceMomentC.ref,
        CompareSourcesC.ref,
        ConversationForkC.ref,
        PilotLabC.ref,
        BudgetLabC.ref,
        BlockerPlanC.ref,
        EmptySeatC.ref,
      ]),
    ),
  }),
  component: ({ props, renderNode }) => (
    <div className="lb-spread">{renderNode(props.panels) as ReactNode}</div>
  ),
});
const library = createLibrary({
  root: "Canvas",
  components: [
    Canvas,
    ...PANELS,
    PerspectiveTableC,
    SourceMomentC,
    CompareSourcesC,
    ConversationForkC,
    PilotLabC,
    BudgetLabC,
    BlockerPlanC,
    EmptySeatC,
  ],
});

// ── the view ───────────────────────────────────────────────────────────────

const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "20 Dec 2026 · 10:00" — deterministic local read of the stored naive datetime. */
function localWhen(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(iso);
  if (!m) return iso;
  const month = MONTHS_SHORT[Number(m[2]) - 1];
  if (!month) return iso;
  return `${Number(m[3])} ${month} ${m[1]} · ${m[4]}:${m[5]}`;
}

const STAGES: { id: LivingStage; label: string }[] = [
  { id: "table", label: "Table" },
  { id: "brief", label: "Brief" },
  { id: "plan", label: "Plan" },
  { id: "meet", label: "Meet" },
  { id: "followup", label: "Follow-up" },
];

export default function LivingBrief({
  initial,
  initialDirty = false,
  storageLabel,
  onClose,
  onSave,
}: {
  initial: LivingMeeting | null;
  initialDirty?: boolean;
  storageLabel: string;
  onClose: (doc: LivingMeeting | null) => void;
  onSave: (doc: LivingMeeting) => Promise<boolean>;
}) {
  const [m, setM] = useState<LivingMeeting | null>(initial);
  const [sentence, setSentence] = useState(EXAMPLE_SENTENCE);
  const [undoSentence, setUndoSentence] = useState<string | null>(null);
  const sentenceRef = useRef<HTMLTextAreaElement>(null);
  const [stage, setStage] = useState<LivingStage>("table");
  const [table, setTableState] = useState<TableState | null>(() =>
    initial ? initialTable(initial) : null,
  );
  const setTable = useCallback(
    (fn: (t: TableState) => TableState) => setTableState((t) => (t ? fn(t) : t)),
    [],
  );
  const [lens, setLens] = useState(0);
  const [touched, setTouched] = useState(initialDirty);
  const [saving, setSaving] = useState(false);
  const [saveErr, setSaveErr] = useState("");
  const [pinnedIdx, setPinnedIdx] = useState(-1);
  const [stamp, setStamp] = useState<"agreement" | "blocker" | null>(null);
  const [clock, setClockState] = useState<Clock>({ idx: 0, running: false, startTs: null, base: 0 });
  const [plan, setPlanState] = useState<Plan>(() => ({
    total: initial?.duration ?? 45,
    locks: new Set(),
    minutes: initial?.agenda.map((a) => a.minutes) ?? [],
  }));

  const patch = useCallback((fn: (d: LivingMeeting) => void) => {
    setM((prev) => {
      if (!prev) return prev;
      const c = clone(prev);
      fn(c);
      return c;
    });
    setTouched(true);
  }, []);
  const setClock = useCallback((next: Partial<Clock>) => setClockState((c) => ({ ...c, ...next })), []);
  const setPlan = useCallback((p: Plan) => setPlanState(p), []);
  const checks = useMemo(() => (m ? checkEvidence(m.evidence) : []), [m]);
  const tableNow = m ? (table ?? initialTable(m)) : null;
  const program = useMemo(
    () =>
      m
        ? stage === "table"
          ? composeTable(m, tableNow ?? initialTable(m))
          : composeLiving(m, stage, { lens })
        : "",
    [m, stage, lens, tableNow],
  );
  const pinnedQ = useMemo(() => new Set(m?.agenda.map((a) => a.text) ?? []), [m]);

  // an un-applied proposal exists — stage changes, save, return and pins
  // must not silently drop it
  const pending = !!m && (plan.total !== m.duration || plan.minutes.some((v, i) => v !== m.agenda[i]?.minutes));

  // pause the clock when leaving Meet — real delta, not a stale tick
  const goStage = useCallback(
    (s: LivingStage) => {
      if (pending && s !== "plan") return;
      setClockState((c) =>
        stage === "meet" && s !== "meet" && c.running && c.startTs
          ? { ...c, running: false, startTs: null, base: c.base + Math.max(0, (Date.now() - c.startTs) / 1000) }
          : c,
      );
      if (s !== "followup") setStamp(null);
      setStage(s);
    },
    [pending, stage],
  );

  // warn on leaving with an unsaved draft or an un-applied proposal
  useEffect(() => {
    if (!(touched || pending) || saving) return;
    const h = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [touched, pending, saving]);

  // plan proposal follows the record when agenda/duration changes elsewhere
  // (adjust-state-during-render — resets on doc swaps and external edits)
  const [planDoc, setPlanDoc] = useState({ len: initial?.agenda.length ?? 0, total: initial?.duration ?? 45 });
  if (m && (planDoc.len !== m.agenda.length || planDoc.total !== m.duration)) {
    setPlanDoc({ len: m.agenda.length, total: m.duration });
    setPlanState({ total: m.duration, locks: new Set(), minutes: m.agenda.map((a) => a.minutes) });
  }

  const pinTo = (next: LivingMeeting) => {
    if (pending) return;
    setM(next);
    setTouched(true);
    setPinnedIdx(next.agenda.length - 1);
    setStage("plan");
    window.scrollTo({ top: 0 });
  };

  const ctx: Ctx | null = m
    ? {
        m,
        checks,
        lens,
        setLens: (i) => setLens(i),
        patch,
        pinEvidence: (i) => {
          const next = pinEvidenceToAgenda(m, i);
          if (next !== m) pinTo(next);
        },
        pinQuestion: (i) => {
          const next = pinQuestionToAgenda(m, i);
          if (next !== m) pinTo(next);
        },
        pinnedQuestion: (i) => pinnedQ.has(m.questions[i]?.text.trim() ?? "\0"),
        pinnedIdx,
        stamp,
        clock,
        setClock,
        plan,
        setPlan,
        pending,
        goStage,
        table: tableNow ?? initialTable(m),
        setTable,
        startMeeting: () => {
          if (pending) return;
          setClockState({ idx: 0, running: true, startTs: Date.now(), base: 0 });
          setStage("meet");
          window.scrollTo({ top: 0 });
        },
      }
    : null;

  const build = (example: boolean) => {
    const parsed = parseMeeting(sentence);
    const draft = example
      ? exampleLiving()
      : draftFromIntake({ ...parsed, subject: parsed.subject || sentence.trim().slice(0, 200) });
    setM(draft);
    setTouched(true);
    setLens(0);
    setPinnedIdx(-1);
    setClockState({ idx: 0, running: false, startTs: null, base: 0 });
    setPlanState({ total: draft.duration, locks: new Set(), minutes: draft.agenda.map((a) => a.minutes) });
    setTableState(initialTable(draft));
    setStage("table");
    window.scrollTo({ top: 0 });
  };

  const save = async () => {
    if (!m || saving || pending) return;
    setSaving(true);
    setSaveErr("");
    try {
      const ok = await onSave(clone(m));
      if (!ok) setSaveErr("Save failed — your edits are still here. Try again.");
      else setTouched(false);
    } catch {
      setSaveErr("Save failed — your edits are still here. Try again.");
    } finally {
      setSaving(false);
    }
  };

  const status = saving ? "Saving…" : touched || pending ? "Unsaved" : "Saved";

  // intake — no draft yet
  if (!m || !ctx) {
    const isExample = sentence.trim() === EXAMPLE_SENTENCE;
    return (
      <main className="lb lb-intake">
        <div className="lb-intake-grid">
          <div>
            <p className="lb-kicker">The other side of the table</p>
            <h1 className="lb-masthead">The living <em>brief</em></h1>
            <label className="lb-field lb-sentence">
              <span>Who are you meeting?</span>
              <textarea
                ref={sentenceRef}
                rows={2}
                value={sentence}
                placeholder="Meeting with Acme tomorrow at 10am to plan a pilot"
                onChange={(e) => { setSentence(e.target.value); setUndoSentence(null); }}
                aria-label="Describe the meeting in one sentence"
              />
            </label>
            <p className="lb-note">
              {isExample ? "Fictional example · edit to start your own" : "You can edit the details in your brief."}
            </p>
            <div className="lb-row">
              <button type="button" className="lb-btn lb-primary" disabled={!sentence.trim()} onClick={() => build(isExample)}>
                {isExample ? "Open example →" : "Build my brief →"}
              </button>
              <button
                type="button"
                className="lb-quiet"
                onClick={() => {
                  setSentence("");
                  setUndoSentence(null);
                  sentenceRef.current?.focus();
                }}
              >
                Start blank
              </button>
            </div>
            <p className="lb-storage">No AI required · Save to {storageLabel}</p>
          </div>
          <div className="lb-intake-art">
            <button
              type="button"
              className="dkobj-entry"
              disabled={!sentence.trim()}
              onClick={() => build(isExample)}
              aria-label={isExample ? "Knock to enter — open the fictional example" : "Knock to enter — build my brief"}
            >
              <DoorScene><Knocker size={86} /></DoorScene>
              <span>Knock to enter</span>
            </button>
          </div>
        </div>
        <div className="lb-prompts">
          <Knocker size={62} />
          <div className="lb-prompts-lead">
            <p className="lb-prompts-kick">Knock, knock.</p>
            <p className="lb-prompts-sub">Who’s there? — <em>Start with a prompt</em></p>
          </div>
          <div className="lb-slips" role="group" aria-label="Start with a prompt">
            {undoSentence ? (
              <button type="button" className="lb-quiet lb-undo" onClick={() => { setSentence(undoSentence); setUndoSentence(null); sentenceRef.current?.focus(); }}>
                ↩ Undo prompt
              </button>
            ) : null}
            {([
              { label: "First introduction", tail: "explore a partnership", motif: "cup" },
              { label: "Pilot review", tail: "agree a 30-day pilot", motif: "book" },
              { label: "Renewal", tail: "discuss a renewal", motif: "cal" },
            ] as const).map((s) => (
              <button
                key={s.label}
                type="button"
                className={`lb-slip lb-slip-${s.motif}`}
                onClick={() => {
                  const line = `Meeting with Company tomorrow at 10am to ${s.tail}`;
                  if (sentence.trim() && sentence !== EXAMPLE_SENTENCE) setUndoSentence(sentence);
                  setSentence(line);
                  requestAnimationFrame(() => {
                    const el = sentenceRef.current;
                    el?.focus();
                    const i = line.indexOf("Company");
                    el?.setSelectionRange(i, i + 7);
                  });
                }}
              >
                <svg viewBox="0 0 26 26" aria-hidden="true" className="lb-slip-ico">
                  {s.motif === "cup" ? (
                    <g fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                      <path d="M6 10h11v7a4 4 0 0 1-4 4h-3a4 4 0 0 1-4-4z" /><path d="M17 11h2a2.5 2.5 0 0 1 0 5h-2" /><path d="M9 6q1-1.5 0-3M13 6q1-1.5 0-3" />
                    </g>
                  ) : s.motif === "book" ? (
                    <g fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                      <path d="M13 6c-2.5-1.6-5.5-1.6-8 0v14c2.5-1.6 5.5-1.6 8 0 2.5-1.6 5.5-1.6 8 0V6c-2.5-1.6-5.5-1.6-8 0z" /><path d="M13 6v14" />
                    </g>
                  ) : (
                    <g fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                      <rect x="4" y="6" width="18" height="16" rx="2" /><path d="M4 11h18M9 4v4M17 4v4" /><path d="M8 15h4M8 18h7" />
                    </g>
                  )}
                </svg>
                <span className="lb-slip-label">{s.label}</span>
                <span className="lb-slip-tail">…{s.tail}</span>
              </button>
            ))}
          </div>
        </div>
        <button type="button" className="lb-quiet lb-back" onClick={() => onClose(null)}>
          ← Back to meeting desk
        </button>
      </main>
    );
  }

  return (
    <main className="lb" inert={saving}>
      <LivingCtx.Provider value={ctx}>
        <header className="lb-head">
          <div className="lb-title-block">
            <p className="lb-kicker">
              {initial ? (
                <button
                  type="button"
                  className="lb-filetab"
                  disabled={pending}
                  title="Open the plan"
                  onClick={() => goStage("plan")}
                >
                  <FileTab>Meeting file · {m.agenda.length} topics · {m.actions.filter((a) => a.text.trim() && !a.done).length} open</FileTab>
                </button>
              ) : null}
              {m.livingExample ? "Fictional example · " : ""}
              {m.meetingAt ? localWhen(m.meetingAt) : "no date set"} · {m.kind}
            </p>
            <input
              className="lb-subject"
              value={m.subject}
              placeholder="Who is this meeting with?"
              aria-label="Meeting subject"
              onChange={(e) => patch((d) => (d.subject = e.target.value))}
            />
            {/* the table goal paper edits the same objective — don't print it twice */}
            {stage === "table" && !ctx.table.rehearsing ? null : (
              <input
                className="lb-objective"
                value={m.objective}
                placeholder="Objective — what would make this a win?"
                aria-label="Meeting objective"
                onChange={(e) => patch((d) => (d.objective = e.target.value))}
              />
            )}
          </div>
          <nav className="lb-stages" aria-label="Stages">
            {STAGES.map((s) => (
              <button
                key={s.id}
                type="button"
                className={`lb-stage${stage === s.id ? " lb-stage-on" : ""}`}
                aria-current={stage === s.id ? "page" : undefined}
                disabled={pending && s.id !== "plan"}
                title={pending && s.id !== "plan" ? "Apply or revert this proposal first" : undefined}
                onClick={() => goStage(s.id)}
              >
                {s.label}
              </button>
            ))}
          </nav>
          <div className="lb-head-actions">
            <button
              type="button"
              className="lb-btn lb-primary"
              disabled={saving || pending}
              title={pending ? "Apply or revert this proposal first" : undefined}
              onClick={() => void save()}
            >
              {saving ? "Saving…" : "Save"}
            </button>
            <button
              type="button"
              className="lb-quiet"
              disabled={saving || pending}
              aria-label="Return to editor"
              title={pending ? "Apply or revert this proposal first" : undefined}
              onClick={() => onClose(m)}
            >
              ← Editor
            </button>
          </div>
          {saveErr ? <p className="lb-err" role="alert">{saveErr}</p> : null}
          {pending && stage !== "plan" ? <p className="lb-pending-note" role="status">Apply or revert this proposal first.</p> : null}
          <p className="lb-storage" role="status"><strong className={`lb-status lb-status-${status.toLowerCase().replace(/[^a-z]/g, "")}`}>{status}</strong> · visible to anyone using this browser profile</p>
        </header>

        <TableProvider
          m={m}
          checks={checks}
          patch={patch}
          goStage={goStage}
          setLens={setLens}
          table={ctx.table}
          setTable={setTable}
          markPinned={setPinnedIdx}
          onRecorded={setStamp}
        >
          <div className="lb-stage-wrap">
            <DeskArrival existing={!!initial} subject={m.subject}><Knocker size={86} /></DeskArrival>
            <div className="lb-stage-body" key={stage}>
              <Renderer library={library} response={program} />
            </div>
          </div>
          {stage === "table" && !ctx.table.rehearsing && !ctx.table.compare ? <DeskTray /> : null}
        </TableProvider>

        <details className="lb-openui">
          <summary>View OpenUI</summary>
          <pre className="lb-program">{program}</pre>
          <p className="lb-note">
            Composed locally
            {m.livingLayout?.length && !m.livingExample ? " · panel order suggested by research" : ""}
            {stage === "table" && ctx.table.planSource === "suggested" ? " · comparison suggested by research" : ""}
            {" — only allowlisted components."}
          </p>
        </details>
      </LivingCtx.Provider>
    </main>
  );
}
