"use client";

/* Illustrated desk objects for the living brief — original SVG, etched ivory,
 * oxblood wax, burnished brass and bottle green. All animation is CSS-only and
 * gated behind prefers-reduced-motion. */

import type { ReactNode } from "react";
import "./desk-objects.css";

const INK = "#3a2c14";
const BRASS = "#b8860b";
const BRASS_HI = "#e6b94e";
const GREEN = "#235742";
const GREEN_DK = "#122b20";
const IVORY = "#fff9e8";
const OX = "#983e2c";

/* ── 1. Front door scene: frame + hinged leaf, knocker slotted by caller ── */

export function DoorScene({ children }: { children?: ReactNode }) {
  return (
    <svg className="dkobj-door" viewBox="0 0 300 220" aria-hidden="true">
      {/* architraves */}
      <rect x="18" y="6" width="264" height="208" rx="4" fill={IVORY} stroke={INK} strokeWidth="2.5" />
      <rect x="30" y="16" width="240" height="196" rx="3" fill="#f2e8d0" stroke={INK} strokeWidth="1.5" />
      {/* fanlight */}
      <path d="M96 44a54 26 0 0 1 108 0z" fill="#e8e2d0" stroke={INK} strokeWidth="2" />
      <path d="M104 42a46 20 0 0 1 92 0M150 20v22M122 26l8 16M178 26l-8 16" fill="none" stroke={INK} strokeWidth="1.2" />
      {/* wall sconce */}
      <g transform="translate(52 70)">
        <path d="M0 0h10M5 0v14" stroke={BRASS} strokeWidth="2.5" />
        <circle cx="5" cy="-4" r="5" fill={BRASS_HI} stroke={INK} strokeWidth="1.5" />
        <path d="M2 -14q3-6 6 0" fill="none" stroke={INK} strokeWidth="1.5" />
      </g>
      {/* threshold shadow */}
      <ellipse cx="150" cy="212" rx="120" ry="6" fill={INK} opacity=".3" />
      {/* interior — painted first so the leaf covers it until it swings */}
      <g className="dkobj-door-inside">
        <rect x="80" y="56" width="140" height="150" fill={GREEN_DK} />
        <path d="M90 200q30-60 60-60t60 60" fill="#2f6b50" opacity=".8" />
        <rect x="130" y="100" width="40" height="60" rx="2" fill={IVORY} opacity=".9" transform="rotate(-3 150 130)" />
      </g>
      {/* hinged leaf — swings ajar on hover/focus via CSS */}
      <g className="dkobj-door-leaf">
        <rect x="76" y="52" width="148" height="158" rx="2" fill={GREEN} stroke={INK} strokeWidth="2.5" />
        {/* bevel + top moulding */}
        <rect x="78" y="54" width="144" height="4" fill="#3d7a5c" opacity=".9" />
        <rect x="76" y="52" width="148" height="6" rx="2" fill="#2f6b50" stroke={INK} strokeWidth="1" />
        <rect x="88" y="64" width="56" height="60" rx="3" fill={GREEN_DK} stroke={INK} strokeWidth="1.6" />
        <rect x="156" y="64" width="56" height="60" rx="3" fill={GREEN_DK} stroke={INK} strokeWidth="1.6" />
        <rect x="88" y="134" width="56" height="62" rx="3" fill={GREEN_DK} stroke={INK} strokeWidth="1.6" />
        <rect x="156" y="134" width="56" height="62" rx="3" fill={GREEN_DK} stroke={INK} strokeWidth="1.6" />
        {/* number plate */}
        <rect x="120" y="60" width="60" height="20" rx="10" fill={BRASS} stroke={INK} strokeWidth="1.8" />
        <text x="150" y="74" textAnchor="middle" fontSize="12" fontFamily="Georgia,serif" fill={IVORY}>D</text>
        {/* door knob on the free edge */}
        <circle cx="204" cy="133" r="6" fill={BRASS_HI} stroke={INK} strokeWidth="1.8" />
        {/* letter slot */}
        <rect x="106" y="186" width="88" height="12" rx="6" fill={BRASS} stroke={INK} strokeWidth="1.8" />
        <rect x="112" y="189" width="76" height="6" rx="3" fill={INK} />
        {/* knocker nested inside the leaf — plain svg, no foreignObject */}
        <svg x="119" y="79" width="62" height="74" viewBox="0 0 86 99">{children}</svg>
      </g>
      {/* potted olive */}
      <g transform="translate(236 150)">
        <path d="M0 40h34l-5 22H5z" fill={OX} stroke={INK} strokeWidth="1.8" />
        <path d="M17 40V8" stroke={INK} strokeWidth="2" />
        <path d="M17 14q-12-14-20-4M17 8q10-16 20-8M17 22q-14-4-18 6M17 18q14-6 20 4" fill="none" stroke={GREEN} strokeWidth="3" strokeLinecap="round" />
      </g>
    </svg>
  );
}

/* ── 2. Arrival: swinging leaf (new) or dossier cover (existing) ────────── */

export function DeskArrival({ existing, subject, children }: {
  existing: boolean;
  subject: string;
  children?: ReactNode;
}) {
  return (
    <div className={`dkobj-arrival${existing ? " dkobj-arrival-file" : ""}`} aria-hidden="true">
      {existing ? (
        <div className="dkobj-dossier">
          <div className="dkobj-dossier-back" />
          <div className="dkobj-dossier-cover">
            <span className="dkobj-dossier-tab">{subject || "Untitled"}</span>
            <span className="dkobj-dossier-rule" />
            <span className="dkobj-dossier-pin" />
          </div>
        </div>
      ) : (
        <div className="dkobj-leaf">
          <div className="dkobj-leaf-panel">
            <span className="dkobj-leaf-pane" /><span className="dkobj-leaf-pane" />
            <span className="dkobj-leaf-pane" /><span className="dkobj-leaf-pane" />
            <span className="dkobj-leaf-knocker">{children}</span>
          </div>
        </div>
      )}
    </div>
  );
}

/** Persistent manila file tab for reopened meetings. Purely presentational —
 * the caller wires goStage and the pending gate. */
export function FileTab({ children }: { children: ReactNode }) {
  return <span className="dkobj-filetab">{children}</span>;
}

/* ── 3. Empty seat: chair + tucked invitation ───────────────────────────── */

export function EmptyChair() {
  return (
    <svg className="dkobj-chair" viewBox="0 0 120 110" aria-hidden="true">
      <ellipse cx="60" cy="103" rx="42" ry="4" fill={INK} opacity=".25" />
      <path d="M30 8v56M90 8v56" stroke={INK} strokeWidth="4" strokeLinecap="round" />
      <path d="M30 20h60M30 34h60" stroke="#8a6420" strokeWidth="6" strokeLinecap="round" />
      <path d="M26 64h68v10H26z" fill="#a5825a" stroke={INK} strokeWidth="2.5" />
      <path d="M32 74v28M88 74v28" stroke={INK} strokeWidth="4" strokeLinecap="round" />
      <path d="M34 96h52" stroke={INK} strokeWidth="2" />
      {/* invitation on the cushion */}
      <g transform="translate(38 50) rotate(-4)">
        <rect width="44" height="24" rx="2" fill={IVORY} stroke={INK} strokeWidth="1.8" />
        <path d="M0 2L22 14L44 2" fill="none" stroke={INK} strokeWidth="1.2" />
        <circle cx="22" cy="13" r="4" fill={OX} />
        <path d="M6 20h14" stroke="#8a744a" strokeWidth="1" />
      </g>
    </svg>
  );
}

/* ── 4. Incoming correspondence note for a completed lookup ─────────────── */

export function IncomingNote({ label }: { label: string }) {
  return (
    <div className="dkobj-note" role="note">
      <svg className="dkobj-env" viewBox="0 0 60 44" aria-hidden="true">
        <rect x="2" y="8" width="56" height="34" rx="3" fill={IVORY} stroke={INK} strokeWidth="2" />
        <path d="M2 10L30 28L58 10" fill="none" stroke={INK} strokeWidth="1.6" />
        <g className="dkobj-env-letter">
          <rect x="10" y="0" width="40" height="24" fill="#f2e8d0" stroke={INK} strokeWidth="1.4" />
          <path d="M15 6h30M15 12h30M15 18h18" stroke="#8a744a" strokeWidth="1.2" />
        </g>
        <circle className="dkobj-env-seal" cx="30" cy="19" r="5" fill={OX} stroke={INK} strokeWidth="1.2" />
      </svg>
      <span className="dkobj-note-label">{label}</span>
    </div>
  );
}

/* ── 5. Red editor's pencil + underline stroke ──────────────────────────── */

export function ReviewPencil() {
  return (
    <svg className="dkobj-pencil" viewBox="0 0 30 30" aria-hidden="true">
      <g transform="rotate(38 15 15)">
        <rect x="12" y="3" width="6" height="18" fill={OX} stroke={INK} strokeWidth="1.4" />
        <path d="M12 21l3 6 3-6z" fill={IVORY} stroke={INK} strokeWidth="1.4" />
        <path d="M13.8 24.5L15 27l1.2-2.5z" fill={INK} />
        <rect x="12" y="3" width="6" height="3" fill={BRASS} stroke={INK} strokeWidth="1" />
      </g>
    </svg>
  );
}

/** Hand-drawn red underline for flagged text — pure decoration beside real flags. */
export function PencilUnderline() {
  return (
    <svg className="dkobj-uline" viewBox="0 0 120 8" preserveAspectRatio="none" aria-hidden="true">
      <path d="M2 5q20-4 38 0t40 0 38-1" fill="none" stroke={OX} strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

/* ── 7. Pushpin + pinned slip ────────────────────────────────────────────── */

export function Pushpin() {
  return (
    <svg className="dkobj-pin" viewBox="0 0 18 22" aria-hidden="true">
      <ellipse cx="9" cy="7" rx="7" ry="5.5" fill={OX} stroke={INK} strokeWidth="1.6" />
      <ellipse cx="7" cy="5.4" rx="2.4" ry="1.4" fill="#ffb59a" opacity=".8" />
      <path d="M9 12v8" stroke={INK} strokeWidth="2" strokeLinecap="round" />
      <circle cx="9" cy="20.5" r="1.3" fill={INK} />
    </svg>
  );
}

export function PinnedNote({ children }: { children: ReactNode }) {
  return (
    <div className="dkobj-pinned">
      <Pushpin />
      <p className="dkobj-pinned-text">{children}</p>
    </div>
  );
}

/* ── 8. Brass desk stopwatch ─────────────────────────────────────────────── */

export function DeskClock({ elapsed, fraction, overdue, running, done }: {
  elapsed: number;
  fraction: number;
  overdue: boolean;
  running: boolean;
  done?: boolean;
}) {
  const R = 78;
  const C = 2 * Math.PI * R;
  const sec = Math.floor(elapsed) % 60;
  return (
    <svg className="dkobj-clock" viewBox="0 0 200 220" aria-hidden="true">
      {/* winder meets the case at the crown */}
      <path d="M92 8h16v26H92z" fill={BRASS} stroke={INK} strokeWidth="2" />
      <path d="M86 4h28v6H86z" fill={BRASS_HI} stroke={INK} strokeWidth="1.6" />
      <path d="M55 190l-10 14M145 190l10 14" stroke={INK} strokeWidth="4" strokeLinecap="round" />
      <ellipse cx="100" cy="208" rx="60" ry="4" fill={INK} opacity=".2" />
      {/* case */}
      <circle cx="100" cy="118" r="86" fill={BRASS} stroke={INK} strokeWidth="3" />
      <circle cx="100" cy="118" r="78" fill={IVORY} stroke={INK} strokeWidth="2" />
      {/* progress ring */}
      <circle cx="100" cy="118" r={R} fill="none" stroke="#e2d6b8" strokeWidth="6" />
      <circle
        cx="100" cy="118" r={R} fill="none"
        stroke={overdue ? OX : GREEN}
        strokeWidth="6" strokeLinecap="round"
        strokeDasharray={C} strokeDashoffset={C * (1 - fraction)}
        transform="rotate(-90 100 118)"
      />
      {/* tick marks */}
      {Array.from({ length: 60 }, (_, i) => {
        const major = i % 5 === 0;
        const rad = (i * 6 * Math.PI) / 180;
        const r1 = major ? 62 : 68;
        const r2 = 72;
        return (
          <line
            key={i}
            x1={100 + r1 * Math.sin(rad)} y1={118 - r1 * Math.cos(rad)}
            x2={100 + r2 * Math.sin(rad)} y2={118 - r2 * Math.cos(rad)}
            stroke={INK} strokeWidth={major ? 2 : 0.9}
          />
        );
      })}
      {/* seconds hand — driven by real elapsed, not decoration */}
      <g transform={`rotate(${sec * 6} 100 118)`}>
        <line x1="100" y1="118" x2="100" y2="50" stroke={overdue ? OX : GREEN} strokeWidth="2.5" strokeLinecap="round" />
        <line x1="100" y1="118" x2="100" y2="130" stroke={INK} strokeWidth="3" strokeLinecap="round" />
      </g>
      <circle cx="100" cy="118" r="5" fill={BRASS} stroke={INK} strokeWidth="2" />
      <text x="100" y="168" textAnchor="middle" fontSize="11" fontFamily="Georgia,serif" fontStyle="italic" fill={INK}>
        {done ? "complete" : running ? "running" : "paused"}
      </text>
    </svg>
  );
}

/* ── 9. Ink stamp (recorded / assigned) + correspondence wrapper ────────── */

export function InkStamp({ label }: { label: string }) {
  return (
    <span className="dkobj-stamp" role="note" aria-label={label}>
      <svg viewBox="0 0 140 46" aria-hidden="true">
        <rect x="4" y="4" width="132" height="38" rx="5" fill="none" stroke="currentColor" strokeWidth="2.6" />
        <rect x="8" y="8" width="124" height="30" rx="3" fill="none" stroke="currentColor" strokeWidth="1.2" />
        <circle cx="18" cy="23" r="2.2" fill="currentColor" /><circle cx="122" cy="23" r="2.2" fill="currentColor" />
        <text x="70" y="29" textAnchor="middle" fontSize="15" fontFamily="Georgia,serif" fontWeight="700" letterSpacing="2" fill="currentColor" textLength="94" lengthAdjust="spacingAndGlyphs">{label.toUpperCase()}</text>
      </svg>
    </span>
  );
}

/** Envelope + folded letter for the follow-up preview summary. */
export function LetterGlyph() {
  return (
    <svg className="dkobj-letter-glyph" viewBox="0 0 120 96" aria-hidden="true">
      {/* folded letter slides out when the preview opens */}
      <g className="dkobj-mail-page">
        <rect x="16" y="22" width="88" height="56" fill={IVORY} stroke={INK} strokeWidth="1.6" />
        <path d="M26 34h68M26 42h68M26 50h42" stroke="#8a744a" strokeWidth="1.2" />
        <path d="M26 62q10 4 20 0t22 2" fill="none" stroke={GREEN} strokeWidth="1.4" />
      </g>
      {/* envelope body */}
      <rect x="6" y="36" width="108" height="54" rx="4" fill="#f2e8d0" stroke={INK} strokeWidth="2" />
      {/* side folds */}
      <path d="M6 88L46 60M114 88L74 60" fill="none" stroke={INK} strokeWidth="1.2" />
      {/* flap — folds up when open */}
      <g className="dkobj-mail-flap">
        <path d="M6 36L60 70L114 36Z" fill="#e3cf9f" stroke={INK} strokeWidth="1.8" />
        <circle cx="60" cy="62" r="7" fill={OX} />
        <circle cx="60" cy="62" r="4.5" fill="none" stroke="#f4cf86" strokeWidth="1" />
      </g>
    </svg>
  );
}
