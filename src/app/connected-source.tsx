"use client";

// ConnectedSource — the opt-in Monid seam on each evidence seat. Manual,
// reviewed public input only: a YouTube video id/link or a Reddit search
// phrase. The meeting record is never sent. Keeping a result writes one
// evidence row; nothing is kept automatically.
// CaptionTimeline is shared with the clearly-labelled fictional walkthrough
// shown on the sample interview row — never offered inside this disclosure.

import { IncomingNote } from "./desk-objects";
import { useEffect, useRef, useState } from "react";
import type { EvidenceRow, SeatId } from "@/lib/living-brief";
import { youtubeId, type PublicLookup, type SourceResult } from "@/lib/public-sources";

type Mode = PublicLookup["kind"];
type Segment = { startMs: number; text: string };

const DEFAULT_MODE: Record<SeatId, Mode> = {
  statement: "caption",
  experience: "post",
  technical: "caption",
};

export const stamp = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** Split an evidence row's excerpt into sentence-level caption moments
 *  anchored on the quote's own timestamp. Fictional sample rows only —
 *  offsets are illustrative, not real caption timings. */
export function sampleSegments(row: EvidenceRow): Segment[] {
  const sentences = row.excerpt
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (!sentences.length) return [];
  const q = row.quote.trim();
  const anchor = Math.max(0, sentences.findIndex((s) => q && s.includes(q)));
  const base = row.startMs ?? 0;
  return sentences.map((text, i) => ({ startMs: Math.max(0, base + (i - anchor) * 12_000), text }));
}

/** The caption-moment browser shared by the live Monid result and the
 *  fictional sample walkthrough. `videoId` absent → no external links and
 *  no keep affordance (the fictional case). */
export function CaptionTimeline({
  segments,
  videoId,
  truncated,
  start = 0,
  keepLabel,
  onKeep,
}: {
  segments: Segment[];
  videoId?: string;
  truncated?: boolean;
  start?: number;
  keepLabel?: string;
  onKeep?: (seg: Segment, context: string) => void;
}) {
  const [seg, setSeg] = useState(start);
  const [filter, setFilter] = useState("");
  const [kept, setKept] = useState(false);
  const shown = filter.trim()
    ? segments.filter((s) => s.text.toLowerCase().includes(filter.trim().toLowerCase()))
    : segments;
  const idx = Math.min(seg, Math.max(0, shown.length - 1));
  const cur = shown[idx];
  // surrounding timed text — the previous and next segment only
  const at = cur ? segments.indexOf(cur) : -1;
  const context = at >= 0 ? segments.slice(Math.max(0, at - 1), at + 2).map((s) => s.text).join(" ") : "";

  return (
    <div className="pt-capview">
      <input
        className="lb-in"
        value={filter}
        placeholder="Filter caption text"
        aria-label="Filter caption text"
        onChange={(e) => {
          setFilter(e.target.value);
          setSeg(0);
        }}
      />
      {cur ? (
        <figure className="pt-clip">
          <figcaption className="lb-clip-kicker">
            Moment {idx + 1} of {shown.length} · {stamp(cur.startMs)}
            {truncated ? " · results truncated" : ""}
          </figcaption>
          <blockquote className="pt-quote">
            <span className="pt-quote-mark" aria-hidden="true">“</span>
            <mark>{cur.text}</mark>
          </blockquote>
          {context && context !== cur.text ? (
            <p className="pt-surround">{context}</p>
          ) : null}
          <p className="lb-clip-meta">
            {videoId ? (
              <a
                href={`https://www.youtube.com/watch?v=${videoId}&t=${Math.floor(cur.startMs / 1000)}`}
                target="_blank"
                rel="noreferrer"
              >
                youtube.com · {stamp(cur.startMs)}
              </a>
            ) : (
              <>fictional interview · {stamp(cur.startMs)}</>
            )}
            {videoId ? " · Captions may contain errors" : ""}
          </p>
        </figure>
      ) : (
        <p className="lb-note">No caption line matches that filter.</p>
      )}
      <input
        type="range"
        aria-label="Caption moment"
        min={0}
        max={Math.max(0, shown.length - 1)}
        value={idx}
        onChange={(e) => setSeg(Number(e.target.value))}
      />
      <div className="lb-row">
        <button type="button" className="lb-quiet" disabled={idx <= 0} onClick={() => setSeg(idx - 1)}>
          ← Previous
        </button>
        <button
          type="button"
          className="lb-quiet"
          disabled={idx >= shown.length - 1}
          onClick={() => setSeg(idx + 1)}
        >
          Next →
        </button>
        {onKeep ? (
          <button
            type="button"
            className="lb-btn"
            disabled={!cur || kept}
            onClick={() => {
              if (!cur) return;
              onKeep(cur, context || cur.text);
              setKept(true); // once per result — a second keep is a new lookup
            }}
          >
            {kept ? "Kept" : keepLabel ?? "Keep excerpt"}
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function ConnectedSource({
  seat,
  onKeep,
}: {
  seat: SeatId;
  onKeep: (seat: SeatId, row: EvidenceRow) => void;
}) {
  const [mode, setMode] = useState<Mode>(DEFAULT_MODE[seat]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<SourceResult | null>(null);
  const [post, setPost] = useState(0);
  const [kept, setKept] = useState(false);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const canonical = mode === "caption" ? youtubeId(input.trim()) : null;
  const lookup: PublicLookup | null =
    mode === "caption"
      ? canonical
        ? { kind: "caption", videoId: canonical }
        : null
      : input.trim().length >= 2
        ? { kind: "post", query: input.trim().slice(0, 120) }
        : null;

  const reset = (clearInput: boolean) => {
    if (clearInput) setInput("");
    setResult(null);
    setError("");
    setKept(false);
    setPost(0);
    abort.current?.abort();
    setBusy(false);
  };

  const send = async () => {
    if (!lookup || busy) return;
    abort.current?.abort();
    const ctl = new AbortController();
    abort.current = ctl;
    setBusy(true);
    setError("");
    setResult(null);
    setKept(false);
    try {
      const res = await fetch("/api/public-sources", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(lookup), // strictly the PublicLookup body
        cache: "no-store",
        signal: ctl.signal,
      });
      const data = (await res.json().catch(() => null)) as (SourceResult & { error?: string }) | null;
      if (ctl.signal.aborted) return;
      if (!res.ok) {
        setError(
          res.status === 503
            ? "Public lookup is not configured — add a source manually under Brief instead."
            : data?.error || "Lookup unavailable — you can still add the source manually under Brief.",
        );
        return;
      }
      setResult(data);
      setPost(0);
    } catch {
      if (!ctl.signal.aborted)
        setError("Lookup failed — add the source manually under Brief instead.");
    } finally {
      if (!ctl.signal.aborted) setBusy(false);
    }
  };

  const segments = result?.kind === "caption" ? result.segments : [];
  const posts = result?.kind === "post" ? result.posts : [];

  const keepCaption = (seg: Segment, context: string) => {
    if (result?.kind !== "caption" || kept) return;
    const row: EvidenceRow = {
      seat,
      origin: "caption",
      startMs: seg.startMs,
      claim: seg.text,
      quote: seg.text, // exact line only
      excerpt: context.includes(seg.text) ? context : seg.text,
      url: `https://www.youtube.com/watch?v=${result.videoId}&t=${Math.floor(seg.startMs / 1000)}`,
      published: "",
    };
    onKeep(seat, row);
    setKept(true);
  };

  const keepPost = () => {
    const p = posts[post];
    if (!p || kept) return;
    // the excerpt carries the full title plus the body text — never a
    // truncated claim that could read as a different figure
    const quote = p.text.trim() || p.title;
    const row: EvidenceRow = {
      seat,
      origin: "post",
      claim: p.title,
      quote,
      excerpt: `${p.title}. ${p.text}`.trim(),
      url: p.url,
      published: p.published,
    };
    onKeep(seat, row);
    setKept(true);
  };

  return (
    <details className="pt-connected">
      <summary>Find a public source · Monid</summary>
      <div className="pt-connected-body">
        <div className="pt-modes" role="group" aria-label="Lookup type">
          {(["caption", "post"] as const).map((k) => (
            <button
              key={k}
              type="button"
              className={`lb-quiet${mode === k ? " pt-mode-on" : ""}`}
              aria-pressed={mode === k}
              disabled={busy}
              onClick={() => {
                setMode(k);
                reset(true); // switching modes clears the input so a video
                // link can never be sent as a Reddit query (and vice versa)
              }}
            >
              {k === "caption" ? "YouTube captions" : "Reddit posts"}
            </button>
          ))}
        </div>
        <label className="lb-field">
          <span>{mode === "caption" ? "Public video link or id" : "Search phrase"}</span>
          <input
            className="lb-in"
            value={input}
            placeholder={mode === "caption" ? "https://youtube.com/watch?v=…" : "e.g. onboarding setup time"}
            aria-label={mode === "caption" ? "Public video link or id" : "Search phrase"}
            maxLength={mode === "post" ? 120 : 2048}
            disabled={busy}
            onChange={(e) => {
              setInput(e.target.value);
              // new input invalidates any displayed result
              if (result) setResult(null);
              setKept(false);
            }}
          />
        </label>
        {mode === "caption" && input.trim() && !canonical ? (
          <p className="lb-flag" role="status">That is not a recognizable YouTube link or id.</p>
        ) : null}
        {lookup ? (
          <p className="lb-note">
            Only this {lookup.kind === "caption" ? `video id “${lookup.videoId}”` : `phrase “${lookup.query}”`} goes to
            Monid. No paid fallback.
          </p>
        ) : null}
        <div className="lb-row">
          <button type="button" className="lb-btn" disabled={!lookup || busy} onClick={send}>
            {busy ? "Looking up…" : "Look up · $0 only"}
          </button>
        </div>
        {error ? <p className="lb-flag" role="status">{error}</p> : null}

        {result ? (
          <IncomingNote
            label={result.kind === "caption" ? `Caption transcript · ${segments.length} ${segments.length === 1 ? "moment" : "moments"}` : `Reddit search · ${posts.length} ${posts.length === 1 ? "post" : "posts"}`}
          />
        ) : null}
        {result?.kind === "caption" ? (
          <CaptionTimeline
            segments={segments}
            videoId={result.videoId}
            truncated={result.truncated}
            onKeep={keepCaption}
          />
        ) : null}

        {result?.kind === "post" ? (
          <div className="pt-capview">
            <p className="lb-note">Individual posts — one post cannot establish what people generally think.</p>
            <ul className="pt-postlist">
              {posts.map((p, i) => (
                <li key={p.url}>
                  <button
                    type="button"
                    className={`pt-post${post === i ? " pt-post-on" : ""}`}
                    aria-pressed={post === i}
                    onClick={() => setPost(i)}
                  >
                    <strong>{p.title}</strong>
                    {p.text ? <span>{p.text.slice(0, 160)}</span> : null}
                  </button>
                  <a className="pt-post-link" href={p.url} target="_blank" rel="noreferrer">
                    reddit.com{p.published ? ` · ${p.published}` : ""}
                  </a>
                </li>
              ))}
            </ul>
            <div className="lb-row">
              <button type="button" className="lb-btn" disabled={!posts.length || kept} onClick={keepPost}>
                {kept ? "Kept" : "Keep excerpt"}
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </details>
  );
}
