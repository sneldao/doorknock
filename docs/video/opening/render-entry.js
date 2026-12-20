// Render harness entry: player wiring plus window.__renderFilm.
// Bundled only into the throwaway render page — never into the review HTML.
import './player.js';
import { renderTimegroupToVideo } from '@editframe/elements';

window.__renderFilm = async (opts = {}) => {
  const reel = document.getElementById('reel');
  document.querySelector('.viewport').style.width = '1280px';
  reel.style.transform = 'none';
  const result = await renderTimegroupToVideo(reel, {
    width: 1280,
    height: 720,
    fps: 24,
    progressPreviewInterval: 0,
    ...opts,
    onProgress: (p) => {
      window.__rp = { frame: p.frame, total: p.totalFrames, ms: p.elapsedMs, left: p.estimatedRemainingMs };
    },
  });
  window.__rp = { done: true, bytes: result.buffer ? result.buffer.byteLength : 0 };
  if (result.buffer) {
    const res = await fetch('/upload', { method: 'POST', body: result.buffer });
    window.__rp.upload = res.ok;
  }
  return window.__rp;
};
