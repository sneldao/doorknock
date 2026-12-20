"use client";

// The Other Side of the Table — OpenUI panel components and views for the
// table stage. Trusted data flows through TableCtx (never the Lang program).

import { createContext, useContext, useEffect, useRef, type ReactNode } from "react";
import { defineComponent, reactive, useStateField, type StateField } from "@openuidev/react-lang";
import { z } from "zod";
import {
  safeUrlKey,
  type EvidenceCheck,
  type EvidenceRow,
  type LivingMeeting,
  type LivingStage,
  type SeatId,
} from "@/lib/living-brief";
import {
  BUDGET,
  PILOT,
  SEAT_SLOTS,
  assignSeat,
  captionStamp,
  commitCheck,
  commitOutcome,
  compareQuestion,
  compareReady,
  initialTable,
  pinCompareQuestion,
  pilotHours,
  seatLabels,
  seatTag,
  validPilot,
  validPlan,
  type ForkBranch,
  type SeatSlot,
  type TableState,
} from "@/lib/table";
import { CaptionTimeline, ConnectedSource, sampleSegments } from "./connected-source";
import { EmptyChair, IncomingNote, PencilUnderline, PinnedNote, ReviewPencil } from "./desk-objects";
import "./perspective-table.css";

// ── context ────────────────────────────────────────────────────────────────

interface TableCtxT {
  m: LivingMeeting;
  checks: EvidenceCheck[];
  patch(fn: (d: LivingMeeting) => void): void;
  goStage(s: LivingStage): void;
  setLens(i: number): void;
  table: TableState;
  setTable(fn: (t: TableState) => TableState): void;
  markPinned(i: number): void;
  onRecorded(kind: "agreement" | "blocker"): void;
}
const TableCtx = createContext<TableCtxT | null>(null);
const useTable = () => {
  const c = useContext(TableCtx);
  if (!c) throw new Error("table context missing");
  return c;
};

export function TableProvider(props: TableCtxT & { children: ReactNode }) {
  return <TableCtx.Provider value={props}>{props.children}</TableCtx.Provider>;
}

// ── shared bits ────────────────────────────────────────────────────────────

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url || "no link";
  }
}

/** Two-digit inked folio marker for an evidence row — stable across views. */
export function sourceFolio(index: number): string {
  return String(index + 1).padStart(2, "0");
}

function PullQuote({ row }: { row: EvidenceRow }) {
  const q = row.quote.trim();
  const ex = row.excerpt;
  // indexOf + slice so the <mark> always reflects the verbatim excerpt —
  // a quote that does not appear verbatim is shown plainly, never marked
  const at = q ? ex.indexOf(q) : -1;
  return (
    <blockquote className="pt-quote">
      {at >= 0 ? (
        <>
          <span className="pt-quote-mark" aria-hidden="true">“</span>
          <mark className="pt-pull">{q}</mark>
          {ex.trim() !== q ? (
            <details className="pt-surround">
              <summary>Read in context</summary>
              <p>
                {ex.slice(0, at)}
                <mark>{ex.slice(at, at + q.length)}</mark>
                {ex.slice(at + q.length)}
              </p>
            </details>
          ) : null}
        </>
      ) : ex.trim() ? (
        <>
          {ex}
          {q ? <p className="pt-note" role="note">Quoted claim not found verbatim — the excerpt above is what was stored.</p> : null}
        </>
      ) : (
        <span className="pt-missing">No excerpt yet.</span>
      )}
    </blockquote>
  );
}

/** Seat-or-unseat evidence `idx` on `seat`; resets compare/fork state. */
function useSeatAssignment(seat: SeatId) {
  const { m, patch, setTable } = useTable();
  return (idx: number | null) => {
    // persist the seat tag on the record itself so it survives save/reopen,
    // then rebuild seat selections from the patched record
    const evidence = assignSeat(m, seat, idx);
    patch((d) => {
      d.evidence = evidence;
      delete d.tablePlan; // manual seating overrides any suggested plan
    });
    const seats = initialTable({ ...m, evidence, tablePlan: undefined }).seats;
    setTable((t) => ({
      ...t,
      seats,
      compare: null,
      question: "",
      questionPinned: false,
      branch: null,
      planSource: "local",
    }));
  };
}

function EvidenceSelect({ seat, value }: { seat: SeatId; value: number | null }) {
  const { m } = useTable();
  const assign = useSeatAssignment(seat);
  const choose = (raw: string) => {
    const idx = raw === "" ? null : Number(raw);
    assign(idx);
  };
  return (
    <label className="pt-choose">
      <span>Choose evidence</span>
      <select
        className="lb-in"
        value={value === null ? "" : value}
        onChange={(e) => choose(e.target.value)}
      >
        <option value="">— empty seat —</option>
        {m.evidence.map((r, i) => (
          <option key={i} value={i}>
            Source {i + 1} — {(r.claim || "(no claim)").slice(0, 60)}
          </option>
        ))}
      </select>
    </label>
  );
}

/** The two seat sources a comparison would use — statement+experience first. */
function useComparePair(): [number, number] | null {
  const { m, table } = useTable();
  const seated = ([table.seats.statement, table.seats.experience, table.seats.technical] as (number | null)[])
    .filter((x): x is number => x !== null);
  if (seated.length < 2) return null;
  // the currently selected seat leads when it carries a source
  const selRow = table.sel >= 0 && table.sel < 3 ? table.seats[SEAT_SLOTS[table.sel] as SeatId] : null;
  // no silent fallback to an unrelated source — an empty or ask seat
  // simply offers no comparison
  if (selRow === null) return null;
  const first = selRow;
  const rest = seated.filter((i) => i !== first);
  // prefer a partner that can actually compare — a flagged default pair
  // must not stop the user comparing the technical source with a clean one
  const ok = rest.find((i) => compareReady(m, first, i).ok);
  return [first, ok ?? rest[0]];
}

/** True when [a,b] is exactly the suggested plan pair, in either order. */
const isPlanPair = (m: LivingMeeting, st: TableState, a: number, b: number) => {
  const p = validPlan(m);
  return st.planSource === "suggested" && !!p && ((p.left === a && p.right === b) || (p.left === b && p.right === a));
};

// ── PerspectiveTable — the illustrated hero ────────────────────────────────

function TableArt({ sel }: { sel: number }) {
  return (
    <svg className="pt-art" viewBox="0 0 640 420" fill="none" aria-hidden="true">
      {/* cast shadow */}
      <ellipse cx="330" cy="392" rx="252" ry="18" fill="#3a2b1a" opacity=".14" />
      {/* chairs — four warm wood chairs tucked under the edge */}
      <g stroke="#6b4a2c" strokeWidth="1.6" fill="#a9744a">
        <rect x="288" y="8" width="64" height="40" rx="10" />
        <rect x="288" y="372" width="64" height="40" rx="10" />
        <rect x="6" y="178" width="44" height="64" rx="10" />
        <rect x="590" y="178" width="44" height="64" rx="10" />
      </g>
      <g stroke="#5c3a1e" strokeWidth="1" opacity=".55">
        <path d="M296 20h48M296 30h48M296 384h48M296 394h48" />
        <path d="M18 190v44M30 190v44M602 190v44M614 190v44" />
      </g>
      {/* turned oak edge */}
      <ellipse cx="320" cy="210" rx="284" ry="172" fill="#8a5a33" stroke="#5c3a1e" strokeWidth="2" />
      <ellipse cx="320" cy="210" rx="272" ry="160" fill="none" stroke="#5c3a1e" strokeWidth="1" opacity=".5" />
      {/* woodgrain hatching on the rim */}
      <g stroke="#5c3a1e" strokeWidth="1" opacity=".35">
        <path d="M70 170q40-60 150-84M400 52q110 24 150 84M70 250q40 60 150 84M400 368q110-24 150-84" fill="none" />
      </g>
      {/* forest baize */}
      <ellipse cx="320" cy="210" rx="252" ry="142" fill="#235742" stroke="#173b2d" strokeWidth="2" />
      {/* double brass inset ring */}
      <ellipse cx="320" cy="210" rx="236" ry="128" fill="none" stroke="#b8860b" strokeWidth="2" />
      <ellipse cx="320" cy="210" rx="226" ry="119" fill="none" stroke="#b8860b" strokeWidth="1" opacity=".8" />
      {/* seat motifs — top: ivory papers with clip + ruled notes */}
      <g transform="translate(280,76)">
        <rect x="0" y="0" width="80" height="52" rx="2" fill="#f3ead2" stroke="#8a744a" strokeWidth="1.2" transform="rotate(-4 40 26)" />
        <rect x="6" y="6" width="80" height="52" rx="2" fill="#faf3df" stroke="#8a744a" strokeWidth="1.2" transform="rotate(2 40 26)" />
        <path d="M66 4c2-8 14-8 15 0l2 10h-19z" fill="none" stroke="#b8860b" strokeWidth="2.4" transform="rotate(2 40 26)" />
        <path d="M16 22h56M14 32h60M16 42h52" stroke="#8a744a" strokeWidth="1" opacity=".6" transform="rotate(2 40 26)" />
      </g>
      {/* right: brass fountain pen */}
      <g transform="translate(508,142) rotate(-32)">
        <rect x="0" y="0" width="72" height="8" rx="4" fill="#b8860b" stroke="#7a5b16" strokeWidth="1.2" />
        <path d="M72 0l16 4-16 4z" fill="#e8d9b8" stroke="#7a5b16" strokeWidth="1.2" />
        <rect x="8" y="0" width="6" height="8" fill="#7a5b16" opacity=".6" />
      </g>
      {/* left: teacup with handle + coffee */}
      <g transform="translate(90,158)">
        <ellipse cx="22" cy="20" rx="20" ry="16" fill="#f3ead2" stroke="#8a744a" strokeWidth="1.4" />
        <ellipse cx="22" cy="18" rx="14" ry="10" fill="#5a3a22" stroke="#8a744a" strokeWidth="1" />
        <path d="M42 16q14 0 12 10t-14 8" fill="none" stroke="#8a744a" strokeWidth="2.4" />
        <path d="M18 12q3-6 0-10M26 12q3-6 0-10" stroke="#8a744a" strokeWidth="1" opacity=".6" />
      </g>
      {/* bottom: sprig + spectacles beside the ask seat */}
      <g transform="translate(288,330)">
        <circle cx="14" cy="14" r="10" fill="none" stroke="#5c3a1e" strokeWidth="2" />
        <circle cx="42" cy="14" r="10" fill="none" stroke="#5c3a1e" strokeWidth="2" />
        <path d="M24 14h8M4 12l-8-4M52 12l8-4" stroke="#5c3a1e" strokeWidth="2" />
        <path d="M74 26q6-14 2-22M74 26q10-8 16-8M74 26q-8-2-12 4" stroke="#3f6b57" strokeWidth="1.8" fill="none" />
      </g>
      {/* intake only: miniature agenda page resting on the baize */}
      {sel === -1 ? (
        <g transform="translate(230 125) rotate(-8 92 80)">
          <rect x="7" y="8" width="186" height="164" fill="#122b20" opacity=".35" />
          <rect width="186" height="164" rx="3" fill="#fff9e8" stroke="#8a744a" strokeWidth="2" />
          <path d="M22 26H98 M22 34H155" stroke="#235742" strokeWidth="4" />
          {[58, 85, 112].map((y) => (
            <g key={y} transform={`translate(22 ${y})`}>
              <rect width="11" height="11" stroke="#9b7643" strokeWidth="2" fill="none" />
              <path d="M22 5H125 M22 12H87" stroke="#b29c72" strokeWidth="2" />
              {y < 112 ? <path d="M1 5L5 10L14 -3" stroke="#235742" strokeWidth="3" fill="none" /> : null}
            </g>
          ))}
          <circle cx="156" cy="136" r="20" fill="#983e2c" />
          <circle cx="156" cy="136" r="15" fill="none" stroke="#f4cf86" strokeWidth="1.5" />
          <path d="M150 145V126H162V145Z M153 136H156" fill="none" stroke="#f4cf86" strokeWidth="2" />
        </g>
      ) : null}
      {/* golden selection rim under the selected seat */}
      {sel === 0 ? <ellipse cx="320" cy="96" rx="64" ry="34" fill="none" stroke="#d9a441" strokeWidth="2.4" className="pt-selring" /> : null}
      {sel === 1 ? <ellipse cx="540" cy="158" rx="52" ry="40" fill="none" stroke="#d9a441" strokeWidth="2.4" className="pt-selring" /> : null}
      {sel === 2 ? <ellipse cx="112" cy="180" rx="56" ry="40" fill="none" stroke="#d9a441" strokeWidth="2.4" className="pt-selring" /> : null}
      {sel === 3 ? <ellipse cx="322" cy="344" rx="66" ry="30" fill="none" stroke="#d9a441" strokeWidth="2.4" className="pt-selring" /> : null}
    </svg>
  );
}

/** Anchor points of the four seat placecards in TableArt coordinates. */
const SEAT_ANCHOR: Record<SeatSlot, [number, number]> = {
  statement: [320, 96],
  experience: [540, 158],
  technical: [112, 180],
  ask: [322, 344],
};

/** A brass dashed arc between the two seats being compared — drawn only
 *  while a comparison is open, never a stale fixed connector. */
function CompareArc({ seats }: { seats: TableState["seats"] }) {
  const { table } = useTable();
  if (!table.compare) return null;
  const find = (row: number): [number, number] | null => {
    const slot = (Object.keys(seats) as SeatId[]).find((s) => seats[s] === row);
    return slot ? SEAT_ANCHOR[slot] : null;
  };
  const a = find(table.compare[0]);
  const b = find(table.compare[1]);
  if (!a || !b) return null;
  const mx = (a[0] + b[0]) / 2;
  // control point kept inside the baize so the arc reads on green
  const my = Math.min(a[1], b[1]) < 120 ? 165 : 58;
  return (
    <svg className="pt-arc" viewBox="0 0 640 420" fill="none" aria-hidden="true">
      <g key={`${a[0]},${a[1]}-${b[0]},${b[1]}`}>
        <path d={`M${a[0]} ${a[1]} Q${mx} ${my} ${b[0]} ${b[1]}`} className="pt-arc-line pt-arc-under" stroke="#983e2c" strokeWidth="5" opacity=".55" />
        <path d={`M${a[0]} ${a[1]} Q${mx} ${my} ${b[0]} ${b[1]}`} className="pt-arc-line" stroke="#ffda7a" strokeWidth="3" />
        <circle cx={a[0]} cy={a[1]} r="7" fill="#983e2c" stroke="#e6b94e" strokeWidth="2.5" />
        <circle cx={b[0]} cy={b[1]} r="7" fill="#983e2c" stroke="#e6b94e" strokeWidth="2.5" />
      </g>
    </svg>
  );
}

const SEAT_POS: Record<SeatSlot, string> = {
  statement: "pt-seat-top",
  experience: "pt-seat-right",
  technical: "pt-seat-left",
  ask: "pt-seat-bottom",
};

function TableHeroView({ sel }: { sel: number }) {
  const { m, patch, table, setTable, checks } = useTable();
  const labels = seatLabels(m.kind);
  const pair = useComparePair();
  const ready = pair ? compareReady(m, pair[0], pair[1]) : null;
  const plan = validPlan(m);
  // a plan-seated row with no explicit seat tag is an unclassified source —
  // neutral "Source A"/"Source B", never a claimed role
  const seatName = (slot: SeatSlot, row: number | null): string => {
    if (slot === "ask") return "Our ask";
    if (row !== null && !m.evidence[row]?.seat && plan && table.planSource === "suggested") {
      if (row === plan.left) return "Source A";
      if (row === plan.right) return "Source B";
    }
    return labels[slot];
  };
  const seatMeta: { slot: SeatSlot; label: string; row: number | null }[] = [
    { slot: "statement", label: seatName("statement", table.seats.statement), row: table.seats.statement },
    { slot: "experience", label: seatName("experience", table.seats.experience), row: table.seats.experience },
    { slot: "technical", label: seatName("technical", table.seats.technical), row: table.seats.technical },
    { slot: "ask", label: "Our ask", row: null },
  ];
  const pick = (slot: SeatSlot, idx: number) =>
    setTable((t) => ({ ...t, sel: idx, compare: null, rehearsing: slot === "ask" }));
  const compare = () => {
    if (!pair || !ready?.ok) return;
    setTable((t) => ({
      ...t,
      compare: pair,
      // a fresh pair gets a freshly derived question — never reuse a
      // question left over from a previous pair
      question: compareQuestion(m, pair[0], pair[1], t),
      questionPinned: false,
      // the suggested tool only applies to the suggested pair
      branch: isPlanPair(m, t, pair[0], pair[1]) ? t.branch : null,
    }));
  };
  return (
    <section className="pt-hero" aria-label="The meeting table">
      <div className="pt-stage">
        <div className="pt-surface">
          <TableArt sel={sel} />
          <div className="pt-goal">
          <label className="pt-goal-field">
            <span className="pt-goal-kicker">On the table</span>
            <textarea
              className="pt-goal-input"
              rows={2}
              value={m.objective}
              placeholder="Your objective"
              aria-label="Decision on the table"
              onChange={(e) => patch((d) => (d.objective = e.target.value))}
            />
          </label>
          </div>
        </div>
        <div className="pt-seats">
          {seatMeta.map(({ slot, label, row }, i) => {
            const bad = row !== null && checks[row]?.issues.length > 0;
            // while comparing, the two compared seats glow — not a stale selection
            const active = table.compare ? row !== null && table.compare.includes(row) : sel === i;
            return (
              <button
                key={slot}
                type="button"
                className={`pt-seat ${SEAT_POS[slot]}${active ? " pt-seat-on" : ""}${slot !== "ask" && row === null ? " pt-seat-empty" : ""}${bad ? " pt-seat-bad" : ""}`}
                aria-pressed={active}
                aria-label={slot === "ask" ? "Our ask — rehearse" : row === null ? `${label} — empty seat` : `${label}, source ${sourceFolio(row)}${bad ? ", needs review" : ""}`}
                onClick={() => pick(slot, i)}
              >
                {slot === "ask" ? (
                  <span className="pt-seat-label">Our ask <span className="pt-seat-arrow" aria-hidden="true">→</span></span>
                ) : (
                  <>
                    {row === null ? (
                      <span className="pt-folio pt-folio-empty" aria-hidden="true">–</span>
                    ) : (
                      <span className="pt-folio" aria-hidden="true">{sourceFolio(row)}</span>
                    )}
                    <span className="pt-seat-label">{label}</span>
                  </>
                )}
                {bad ? (
                  <span className="pt-flag">Needs review</span>
                ) : slot !== "ask" && row === null ? (
                  <span className="pt-seat-sub">Empty</span>
                ) : null}
              </button>
            );
          })}
        </div>
        <CompareArc seats={table.seats} />
      </div>
      <div className="pt-hero-foot">
        {pair && !table.compare && !table.rehearsing ? (
          <button
            type="button"
            className="lb-btn lb-primary"
            disabled={!ready?.ok}
            title={ready && !ready.ok ? ready.reason : undefined}
            onClick={compare}
          >
            Compare perspectives →
          </button>
        ) : null}
        {ready && !ready.ok && pair && !checks[pair[0]]?.issues.length && !table.compare ? <p className="lb-note" role="status">{ready.reason}</p> : null}
        {!table.rehearsing && !table.compare ? (
          <button type="button" className="lb-quiet" onClick={() => setTable((t) => ({ ...t, rehearsing: true, sel: 3 }))}>
            Rehearse the ask →
          </button>
        ) : null}
      </div>
    </section>
  );
}

// ── SourceMoment — the annotated clipping beside the table ────────────────

function MomentView({ index }: { index: number }) {
  const { m, checks, table, setLens, goStage } = useTable();
  const keepSource = useKeepSource();
  const row = m.evidence[index];
  if (!row) return <section className="pt-moment"><p className="lb-note">No source on this seat.</p></section>;
  const c = checks[index];
  const bad = c?.issues.length > 0;
  const seat = SEAT_SLOTS[table.sel] as SeatSlot;
  const stamp = captionStamp(row);
  const safe = safeUrlKey(row.url);
  const plan = validPlan(m);
  const seatName = seat !== "ask" && !row.seat && plan && table.planSource === "suggested"
    ? index === plan.left
      ? "Source A"
      : index === plan.right
        ? "Source B"
        : seatLabels(m.kind)[seat as SeatId]
    : seat !== "ask" ? seatLabels(m.kind)[seat as SeatId] : "Source";
  return (
    <section key={index} className={`pt-moment${bad ? " lb-flagged" : ""}`} aria-label={`${seat} source`}>
      <p className="lb-clip-kicker">
        <span className="pt-folio pt-folio-ink" aria-hidden="true">{sourceFolio(index)}</span>{" "}
        {seatName} · {seatTag(row)}
      </p>
      {row.claim.trim() && row.claim.trim() !== row.quote.trim() ? (
        <h3 className="lb-clip-claim">{row.claim}</h3>
      ) : null}
      <PullQuote row={row} />
      {bad ? (
        <p className="lb-flag dkobj-flagwrap" role="note">
          <ReviewPencil /> Needs review: {c.issues.join("; ")}{" "}
          <button type="button" className="lb-quiet" onClick={() => { setLens(index); goStage("brief"); }}>Fix under Brief →</button>
          <PencilUnderline />
        </p>
      ) : null}
      <p className="lb-clip-meta">
        {row.origin === "sample" && stamp
          ? `Fictional caption · ${stamp}`
          : safe
            ? <a href={row.url} target="_blank" rel="noreferrer">{hostOf(row.url)}{stamp ? ` · ${stamp}` : ""}</a>
            : hostOf(row.url)}
        {row.published ? ` · ${row.published}` : ""} · {c?.freshness ?? "undated"}
      </p>
      {m.livingExample && row.origin === "sample" && row.startMs !== undefined ? (
        <details className="pt-connected">
          <summary>Explore moments{stamp ? ` · ${stamp}` : ""}</summary>
          <div className="pt-connected-body">
            <p className="lb-note" role="note">Simulated example — not a real video, not from Monid.</p>
            <CaptionTimeline segments={sampleSegments(row)} start={1} />
          </div>
        </details>
      ) : null}
      {seat !== "ask" ? (
        <details className="pt-changesrc">
          <summary>Change source</summary>
          <EvidenceSelect seat={seat as SeatId} value={index} />
          <div className="lb-row">
            <button
              type="button"
              className="lb-quiet"
              onClick={() => {
                setLens(index);
                goStage("brief");
              }}
            >
              Edit source under Brief →
            </button>
          </div>
        </details>
      ) : null}
      {seat !== "ask" ? <ConnectedSource key={seat} seat={seat} onKeep={keepSource} /> : null}
    </section>
  );
}

/** Persist a looked-up public source as a new evidence row on the seat it
 *  was fetched for, then select it. If the same source URL is already on
 *  the record, that row takes the seat instead of duplicating. */
function useKeepSource() {
  const { m, patch, setTable } = useTable();
  return (seat: SeatId, row: EvidenceRow) => {
    const key = safeUrlKey(row.url);
    const existing = key ? m.evidence.findIndex((r) => safeUrlKey(r.url) === key) : -1;
    const evidence =
      existing >= 0
        ? assignSeat(m, seat, existing)
        : assignSeat({ evidence: [...m.evidence, { ...row }] }, seat, m.evidence.length);
    patch((d) => {
      d.evidence = evidence;
      delete d.tablePlan;
    });
    const seats = initialTable({ ...m, evidence, tablePlan: undefined }).seats;
    setTable((t) => ({
      ...t,
      seats,
      sel: SEAT_SLOTS.indexOf(seat),
      compare: null,
      question: "",
      questionPinned: false,
      branch: null,
      planSource: "local",
    }));
  };
}

// ── CompareSources — two clippings, one editable question ─────────────────

function ClipCard({ index, tag }: { index: number; tag: string }) {
  const { m, checks } = useTable();
  const row = m.evidence[index];
  const c = checks[index];
  if (!row) return null;
  const stamp = captionStamp(row);
  const seat = row.seat ? seatLabels(m.kind)[row.seat] : tag;
  return (
    <figure className="pt-clip">
      <figcaption className="lb-clip-kicker">
        <span className="pt-folio pt-folio-ink" aria-hidden="true">{sourceFolio(index)}</span>{" "}
        {seat} · {seatTag(row)}
      </figcaption>
      <PullQuote row={row} />
      <p className="lb-clip-meta">
        {row.origin === "sample" && stamp
          ? `Fictional caption · ${stamp}`
          : safeUrlKey(row.url)
            ? <a href={row.url} target="_blank" rel="noreferrer">{hostOf(row.url)}{stamp ? ` · ${stamp}` : ""}</a>
            : hostOf(row.url)}
        {row.published ? ` · ${row.published}` : ""}
        {c?.issues.length ? <> · <ReviewPencil /> needs review</> : ""}
      </p>
    </figure>
  );
}

function CompareView({ a, b }: { a: number; b: number }) {
  const { m, table, setTable, patch, setLens, goStage, checks, markPinned } = useTable();
  const panel = useRef<HTMLElement>(null);
  // on a phone the compare panel opens below the fold — bring it into view
  // once, without stealing focus from any field
  useEffect(() => {
    if (window.matchMedia("(max-width: 760px)").matches) panel.current?.scrollIntoView({ block: "start" });
  }, []);
  const ready = compareReady(m, a, b);
  // other seat-assigned rows A could compare against — compact selector
  const alternates = [table.seats.statement, table.seats.experience, table.seats.technical]
    .filter((x): x is number => x !== null && x !== a);
  const swap = () =>
    setTable((t) => ({
      ...t,
      compare: [b, a],
      // same pair, different sides — keep whatever text was typed
      questionPinned: false,
    }));
  const dismiss = () => setTable((t) => ({ ...t, compare: null }));
  const pinRehearse = () => {
    const next = pinCompareQuestion(m, a, b, table.question);
    if (next === m && !m.questions.some((q) => q.text.trim() === table.question.trim())) return;
    patch((d) => {
      d.questions = next.questions;
      d.agenda = next.agenda;
    });
    markPinned(next.agenda.findIndex((item) => item.text === table.question.trim()));
    setTable((t) => ({ ...t, questionPinned: true, rehearsing: true, sel: 3 }));
    window.scrollTo({ top: 0 });
  };
  return (
    <section ref={panel} className="pt-compare" aria-label="Compare sources">
      <div className="pt-compare-cols">
        <ClipCard index={a} tag="Source A" />
        <ClipCard index={b} tag="Source B" />
      </div>
      {alternates.length > 1 ? (
        <label className="pt-comparewith">
          <span>Compare with</span>
          <select
            className="lb-in"
            value={b}
            aria-label="Compare source A with"
            onChange={(e) => {
              const idx = Number(e.target.value);
              setTable((t) => ({
                ...t,
                compare: [a, idx],
                question: compareQuestion(m, a, idx, t),
                questionPinned: false,
                branch: isPlanPair(m, t, a, idx) ? t.branch : null,
              }));
            }}
          >
            {alternates.map((i) => (
              <option key={i} value={i}>
                Source {i + 1} — {(m.evidence[i]?.claim || "(no claim)").slice(0, 48)}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {ready.ok ? (
        <p className="pt-tension" role="note">Different contexts? Check both sources before drawing a conclusion.</p>
      ) : (
        <p className="lb-flag" role="note">{ready.reason} <button type="button" className="lb-quiet" onClick={() => { setLens(checks[a]?.issues.length ? a : b); goStage("brief"); }}>Edit under Brief →</button></p>
      )}
      <label className="lb-field pt-askfield">
        <span>Ask in the meeting</span>
        <textarea
          className="lb-in"
          rows={2}
          value={table.question}
          aria-label="Comparison question"
          onChange={(e) => setTable((t) => ({ ...t, question: e.target.value, questionPinned: false }))}
        />
      </label>
      <div className="lb-row">
        <button type="button" className="lb-btn lb-primary" disabled={!ready.ok || !table.question.trim()} onClick={pinRehearse}>
          Pin question &amp; rehearse
        </button>
        <button type="button" className="lb-quiet" onClick={swap}>Swap sources</button>
        <button type="button" className="lb-quiet" onClick={dismiss}>← Back to the table</button>
      </div>
    </section>
  );
}

// ── ConversationFork — the illustrated branching diagram ──────────────────

const BRANCHES: { id: ForkBranch; label: string; hint: string }[] = [
  { id: "interested", label: "Interested", hint: "scope a pilot" },
  { id: "expensive", label: "Too expensive", hint: "reduce cost" },
  { id: "notready", label: "Not ready", hint: "surface a blocker" },
];

function ForkView() {
  const { m, table, setTable, goStage } = useTable();
  const q = table.question.trim() || m.objective.trim() || "What would make this a yes?";
  return (
    <section className="pt-fork" aria-label="Rehearse responses">
      <p className="lb-clip-kicker">Rehearse · hypothetical responses</p>
      {table.questionPinned ? (
        <PinnedNote>
          <span role="status">Pinned to agenda</span> — “{q}”{" "}
          <button type="button" className="lb-quiet" onClick={() => goStage("plan")}>View agenda →</button>
        </PinnedNote>
      ) : (
        <p className="pt-fork-q">{q}</p>
      )}
      <svg className="pt-fork-art" viewBox="0 0 300 48" preserveAspectRatio="none" aria-hidden="true">
        <path d="M150 0V12Q150 22 135 22H65Q50 22 50 38V48" fill="none" stroke={table.branch === "interested" ? "#235742" : "#8a744a"} strokeWidth="1.6" strokeLinecap="round" />
        <path d="M150 0V48" fill="none" stroke={table.branch === "expensive" ? "#235742" : "#8a744a"} strokeWidth="1.6" strokeLinecap="round" />
        <path d="M150 12Q150 22 165 22H235Q250 22 250 38V48" fill="none" stroke={table.branch === "notready" ? "#235742" : "#8a744a"} strokeWidth="1.6" strokeLinecap="round" />
      </svg>
      <div className="pt-branches" role="group" aria-label="Hypothetical responses">
        {BRANCHES.map((br) => (
          <button
            key={br.id}
            type="button"
            className={`pt-branch${table.branch === br.id ? " pt-branch-on" : ""}`}
            aria-pressed={table.branch === br.id}
            onClick={() => setTable((t) => ({ ...t, branch: br.id, committed: false }))}
          >
            <span className="pt-branch-label">{br.label}</span>
            <span className="pt-branch-hint">{br.hint}</span>
          </button>
        ))}
      </div>
      <p className="lb-note">Exploring a response won’t change the meeting.</p>
      <div className="lb-row">
        <button
          type="button"
          className="lb-quiet"
          onClick={() => setTable((t) => ({ ...t, rehearsing: false, compare: null, sel: 0 }))}
        >
          ← Back to the table
        </button>
      </div>
      {table.branch ? <DealSlip /> : null}
    </section>
  );
}

/** Carbon-copy preview of what a commit would write — never a record itself. */
function DealSlip() {
  const { table } = useTable();
  const check = commitCheck({ ...table });
  const required = validPilot(table.pilot) ? pilotHours(table.pilot) : 0;
  const cost = required * table.budget.rate;
  const overBudget = table.branch === "expensive" && cost > table.budget.ceiling;
  let title = "If we shake on it…";
  let line: string;
  if (table.branch === "notready") {
    title = "Next move";
    line = table.blocker.trim() || "Name the blocker";
  } else if (table.branch === "expensive") {
    line = `${table.pilot.teams} team${table.pilot.teams === 1 ? "" : "s"} · ${required}h · $${cost.toLocaleString()}`;
    const warns = [required > table.pilot.capacity ? "over capacity" : "", overBudget ? "over the ceiling" : ""].filter(Boolean);
    if (warns.length) line += ` — ${warns.join(" and ")}`;
  } else {
    line = `${table.pilot.teams} team${table.pilot.teams === 1 ? "" : "s"} · ${required}h of ${table.pilot.capacity}h${required > table.pilot.capacity ? " — over capacity" : ""}`;
  }
  if (check.ok && check.action?.text) line = check.action.text;
  return (
    <aside className="pt-slip" aria-label="Commitment preview">
      <span className="pt-slip-stamp">{table.committed ? "RECORDED" : "DRAFT"}</span>
      <p className="pt-slip-head">{table.committed ? "On the record" : title}</p>
      <p className="pt-slip-line">{line}</p>
      <p className="pt-slip-owner">{table.owner.trim() || "Owner needed"}{table.due ? ` · due ${table.due}` : ""}</p>

    </aside>
  );
}

// ── feasibility instruments — reactive $ variables, local math ─────────────

function CommitBox({ tool }: { tool: "scope" | "budget" | "blocker" }) {
  const { m, table, setTable, patch, goStage, onRecorded } = useTable();
  const c = commitCheck({ ...table });
  const commit = () => {
    const next = commitOutcome(m, table);
    if (!next) return;
    patch((d) => {
      d.decisions = next.decisions;
      d.actions = next.actions;
    });
    setTable((t) => ({ ...t, committed: true }));
    goStage("followup");
    onRecorded(tool === "blocker" ? "blocker" : "agreement");
    if (window.matchMedia("(max-width: 760px)").matches) window.scrollTo({ top: 0 });
  };
  return (
    <div className="pt-commit">
      <div className="pt-commit-grid">
        <label className="lb-field">
          <span>Owner</span>
          <input
            className="lb-in"
            value={table.owner}
            placeholder="Owner name"
            aria-label="Owner"
            disabled={table.committed}
            onChange={(e) => setTable((t) => ({ ...t, owner: e.target.value }))}
          />
        </label>
        <label className="lb-field">
          <span>Due (optional)</span>
          <input
            className="lb-in lb-due"
            type="date"
            value={table.due}
            aria-label="Due date (optional)"
            disabled={table.committed}
            onChange={(e) => setTable((t) => ({ ...t, due: e.target.value }))}
          />
        </label>
        <button
          type="button"
          className="lb-btn lb-primary pt-commit-cta"
          disabled={!c.ok}
          title={!c.ok ? c.reason : undefined}
          onClick={commit}
        >
          {tool === "blocker" ? "Assign blocker" : "Record agreement"}
        </button>
      </div>
      {table.committed ? (
        <p className="lb-applied" role="status">Recorded — see the follow-up.</p>
      ) : !c.ok ? (
        <p className="lb-note" role="status">{c.reason}</p>
      ) : null}
    </div>
  );
}

function Slider({ label, min, max, step, value, onChange, format }: {
  label: string;
  min: number;
  max: number;
  step?: number;
  value: number;
  onChange(v: number): void;
  format?: (v: number) => string;
}) {
  return (
    <label className="pt-slider">
      <span className="pt-slider-head">
        <span>{label}</span>
        <output>{format ? format(value) : value}</output>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} aria-label={label} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

/** Horizontal annotated time ruler — required vs capacity on one shared
 *  scale, with a rust overage segment past the capacity mark. */
function TimeRuler({ required, capacity }: { required: number; capacity: number }) {
  const scale = Math.max(required, capacity, 1);
  const pct = (hours: number) => `${(hours / scale) * 100}%`;
  const status =
    required > capacity
      ? `${required - capacity}h short`
      : required === capacity
        ? "At capacity"
        : `${capacity - required}h free`;
  return (
    <div className="pt-ruler">
      <p className="pt-ruler-read" aria-live="polite" aria-atomic="true">
        <strong>{required}h</strong> <span>of {capacity}h available</span>
        <span className={`pt-ruler-status${required > capacity ? " pt-ruler-short" : required === capacity ? "" : " pt-ruler-free"}`}>
          {status}
        </span>
      </p>
      <div className="pt-ruler-track" aria-hidden="true">
        <div className="pt-ruler-base" style={{ width: pct(Math.min(required, capacity)) }} />
        {required > capacity ? <div className="pt-ruler-over" style={{ width: pct(required - capacity) }} /> : null}
        <div className="pt-ruler-cap" style={{ left: pct(capacity) }} />
      </div>
    </div>
  );
}

/** One instrument for both branches — `tool: "scope"` shows the four scope
 *  sliders; `tool: "budget"` adds rate and ceiling and the cost readout.
 *  Displayed hours and the commit check both derive from `cur`, which is
 *  read from the same reactive fields the sliders write. */
function PilotView(props: {
  tool: "scope" | "budget";
  teams: StateField<number>;
  setup: StateField<number>;
  support: StateField<number>;
  capacity: StateField<number>;
  rate?: StateField<number>;
  budget?: StateField<number>;
}) {
  const { table, setTable } = useTable();
  const isBudget = props.tool === "budget";
  const teams = useStateField("teams", props.teams);
  const setup = useStateField("setup", props.setup);
  const support = useStateField("support", props.support);
  const capacity = useStateField("capacity", props.capacity);
  const rate = useStateField("rate", props.rate ?? 0);
  const budget = useStateField("budget", props.budget ?? 0);
  const read = (v: unknown, fb: number) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : fb);
  const cur = {
    teams: read(teams.value, table.pilot.teams),
    setup: read(setup.value, table.pilot.setup),
    support: read(support.value, table.pilot.support),
    capacity: read(capacity.value, table.pilot.capacity),
    rate: read(rate.value, table.budget.rate),
    ceiling: read(budget.value, table.budget.ceiling),
  };
  const setP = (key: "teams" | "setup" | "support" | "capacity") => (v: number) => {
    ({ teams, setup, support, capacity })[key].setValue(v);
    setTable((t) => ({ ...t, pilot: { ...t.pilot, [key]: v }, committed: false }));
  };
  const setB = (key: "rate" | "ceiling") => (v: number) => {
    (key === "rate" ? rate : budget).setValue(v);
    setTable((t) => ({ ...t, budget: { ...t.budget, [key]: v }, committed: false }));
  };
  const required = validPilot(cur) ? pilotHours(cur) : 0;
  const cost = required * cur.rate;
  return (
    <section className="pt-lab" aria-label={isBudget ? "Reduce the cost" : "Scope a pilot"}>
      <h3 className="lb-h">{isBudget ? "What would it cost?" : "Would a pilot fit?"}</h3>
      <p className="lb-note">
        Assumptions: {PILOT.weeks} working weeks; setup once per team; support weekly per team.
        {isBudget ? " Cost = required hours × hourly rate." : ""}
      </p>
      <div className="pt-lab-grid">
        <TimeRuler required={required} capacity={cur.capacity} />
        <div className="pt-sliders">
          <Slider label="Teams" min={PILOT.teams[0]} max={PILOT.teams[1]} value={cur.teams} onChange={setP("teams")} />
          <Slider label="Setup hours per team" min={PILOT.setup[0]} max={PILOT.setup[1]} value={cur.setup} onChange={setP("setup")} format={(v) => `${v}h`} />
          <Slider label="Weekly support per team" min={PILOT.support[0]} max={PILOT.support[1]} value={cur.support} onChange={setP("support")} format={(v) => `${v}h`} />
          <Slider label="Available capacity" min={PILOT.capacity[0]} max={PILOT.capacity[1]} value={cur.capacity} onChange={setP("capacity")} format={(v) => `${v}h`} />
          {isBudget ? (
            <>
              <Slider label="Hourly rate" min={BUDGET.rate[0]} max={BUDGET.rate[1]} value={cur.rate} onChange={setB("rate")} format={(v) => `$${v}/h`} />
              <Slider label="Budget ceiling" min={BUDGET.ceiling[0]} max={BUDGET.ceiling[1]} step={100} value={cur.ceiling} onChange={setB("ceiling")} format={(v) => `$${v.toLocaleString()}`} />
            </>
          ) : null}
        </div>
        {isBudget ? (
          <p className={`pt-cost${cost > cur.ceiling ? " pt-cost-over" : ""}`} role="status">
            ≈ ${cost.toLocaleString()} of ${cur.ceiling.toLocaleString()}
            {cost > cur.ceiling ? " — over the ceiling" : ""}
          </p>
        ) : null}
      </div>
      <CommitBox tool={props.tool} />
    </section>
  );
}

function BlockerView() {
  const { table, setTable } = useTable();
  return (
    <section className="pt-lab" aria-label="Surface the blocker">
      <h3 className="lb-h">What is in the way?</h3>
      <label className="lb-field">
        <span>Dependency or blocker</span>
        <textarea
          className="lb-in"
          rows={3}
          value={table.blocker}
          placeholder="e.g. Legal approval for the custom connector"
          aria-label="Dependency or blocker"
          disabled={table.committed}
          onChange={(e) => setTable((t) => ({ ...t, blocker: e.target.value, committed: false }))}
        />
      </label>
      <CommitBox tool="blocker" />
    </section>
  );
}

function EmptySeatView({ seat }: { seat: number }) {
  const { m } = useTable();
  const addSource = useAddSource();
  const keepSource = useKeepSource();
  const slot = SEAT_SLOTS[seat] as SeatSlot | undefined;
  if (!slot || slot === "ask") return <section className="pt-moment"><p className="lb-note">Select a seat.</p></section>;
  const labels = seatLabels(m.kind);
  return (
    <section className="pt-moment pt-empty" aria-label={`${labels[slot]} — empty seat`}>
      <p className="lb-clip-kicker">{labels[slot]}</p>
      <h3 className="lb-clip-claim">An empty seat</h3>
      <button type="button" className="lb-quiet pt-invite" onClick={addSource} aria-label="Invite a source — add under Brief">
        <EmptyChair /><span>Invite a source →</span>
      </button>
      {m.evidence.length ? (
        <>
          <p className="lb-note">Choose a clipping, or add one of your own.</p>
          <EvidenceSelect seat={slot} value={null} />
        </>
      ) : (
        <p className="lb-note">Add a link and an excerpt to give this seat a voice.</p>
      )}
      <ConnectedSource key={slot} seat={slot} onKeep={keepSource} />
    </section>
  );
}


// ── desk tray & mascot — local utilities, outside the Lang program ─────────

/** A little brass ring door-knocker that keeps an eye on the next step. */
export function Knocker({ size = 70, mood = "curious" }: { size?: number; mood?: "curious" | "concerned" | "pleased" }) {
  return (
    <svg className="knock" width={size} height={Math.round(size * 1.15)} viewBox="0 0 70 80" aria-hidden="true">
      <ellipse cx="35" cy="76" rx="20" ry="3" fill="#1d211d" opacity=".25" />
      <path d="M20 12q15-8 30 0l4 34q2 12-6 16H22q-8-4-6-16z" fill="#b8860b" stroke="#3a2c14" strokeWidth="3" strokeLinejoin="round" />
      <path d="M23 15q12-6 24 0l3 30q1 9-5 12H25q-6-3-5-12z" fill="#d4a437" />
      <circle cx="25" cy="18" r="3" fill="#8a6420" stroke="#3a2c14" strokeWidth="2" />
      <circle cx="45" cy="18" r="3" fill="#8a6420" stroke="#3a2c14" strokeWidth="2" />
      {mood === "concerned" ? (
        <>
          <path d="M24 25q4 2 8 0" fill="none" stroke="#3a2c14" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M40 25q5 2 8 0" fill="none" stroke="#3a2c14" strokeWidth="2.5" strokeLinecap="round" />
        </>
      ) : mood === "pleased" ? (
        <>
          <path d="M24 28q4-5 8-2" fill="none" stroke="#3a2c14" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M40 26q5-5 8-1" fill="none" stroke="#3a2c14" strokeWidth="2.5" strokeLinecap="round" />
        </>
      ) : (
        <>
          <path d="M24 27q4-4 8-1" fill="none" stroke="#3a2c14" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M40 25q5-3 8 1" fill="none" stroke="#3a2c14" strokeWidth="2.5" strokeLinecap="round" />
        </>
      )}
      <circle cx="29" cy="33" r="4.2" fill="#fff9e8" stroke="#3a2c14" strokeWidth="2" />
      <circle cx="45" cy="31" r="4.2" fill="#fff9e8" stroke="#3a2c14" strokeWidth="2" />
      <circle cx={mood === "concerned" ? 29.5 : 31} cy={mood === "concerned" ? 34.5 : 33.5} r="1.8" fill="#1d211d" />
      <circle cx={mood === "concerned" ? 45.5 : 47} cy={mood === "concerned" ? 32.5 : 31.5} r="1.8" fill="#1d211d" />
      <g className="knock-ring">
        <path d="M35 40q-13 0-13 13t13 13 13-13-13-13z" fill="none" stroke="#3a2c14" strokeWidth="4" />
        <path d="M35 43q-10 0-10 10t10 10 10-10-10-10z" fill="none" stroke="#e6b94e" strokeWidth="3" />
        <circle cx="35" cy="40" r="4" fill="#8a6420" stroke="#3a2c14" strokeWidth="2" />
      </g>
    </svg>
  );
}

/** Cross-desk row of evidence clippings — seat, inspect or add from here. */
function useAddSource() {
  const { goStage } = useTable();
  return () => {
    goStage("brief");
    requestAnimationFrame(() => {
      const d = document.querySelector<HTMLDetailsElement>(".lb-addsrc-form");
      if (d && !d.open) d.open = true;
      d?.querySelector<HTMLElement>("input,textarea")?.focus();
    });
  };
}

export function DeskTray() {
  const { m, table, setTable, checks } = useTable();
  const slot = SEAT_SLOTS[table.sel];
  const target: SeatId = slot && slot !== "ask" ? (slot as SeatId) : "statement";
  const assign = useSeatAssignment(target);
  const addSource = useAddSource();
  const labels = seatLabels(m.kind);
  const PLAN_NAMES: Record<SeatId, string> = { statement: "Source A", experience: "Source B", technical: "Source C" };
  const seatOf = (i: number) => (["statement", "experience", "technical"] as const).find((s) => table.seats[s] === i);
  const seatName = (i: number, s?: SeatId) => (m.evidence[i]?.seat && s ? labels[s] : s ? PLAN_NAMES[s] : null);
  const allSeated = m.evidence.length > 0 && m.evidence.every((_, i) => seatOf(i));
  const selectedIndex = table.seats[target];
  const selectedIssue = selectedIndex !== null && !!checks[selectedIndex]?.issues.length;
  const mood = selectedIssue ? "concerned" : table.committed ? "pleased" : "curious";
  const scrollToMoment = () =>
    requestAnimationFrame(() => document.querySelector(".lb .pt-moment")?.scrollIntoView({ block: "nearest" }));
  return (
    <section className="pt-tray" aria-label="The paper trail">
      <header className="pt-tray-head">
        <Knocker size={58} mood={mood} />
        <div className="pt-tray-lead">
          <p className="lb-clip-kicker">The paper trail</p>
          <p className="pt-tray-line">
            {m.evidence.length
              ? selectedIssue
                ? "Check the marked source before comparing."
                : allSeated
                  ? "Choose a source to inspect."
                  : <>View a seat or replace <em>{labels[target]}</em> with a loose clipping.</>
              : "Who’s missing from the table?"}

          </p>
        </div>
        <button type="button" className="lb-quiet pt-tray-add" onClick={addSource} aria-label="Add a source under Brief">
          + Add source
        </button>
      </header>
      {m.importNotice && m.evidence.length > 0 ? (
        <IncomingNote label="Imported research · check against the originals" />
      ) : null}
      {m.evidence.length ? (
        <div className="pt-rack" role="group" aria-label="Evidence clippings">
          {m.evidence.map((row, i) => {
            const s = seatOf(i);
            const name = seatName(i, s);
            const selected = table.seats[target] === i;
            const flagged = checks[i]?.issues.length > 0;
            const action = s ? `View seat — ${name}` : `+ Seat at ${labels[target]}`;
            return (
              <button
                key={i}
                type="button"
                className={`pt-slipcard${i % 2 ? " pt-tilt-b" : " pt-tilt-a"}`}
                aria-pressed={selected}
                title={`${action} — ${row.claim}`}
                aria-label={`${action} — source ${sourceFolio(i)}: ${row.claim}`}
                onClick={() => {
                  if (s) {
                    if (!selected) setTable((t) => ({ ...t, sel: SEAT_SLOTS.indexOf(s) }));
                  } else {
                    assign(i);
                  }
                  scrollToMoment();
                }}
              >
                <span className="pt-slipcard-folio">{sourceFolio(i)}</span>
                <span className="pt-slipcard-seat">{name ?? "+ Seat here"}</span>
                <span className="pt-slipcard-claim">{row.claim || "(no claim)"}</span>
                {flagged ? <span className="pt-slipcard-flag">Needs review</span> : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </section>
  );
}

// ── OpenUI component definitions ───────────────────────────────────────────

export const PerspectiveTableC = defineComponent({
  name: "PerspectiveTable",
  description: "Illustrated meeting table with selectable evidence seats",
  props: z.object({ seat: z.number().int().min(-1).max(3) }),
  component: function PerspectiveTable({ props }) {
    return <TableHeroView sel={props.seat} />;
  },
});
export const SourceMomentC = defineComponent({
  name: "SourceMoment",
  description: "Inspect the source on the selected seat",
  props: z.object({ index: z.number().int().nonnegative() }),
  component: function SourceMoment({ props }) {
    return <MomentView index={props.index} />;
  },
});
export const CompareSourcesC = defineComponent({
  name: "CompareSources",
  description: "Two cited excerpts side by side with an editable question",
  props: z.object({ a: z.number().int().nonnegative(), b: z.number().int().nonnegative() }),
  component: function CompareSources({ props }) {
    return <CompareView a={props.a} b={props.b} />;
  },
});
export const ConversationForkC = defineComponent({
  name: "ConversationFork",
  description: "Hypothetical responses branching from the question",
  props: z.object({}),
  component: function ConversationFork() {
    return <ForkView />;
  },
});
export const PilotLabC = defineComponent({
  name: "PilotLab",
  description: "Feasibility instrument — teams, setup, support and capacity",
  props: z.object({
    teams: reactive(z.number()),
    setup: reactive(z.number()),
    support: reactive(z.number()),
    capacity: reactive(z.number()),
  }),
  component: function PilotLab({ props }) {
    return <PilotView tool="scope" teams={props.teams} setup={props.setup} support={props.support} capacity={props.capacity} />;
  },
});
export const BudgetLabC = defineComponent({
  name: "BudgetLab",
  description: "Cost instrument — scope plus hourly rate and ceiling",
  props: z.object({
    teams: reactive(z.number()),
    setup: reactive(z.number()),
    support: reactive(z.number()),
    capacity: reactive(z.number()),
    rate: reactive(z.number()),
    budget: reactive(z.number()),
  }),
  component: function BudgetLab({ props }) {
    return (
      <PilotView
        tool="budget"
        teams={props.teams}
        setup={props.setup}
        support={props.support}
        capacity={props.capacity}
        rate={props.rate}
        budget={props.budget}
      />
    );
  },
});
export const BlockerPlanC = defineComponent({
  name: "BlockerPlan",
  description: "Name the dependency and assign its owner",
  props: z.object({}),
  component: function BlockerPlan() {
    return <BlockerView />;
  },
});
export const EmptySeatC = defineComponent({
  name: "EmptySeat",
  description: "Affordance for a seat with no evidence yet",
  props: z.object({ seat: z.number().int().min(0).max(3) }),
  component: function EmptySeat({ props }) {
    return <EmptySeatView seat={props.seat} />;
  },
});

export const TABLE_PANELS = [
  PerspectiveTableC,
  SourceMomentC,
  CompareSourcesC,
  ConversationForkC,
  PilotLabC,
  BudgetLabC,
  BlockerPlanC,
  EmptySeatC,
] as const;

export { TableArt };
