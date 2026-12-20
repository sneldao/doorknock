import { PlaybackController, unlockAudio } from '@editframe/elements';

const film = document.getElementById('film');
const viewport = document.querySelector('.viewport');
const toggle = document.getElementById('toggle');
const bar = document.getElementById('bar');
const time = document.getElementById('time');
const replay = document.getElementById('replay');
const shots = [...film.children];

const root = document.getElementById('reel') || film;
const controller = new PlaybackController(root, { fps: 24 });
window.deck = controller;

// film-only media wiring (elements exist only in the --film bundle)
const mediaEls = [...document.querySelectorAll('ef-audio,ef-video')];
const bed = document.getElementById('bed');
const questionAudio = document.getElementById('question-audio');
const captions = document.querySelector('ef-captions');
const cc = document.getElementById('cc');
const mute = document.getElementById('mute');
if (bed) bed.volumeAtTime = (t) => Math.max(0, Math.min(1, t / 0.7, (14.5 - t) / 1.4)) * ((t > 0.25 && t < 4.55) || (t > 4.6 && t < 8.6) || (t > 9.4 && t < 13.9) ? 0.38 : 1);
if (questionAudio) questionAudio.volumeAtTime = (t) => Math.max(0, Math.min(1, (5 - t) / 0.46));
// edge fades on every demo segment to smooth the jump-cut audio joins
for (const seg of document.querySelectorAll('ef-video.seg')) {
  const dur = parseFloat(seg.getAttribute('duration'));
  seg.volumeAtTime = (t) => Math.max(0, Math.min(1, t / 0.05, (dur - t) / 0.07));
}
const closingAudio = document.getElementById('closing-audio');
if (closingAudio) closingAudio.volumeAtTime = (t) => Math.max(0, Math.min(1, t / 0.08, (4.85 - t) / 1.1));
if (cc && captions) cc.addEventListener('click', () => captions.classList.toggle('off'));
if (mute) mute.addEventListener('click', () => {
  const on = !mediaEls.every((n) => n.muted);
  for (const n of mediaEls) n.muted = on;
  mute.textContent = on ? 'Unmute' : 'Mute';
});
if (mediaEls.length && typeof VideoDecoder === 'undefined') {
  const notice = document.createElement('p');
  notice.className = 'label';
  notice.style.cssText = 'color:#a34a2a;margin:8px 0 0';
  notice.textContent = 'This browser lacks WebCodecs — the demonstration footage needs desktop Chrome.';
  viewport.after(notice);
}

// ── easing helpers (pure functions of time — scrub-safe, render-safe) ──────
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const backOut = (t) => { const c = 1.70158, c3 = c + 1; return 1 + c3 * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
// slam: returns {scale, blur, opacity, rotate} for an artefact entering at `at`
function slam(t, at, outAt) {
  const IN = 0.38, OUT = 0.22;
  if (t < at || (outAt && t > outAt + OUT)) return { opacity: 0 };
  if (outAt && t > outAt) {
    const k = clamp01((t - outAt) / OUT);
    return { opacity: 1 - k, scale: 1 + 0.1 * k, blur: 2 * k };
  }
  const k = clamp01((t - at) / IN);
  const b = backOut(k);
  return { opacity: clamp01(k * 2.2), scale: 1.45 - 0.45 * b, blur: 9 * (1 - k), rotate: (1 - b) * -7 };
}
function applySlam(el, s) {
  if (!el) return;
  if (s.opacity <= 0.001) { el.style.opacity = '0'; el.style.visibility = 'hidden'; return; }
  el.style.visibility = 'visible';
  el.style.opacity = String(s.opacity);
  el.style.transform = `translate(-50%,-50%) scale(${s.scale || 1}) rotate(${s.rotate || 0}deg)`;
  el.style.filter = s.blur > 0.1 ? `blur(${s.blur.toFixed(1)}px)` : 'none';
}

// rate compression: the SDK pins CSS animations to shot-local composition time,
// so scaling each animation's duration/delay compresses the shot's timeline.
for (const shot of shots) {
  const rate = parseFloat(shot.dataset.rate || '1');
  if (!rate || rate === 1) continue;
  const compress = () => {
    for (const a of shot.getAnimations({ subtree: true })) {
      if (a.__rateScaled) continue;
      a.__rateScaled = true;
      const timing = a.effect.getComputedTiming();
      const dur = Number(timing.duration);
      const delay = Number(timing.delay) || 0;
      a.effect.updateTiming({
        duration: Number.isFinite(dur) && dur > 0 ? dur / rate : timing.duration,
        delay: delay / rate,
      });
    }
  };
  compress();
  // animations can appear after stylesheet resolution or scene activation
  shot.addEventListener('animationstart', compress, true);
}

// ── demo beats and artefacts, all keyed to demo-local seconds ──────────────
const demo = document.querySelector('.demo');
let demoBeats = null;
if (demo) {
  const BEATS = [
    [0.0,   'Check the source.', 'Standard setup takes an afternoon.'],
    [4.95,  'Ask what changed.', 'One team waited two weeks for approval.'],
    [10.9,  'Both could be right.', 'Which process applies to us?'],
    [14.35, 'Pin the question.', 'Both sources travel with it.'],
    [19.1,  'In the meeting', 'Ask about approvals first.'],
    [22.75, 'Suppose they\u2019re interested.', 'What can we actually deliver?'],
    [24.5,  'Three teams', '120 hours · 20 over capacity'],
    [28.0,  'Two teams', '80 hours · 20 to spare'],
    [31.1,  'Confirm the plan.', 'Owner: Sam'],
    [33.75, 'On the record', 'Two teams · 80 hours'],
    [36.9,  'Review the draft.', 'Nothing sent automatically.'],
  ];
  // segment start times (demo-local) for the window punch-in
  const SEGSTARTS = [0, 4.8, 10.75, 14.15, 16.55, 18.95, 22.55, 27.75, 32.9, 36.7];
  const nh = document.getElementById('note-h');
  const nb = document.getElementById('note-b');
  const uline = document.getElementById('note-uline');
  const win = document.getElementById('window');
  const ticket = document.getElementById('art-ticket');
  const fits = document.getElementById('art-fits');
  const stamp = document.getElementById('art-stamp');
  const segs = [...demo.querySelectorAll('ef-video.seg')];
  let bi = -1, bAt = -99;
  demo.addFrameTask(({ ownCurrentTime: t }) => {
    // fixed-mode timegroups keep every child visible — enforce the jump-cut windows
    let active = 0;
    for (let k = 0; k < SEGSTARTS.length; k++) {
      const end = k + 1 < SEGSTARTS.length ? SEGSTARTS[k + 1] : 1e9;
      if (t >= SEGSTARTS[k] && t < end) active = k;
    }
    for (let k = 0; k < segs.length; k++) segs[k].style.visibility = k === active ? 'visible' : 'hidden';
    // beat text swaps, slamming in
    let i = 0;
    while (i < BEATS.length - 1 && BEATS[i + 1][0] <= t) i++;
    if (i !== bi) { bi = i; nh.textContent = BEATS[i][1]; nb.textContent = BEATS[i][2]; }
    bAt = BEATS[i][0];
    const dk = clamp01((t - bAt) / 0.32);
    const eb = backOut(dk);
    const slamScale = 1.16 - 0.16 * eb;
    nh.style.transform = `scale(${slamScale})`;
    nh.style.transformOrigin = '0 0';
    nh.style.filter = dk < 1 ? `blur(${(5 * (1 - dk)).toFixed(1)}px)` : 'none';
    nb.style.transform = `scale(${1.1 - 0.1 * eb})`;
    nb.style.transformOrigin = '0 0';
    // pencil underline sweep during "The key word? Standard." (local 2.9–4.3)
    if (uline) {
      const uk = clamp01((t - 2.9) / 0.9) * clamp01((4.6 - t) / 0.3);
      const path = uline.querySelector('path');
      const draw = clamp01((t - 2.9) / 0.8);
      path.style.strokeDashoffset = String(1 - draw);
      uline.style.opacity = String(uk);
    }
    // window punch-in at each segment join
    if (win) {
      let dt = 99;
      for (const s of SEGSTARTS) { const d = t - s; if (d >= 0 && d < dt) dt = d; }
      const punch = dt < 0.22 ? 1 + 0.035 * (1 - dt / 0.22) : 1;
      win.style.transform = `scale(${punch})`;
    }
    applySlam(ticket, slam(t, 25.0, 27.8));
    applySlam(fits, slam(t, 28.3, 32.7));
    applySlam(stamp, slam(t, 33.1, 36.5));
  });
}

function fit() {
  root.style.transform = 'scale(' + viewport.getBoundingClientRect().width / 1280 + ')';
}
new ResizeObserver(fit).observe(viewport);
fit();

// Keep the last frame painted while showing the full elapsed duration.
const END = controller.duration - 1 / 24;
bar.max = controller.duration;
const display = (t) => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
film.addFrameTask(({ currentTime: t }) => {
  const finished = t >= END - 0.001;
  const elapsed = finished ? controller.duration : t;
  bar.value = elapsed;
  time.textContent = display(elapsed) + ' / ' + display(controller.duration);
  if (finished) toggle.textContent = 'Replay';
});

function setPlaying(on) {
  if (on) {
    const from = controller.currentTime >= END - 0.001 ? 0 : controller.currentTime;
    unlockAudio();
    controller.play({ from, to: END });
    toggle.textContent = 'Pause';
  } else {
    controller.pause();
    toggle.textContent = 'Play';
  }
}
toggle.addEventListener('click', () => setPlaying(!controller.playing));
replay.addEventListener('click', async () => { controller.pause(); unlockAudio(); await controller.seek(0); setPlaying(true); });
viewport.addEventListener('click', (e) => { if (e.target === viewport || root.contains(e.target)) setPlaying(!controller.playing); });
document.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && e.target.tagName !== 'INPUT' && e.target.tagName !== 'BUTTON') { e.preventDefault(); setPlaying(!controller.playing); }
});
bar.addEventListener('input', () => {
  controller.pause();
  toggle.textContent = 'Play';
  controller.seek(Math.min(parseFloat(bar.value), END), { settle: false });
});
bar.addEventListener('change', () => controller.seek(Math.min(parseFloat(bar.value), END)));

(async () => {
  try { await document.fonts.ready; } catch {}
  try { await root.waitForContentReady(); } catch {}
  await controller.seek(0);
})();
