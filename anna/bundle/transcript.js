// Transcript import — epistemic extraction. Pure functions, no DOM, no
// host, no network. Shared between the Anna bundle and the web app.
//
// The differentiator is not extraction — every chatbot extracts. It is the
// verification discipline: every item must carry a verbatim evidence quote
// from the transcript, and the app mechanically checks that the quote
// actually exists. Items whose evidence can't be found are shown as
// unverified — never silently dropped, never presented as sourced.

/** Collapse whitespace for quote matching — same discipline as the
 *  evidence checker: verbatim modulo whitespace, nothing fuzzier. Fuzzy
 *  matching would admit near-misses and defeat the point. */
function normalizeWs(s) {
  return String(s ?? "").replace(/\s+/g, " ").trim();
}

// ── Transcript parsing ──────────────────────────────────────────────────

const TIME_RE = /^\[?(\d{1,2}:\d{2}(?::\d{2})?)\]?\s*/;
const SPEAKER_RE = /^([A-Z][A-Za-z .'-]{1,40}?):\s+/;

/** Parse pasted transcript text into segments. Tolerant by design — handles
 *  "Speaker: text" lines, "[00:12] Speaker: text", timestamp-only lines
 *  (Zoom/Meet exports), WEBVTT-ish blocks, and falls back to plain
 *  paragraphs when no labels are found. Never throws: the worst transcript
 *  is still text. */
export function parseTranscript(raw) {
  const text = String(raw ?? "").replace(/\r\n?/g, "\n").trim();
  if (!text) return { segments: [], wordCount: 0, format: "empty" };
  const lines = text.split("\n");
  const segments = [];
  let cur = null;
  let pendingTime = null;
  const push = () => {
    if (cur && cur.text.trim()) segments.push({ ...cur, text: cur.text.trim() });
    cur = null;
  };
  let labeled = 0;
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || /^WEBVTT/.test(trimmed) || /^NOTE\b/.test(trimmed)) continue;
    // WEBVTT cue timing line: 00:00:01.000 --> 00:00:04.000
    const cue = trimmed.match(/^(\d{2}:\d{2}:\d{2})[.,]\d+\s+-->\s+/);
    if (cue) {
      push();
      pendingTime = cue[1];
      continue;
    }
    // timestamp-only line (Zoom style: "00:12:34" alone)
    const timeOnly = trimmed.match(/^(\d{1,2}:\d{2}(?::\d{2})?)$/);
    if (timeOnly) {
      pendingTime = timeOnly[1];
      continue;
    }
    let rest = trimmed;
    let time = pendingTime;
    pendingTime = null;
    const tm = rest.match(TIME_RE);
    if (tm && /^\[?\d/.test(trimmed) && trimmed.length < 200) {
      // "[00:12] Speaker: text" or "00:12:34 text"
      time = time ?? tm[1];
      rest = rest.slice(tm[0].length);
    }
    const sm = rest.match(SPEAKER_RE);
    if (sm) {
      push();
      cur = { speaker: sm[1].trim(), time: time ?? null, text: rest.slice(sm[0].length) };
      labeled += 1;
      continue;
    }
    if (!cur) cur = { speaker: null, time: time ?? null, text: rest };
    else cur.text += `\n${rest}`;
  }
  push();
  // No labels anywhere: one segment per paragraph block so chunking has
  // natural boundaries.
  if (labeled === 0 && segments.length <= 1) {
    const paras = text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
    return {
      segments: paras.map((p) => ({ speaker: null, time: null, text: p.replace(/\n/g, " ") })),
      wordCount: text.split(/\s+/).filter(Boolean).length,
      format: "plain",
    };
  }
  return {
    segments,
    wordCount: text.split(/\s+/).filter(Boolean).length,
    format: labeled ? "labeled" : "plain",
  };
}

/** Render segments back to compact text for the extraction prompt —
 *  speaker labels preserved since attribution is epistemically load-bearing. */
export function renderSegments(segments) {
  return (segments ?? [])
    .map((s) => {
      const tag = s.speaker ?? "—";
      const time = s.time ? ` [${s.time}]` : "";
      return `${tag}${time}: ${s.text}`;
    })
    .join("\n");
}

// ── Chunking ────────────────────────────────────────────────────────────

/** Split segments into extraction chunks of at most maxWords words each,
 *  overlapping by overlapWords so items spanning a boundary survive in at
 *  least one chunk whole. Splits at segment boundaries only — a segment is
 *  never cut mid-sentence. */
// Chunk size is bounded by the OUTPUT budget, not the input window: measured
// against a real model (2026-12-23), dense meeting content extracts at ~1
// output token per input word, and the model call caps at 4096 output tokens.
// 2000 words leaves 2x density headroom; the old 4500-word default truncated
// — and a truncated extraction is a total loss of that chunk.
export function chunkSegments(segments, maxWords = 2000, overlapWords = 150) {
  const segs = segments ?? [];
  if (!segs.length) return [];
  const wc = (s) => s.text.split(/\s+/).filter(Boolean).length;
  const total = segs.reduce((n, s) => n + wc(s), 0);
  if (total <= maxWords) return [segs];
  const chunks = [];
  let start = 0;
  while (start < segs.length) {
    const chunk = [];
    let words = 0;
    let i = start;
    for (; i < segs.length; i += 1) {
      const w = wc(segs[i]);
      if (words + w > maxWords && chunk.length) break;
      chunk.push(segs[i]);
      words += w;
    }
    chunks.push(chunk);
    if (i >= segs.length) break;
    // rewind for overlap
    let back = 0;
    let j = i - 1;
    while (j > start && back < overlapWords) {
      back += wc(segs[j]);
      j -= 1;
    }
    start = Math.max(j + 1, start + 1);
  }
  return chunks;
}

// ── Extraction prompt + parser ──────────────────────────────────────────

/** The epistemic extraction prompt. The contract is strict because the
 *  review screen depends on it: every item carries a verbatim evidence
 *  quote, unknown owners/dates are null — never guessed — and proposals
 *  are not promoted to decisions. */
export function buildExtractionPrompt(chunkText, meta = {}) {
  const header = (meta.parts ?? 1) > 1
    ? `This is part ${meta.part} of ${meta.parts} of one meeting transcript. Extract only what this part supports — do not invent context from parts you cannot see.\n`
    : "";
  return [
    "You are a precise meeting-record extractor. Below is a transcript excerpt from one meeting.",
    header,
    "Extract a structured record as STRICT JSON with exactly these keys:",
    '{',
    '  "summary": "two or three sentences, plain",',
    '  "decisions": [{"text": "...", "status": "decided" or "proposed", "evidence": "verbatim quote"}],',
    '  "actions": [{"text": "...", "owner": "name or null", "due": "YYYY-MM-DD or null", "evidence": "verbatim quote"}],',
    '  "questions": [{"text": "...", "evidence": "verbatim quote"}],',
    '  "keyPoints": [{"text": "...", "evidence": "verbatim quote"}]',
    '}',
    "",
    "Rules — every one matters:",
    "1. evidence is a VERBATIM quote copied exactly from the transcript below — the words that support the item. Never paraphrase the evidence. If you cannot quote support, omit the item entirely.",
    "2. A decision is only \"decided\" when the transcript shows explicit agreement — direct assent like \"agreed\", \"yes\", \"settled\", or clear settlement. Suggestions, preferences and tentative directions are \"proposed\". Silence or moving on to the next topic is NOT agreement: if one person proposes something — including proposing to defer or postpone — and nobody explicitly agrees, it is \"proposed\".",
    "3. owner is the person explicitly assigned or volunteering. If not stated: null. Never infer an owner from context or seniority.",
    "4. due is a date explicitly stated, normalized to YYYY-MM-DD. Relative dates only count when the transcript or context fixes the reference; otherwise null.",
    "5. questions are issues raised but NOT resolved in the excerpt — not rhetorical questions, not questions that were answered.",
    "6. keyPoints are load-bearing context: constraints, figures, commitments of fact. Not small talk.",
    "7. If a section has nothing, use an empty array. Do not pad.",
    "8. Reply with the JSON object only — no markdown fences, no commentary.",
    "",
    "Transcript excerpt:",
    chunkText,
  ].join("\n");
}

export class ExtractionError extends Error {}

/** Strict parse of the extraction reply. Salvages only the outermost JSON
 *  object — anything else malformed is an error, not a guess. */
export function parseExtraction(text) {
  const raw = String(text ?? "").trim();
  if (!raw) throw new ExtractionError("empty extraction reply");
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start === -1 || end <= start) throw new ExtractionError("no JSON object in extraction reply");
  let parsed;
  try {
    parsed = JSON.parse(raw.slice(start, end + 1));
  } catch (e) {
    throw new ExtractionError(`extraction JSON malformed: ${e.message}`);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new ExtractionError("extraction is not an object");
  }
  const arr = (k) => (Array.isArray(parsed[k]) ? parsed[k] : []);
  const str = (v) => (typeof v === "string" ? v.trim() : "");
  const items = (list, extra = () => ({})) =>
    arr(list)
      .map((it) => {
        if (!it || typeof it !== "object") return null;
        const textV = str(it.text);
        const evidence = str(it.evidence);
        if (!textV || !evidence) return null; // no evidence, no item — rule 1 enforced at parse
        const out = { text: textV, evidence, ...extra(it) };
        return out;
      })
      .filter(Boolean);
  return {
    summary: str(parsed.summary),
    decisions: items("decisions", (it) => ({
      // Conservative epistemics: only an explicit "decided" earns the strong
      // claim. Missing or garbled status degrades to "proposed" — the review
      // screen can promote it, the machine never overclaims.
      status: it.status === "decided" ? "decided" : "proposed",
    })),
    actions: items("actions", (it) => ({
      owner: str(it.owner) || null,
      due: /^\d{4}-\d{2}-\d{2}$/.test(str(it.due)) ? str(it.due) : null,
    })),
    questions: items("questions"),
    keyPoints: items("keyPoints"),
  };
}

// ── Mechanical verification ─────────────────────────────────────────────

/** The hallucination check: every item's evidence quote must appear
 *  verbatim (modulo whitespace) in the transcript. Items failing are
 *  annotated verified:false — kept visible, flagged loud, never dropped
 *  and never passed off as sourced. */
export function verifyExtraction(extraction, transcriptText) {
  const hay = normalizeWs(transcriptText);
  const check = (it) => ({ ...it, verified: hay.includes(normalizeWs(it.evidence)) });
  return {
    summary: extraction.summary ?? "",
    decisions: (extraction.decisions ?? []).map(check),
    actions: (extraction.actions ?? []).map(check),
    questions: (extraction.questions ?? []).map(check),
    keyPoints: (extraction.keyPoints ?? []).map(check),
  };
}

/** Word-multiset overlap (Dice coefficient) of two evidence quotes. Evidence
 *  is verbatim transcript text, so two items quoting substantially the same
 *  span are the same fact — even when the model worded them differently.
 *  This is the dedup key chunk overlap needs: exact-text matching misses
 *  reworded duplicates, but the evidence cannot drift without failing
 *  verification anyway. */
function evidenceOverlap(a, b) {
  const words = (s) => normalizeWs(s).toLowerCase().split(" ").filter((w) => w.length > 2);
  const wa = words(a);
  const wb = words(b);
  if (wa.length < 8 || wb.length < 8) return 0; // short quotes: exact-match only, overlap is noise
  const count = {};
  for (const w of wa) count[w] = (count[w] ?? 0) + 1;
  let inter = 0;
  for (const w of wb) {
    if (count[w]) {
      inter += 1;
      count[w] -= 1;
    }
  }
  return (2 * inter) / (wa.length + wb.length);
}

/** Merge chunk extractions into one. Two dedup keys: exact normalized text,
 *  and — within each kind — evidence overlap ≥ 0.5, which catches the
 *  near-duplicates chunk overlap produces (same fact, reworded, but quoting
 *  the same transcript span). Kinds never dedupe across each other: a
 *  decision and an action may legitimately share evidence. Unverified
 *  status dominates: if any copy fails verification, the merged item is
 *  unverified. */
export function mergeExtractions(list) {
  const out = { summary: "", decisions: [], actions: [], questions: [], keyPoints: [] };
  const summaries = [];
  for (const part of list ?? []) {
    if (!part) continue;
    if (part.summary) summaries.push(part.summary);
    for (const key of ["decisions", "actions", "questions", "keyPoints"]) {
      for (const it of part[key] ?? []) {
        const norm = normalizeWs(it.text).toLowerCase();
        const existing = out[key].find((x) =>
          normalizeWs(x.text).toLowerCase() === norm ||
          evidenceOverlap(x.evidence, it.evidence) >= 0.5);
        if (existing) {
          if (it.verified === false) existing.verified = false;
        } else {
          out[key].push({ ...it });
        }
      }
    }
  }
  out.summary = summaries.join(" ").slice(0, 600);
  return out;
}

/** Count unverified items across an extraction — the review screen leads
 *  with this number. */
export function unverifiedCount(extraction) {
  let n = 0;
  for (const key of ["decisions", "actions", "questions", "keyPoints"]) {
    for (const it of extraction[key] ?? []) if (it.verified === false) n += 1;
  }
  return n;
}

// ── Record conversion ───────────────────────────────────────────────────

/** Convert a verified extraction into meeting-record-shaped candidates.
 *  Provenance travels on each item as `origin` — additive, schema-compatible,
 *  and the basis for everything the review UI shows. */
export function extractionToCandidates(extraction) {
  return {
    decisions: (extraction.decisions ?? []).map((d) => ({
      text: d.text,
      status: d.status,
      origin: { kind: "transcript", quote: d.evidence, verified: d.verified !== false },
    })),
    actions: (extraction.actions ?? []).map((a) => ({
      text: a.text,
      owner: a.owner ?? "",
      due: a.due ?? "",
      done: false,
      origin: { kind: "transcript", quote: a.evidence, verified: a.verified !== false },
    })),
    questions: (extraction.questions ?? []).map((q) => ({
      text: q.text,
      done: false,
      origin: { kind: "transcript", quote: q.evidence, verified: q.verified !== false },
    })),
    keyPoints: (extraction.keyPoints ?? []).map((k) => ({
      text: k.text,
      origin: { kind: "transcript", quote: k.evidence, verified: k.verified !== false },
    })),
  };
}

/** Rough token estimate — 0.75 words/token is the standard conservative
 *  planning figure. Used only for the upfront CU projection, never for
 *  correctness. */
export function estimateTokens(text) {
  return Math.ceil(String(text ?? "").split(/\s+/).filter(Boolean).length / 0.75);
}
