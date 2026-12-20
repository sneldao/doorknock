// Helpers for the --film packaging path: caption transform, procedural foley
// WAVs, and the #reel/audio/captions assembly. Run via pack.mjs only.
import { readFileSync, writeFileSync } from 'node:fs';

const SEGS = JSON.parse(readFileSync('docs/video/opening/segments.json', 'utf8'));
const DEMO_START = SEGS.demoStart;

// v4 source time -> film time, or null when the moment was cut
function mapTime(v4t) {
  for (const s of SEGS.segments) {
    if (v4t >= s.v4in - 1e-6 && v4t <= s.v4out + 1e-6)
      return DEMO_START + s.local + (v4t - s.v4in);
  }
  return null;
}

// ── captions ────────────────────────────────────────────────────────────────
export function buildCaptions() {
  const aligned = new Map(
    JSON.parse(readFileSync('docs/video/opening/george-words.json', 'utf8')),
  );
  const parse = (t) =>
    t.split(/[:,]/).map(Number).reduce((x, n, i) => x * (i === 3 ? 1000 : 60) + n, 0);
  const cues = [{ start: 10150, end: 10500, text: '[Two knocks]', words: [] }];
  // opening narration: ElevenLabs character alignment -> word timings, offset to film time
  const VO = [
    ['docs/video/audio/opening-vo-1.json', 0.35],
    ['docs/video/audio/opening-vo-2.json', 4.7],
    ['docs/video/audio/opening-vo-3.json', 10.55],
  ];
  for (const [file, off] of VO) {
    const al = JSON.parse(readFileSync(file, 'utf8')).alignment;
    const words = [];
    let cur = '', ws = 0, we = 0;
    al.characters.forEach((ch, i) => {
      const st = al.character_start_times_seconds[i];
      const en = al.character_end_times_seconds[i];
      if (ch === ' ') {
        if (cur) words.push({ text: cur, start: Math.round((ws + off) * 1000), end: Math.round((we + off) * 1000) });
        cur = '';
      } else {
        if (!cur) ws = st;
        we = en;
        cur += ch;
      }
    });
    if (cur) words.push({ text: cur, start: Math.round((ws + off) * 1000), end: Math.round((we + off) * 1000) });
    const text = words.map((w) => w.text).join(' ');
    cues.push({ start: words[0].start, end: words[words.length - 1].end, text, words });
  }
  for (const block of readFileSync('docs/video/living-desk-v4.srt', 'utf8')
    .trim()
    .split(/\r?\n\r?\n/)) {
    const [index, span, ...lines] = block.split(/\r?\n/);
    const id = Number(index);
    if (id >= 3 && id <= 6) continue; // adoption detour: cut
    if (id === 15 || id === 20) continue; // sound-only cues: cut with their gaps
    const text = lines.join(' ');
    const words = aligned.get(id) || [];
    const isSpeech = words.length > 0;
    let map;
    if (id < 3) map = (v4t) => v4t + SEGS.question.offset; // over the door + bridge
    else if (id === 24) map = (v4t) => v4t - SEGS.closing.sourcein + SEGS.closing.offset;
    else map = mapTime;
    const shift = (v4sec) => {
      const f = map(v4sec);
      return f == null ? null : Math.round(1000 * f);
    };
    let startEnd;
    if (isSpeech) {
      const ws = words.map(([text2, a, b]) => {
        const fa = shift(a);
        const fb = shift(b);
        if (fa == null || fb == null) throw Error(`word cut mid-line in cue ${id}: ${text2}`);
        return { text: text2, start: fa, end: fb };
      });
      if (ws.map((w) => w.text).join(' ') !== text) throw Error('word mismatch ' + id);
      startEnd = [ws[0].start, ws[ws.length - 1].end];
      cues.push({ start: startEnd[0], end: startEnd[1], text: lines.join('\n'), words: ws });
    } else {
      const [a, b] = span.split(' --> ').map((t) => parse(t) / 1000);
      const fa = map(a), fb = map(b);
      if (fa == null || fb == null) continue;
      cues.push({ start: Math.round(1000 * fa), end: Math.round(1000 * fb), text: lines.join('\n'), words: [] });
    }
  }
  cues.sort((x, y) => x.start - y.start);
  const stamp = (n) => new Date(n).toISOString().slice(11, 23).replace('.', ',');
  writeFileSync(
    '.next/three-teams-v6.srt',
    cues.map((c, i) => `${i + 1}\n${stamp(c.start)} --> ${stamp(c.end)}\n${c.text}\n`).join('\n'),
  );
  return JSON.stringify({
    segments: cues.map((c) => ({ ...c, text: c.text.replaceAll('\n', ' ') })),
  });
}

// ── procedural foley (deterministic, 24kHz mono 16-bit PCM) ────────────────
function wav(dur, fn) {
  const sr = 24000;
  const n = Math.round(sr * dur);
  const data = Buffer.alloc(44 + n * 2);
  data.write('RIFF', 0);
  data.writeUInt32LE(36 + n * 2, 4);
  data.write('WAVE', 8);
  data.write('fmt ', 12);
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20);
  data.writeUInt16LE(1, 22);
  data.writeUInt32LE(sr, 24);
  data.writeUInt32LE(sr * 2, 28);
  data.writeUInt16LE(2, 32);
  data.writeUInt16LE(16, 34);
  data.write('data', 36);
  data.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    const s = Math.max(-1, Math.min(1, fn(i / sr)));
    data.writeInt16LE(Math.round(s * 32767), 44 + i * 2);
  }
  return data.toString('base64');
}

export function foleyAssets() {
  const tau = 2 * Math.PI;
  let seed = 7;
  const noise = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2147483648 - 1;
  const knock = wav(
    0.135,
    (t) =>
      Math.exp(-t / 0.024) *
        (0.43 * Math.sin(tau * 140 * t) +
          0.23 * Math.sin(tau * 221 * t) +
          0.1 * Math.sin(tau * 363 * t)) +
      0.16 * noise() * Math.exp(-t / 0.003),
  );
  let lo = 0,
    mid = 0;
  const paper = wav(0.31, (t) => {
    const x = noise();
    lo += 0.09 * (x - lo);
    mid += 0.62 * (x - mid);
    return (mid - lo) * Math.sin((Math.PI * t) / 0.31) ** 2 * 0.32;
  });
  const pencil = wav(
    0.7,
    (t) => noise() * Math.sin((Math.PI * t) / 0.7) ** 2 * (0.65 + 0.35 * Math.cos(83 * t)) * 0.115,
  );
  const bell = wav(
    1.5,
    (t) =>
      Math.min(1, t * 130) *
      Math.exp(-t / 0.32) *
      (0.15 * Math.sin(tau * 349 * t) + 0.055 * Math.sin(tau * 698 * t)),
  );
  const bell2 = wav(
    1.5,
    (t) =>
      Math.min(1, t * 130) *
      Math.exp(-t / 0.32) *
      (0.15 * Math.sin(tau * 466 * t) + 0.055 * Math.sin(tau * 932 * t)),
  );
  return { paper, pencil, knock, bell, bell2 };
}

// ef-audio foley siblings of #film inside #reel (offset within the fixed reel)
const FOLEY = [
  ['paper', 0.34, 0.75], ['paper', 0.64, 0.75], ['paper', 0.94, 0.75],
  ['paper', 1.83, 0.75], ['paper', 4.07, 0.75], ['paper', 7.55, 0.75],
  ['paper', 8.82, 0.75], ['paper', 11.39, 0.75],
  ['pencil', 2.63, 0.72], ['pencil', 7.23, 0.72], ['pencil', 59.9, 0.72],
  ['knock', 10.17, 0.82], ['knock', 10.38, 0.68],
  ['paper', 42.5, 0.85], ['paper', 45.8, 0.85],
];
const FXDUR = { paper: '0.31s', pencil: '0.7s', knock: '0.135s', bell: '1.5s', bell2: '1.5s' };

export function audioTracks() {
  const fx = FOLEY.map(
    ([key, off, vol]) =>
      `<ef-audio data-media="${key}" offset="${off}" duration="${FXDUR[key]}" volume="${vol}"></ef-audio>`,
  ).join('\n    ');
  const q = SEGS.question, c = SEGS.closing;
  const vo = `<ef-audio data-media="vo1" offset="0.35" duration="4.2s" id="vo1"></ef-audio>
    <ef-audio data-media="vo2" offset="4.7" duration="3.9s" id="vo2"></ef-audio>
    <ef-audio data-media="vo3" offset="10.55" duration="3.4s" id="vo3"></ef-audio>`;
  return `${vo}
    <ef-audio data-media="bed" duration="14.5s" id="bed"></ef-audio>
    <ef-audio data-media="mix" sourcein="${q.sourcein}s" duration="${q.duration}s" offset="${q.offset}" id="question-audio"></ef-audio>
    <ef-audio data-media="mix" sourcein="${c.sourcein}s" duration="${c.duration}s" offset="${c.offset}" id="closing-audio"></ef-audio>
    ${fx}
    <ef-captions captions-script="speech" duration="63.1s"></ef-captions>`;
}
