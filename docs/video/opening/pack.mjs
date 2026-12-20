// Bundle docs/video/opening/* into one portable HTML file → .next/three-teams.html
//   node docs/video/opening/pack.mjs          → 30s opener  (.next/three-teams.html)
//   node docs/video/opening/pack.mjs --film → 100s film   (.next/three-teams-v5.html + .srt)
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildCaptions, foleyAssets, audioTracks } from './film.mjs';

const dir = 'docs/video/opening';
const deps = resolve('.next/dk-opener-tool/node_modules');

const SEGS = JSON.parse(readFileSync(`${dir}/segments.json`, 'utf8'));
const REEL_DUR = (SEGS.demoStart + SEGS.demoTotal + 4.6).toFixed(2);
const SEG_TAGS = SEGS.segments
  .map(
    (s) =>
      `          <ef-video class="seg" data-media="mix" sourcein="${s.v4in}s" duration="${(s.v4out - s.v4in).toFixed(2)}s" offset="${s.local}s"></ef-video>`,
  )
  .join('\n');

const FILM = process.argv.includes('--film');

const bundle = await build({
  entryPoints: [`${dir}/player.js`],
  nodePaths: [deps],
  write: false,
  bundle: true,
  format: 'iife',
  platform: 'browser',
  minify: true,
  legalComments: 'inline',
  target: 'es2022',
});
const js = bundle.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');

const b64 = (p) => readFileSync(p).toString('base64');
const woff = (name, file) =>
  `data:font/woff2;base64,${b64(`node_modules/@fontsource-variable/${name}/files/${file}`)}`;

let css = readFileSync(`${dir}/opening.css`, 'utf8');
if (FILM) css += '\n' + readFileSync(`${dir}/film.css`, 'utf8');
css = css
  .replace('@FONT_FRAUNCES_N@', woff('fraunces', 'fraunces-latin-wght-normal.woff2'))
  .replace('@FONT_FRAUNCES_I@', woff('fraunces', 'fraunces-latin-wght-italic.woff2'))
  .replace('@FONT_MONO@', woff('jetbrains-mono', 'jetbrains-mono-latin-wght-normal.woff2'));

let html = readFileSync(`${dir}/opening.html`, 'utf8')
  .replace('@TABLE@', `data:image/png;base64,${b64(`${dir}/table.png`)}`)
  .replace('/*STYLE*/', () => css);

if (FILM) {
  const transcript = buildCaptions();
  const media = {
    mix: ['video/mp4', b64('docs/video/living-desk-v4.mp4')],
    bed: ['audio/mpeg', b64('docs/video/audio/bgm.mp3')],
    vo1: ['audio/mpeg', b64('docs/video/audio/opening-vo-1.mp3')],
    vo2: ['audio/mpeg', b64('docs/video/audio/opening-vo-2.mp3')],
    vo3: ['audio/mpeg', b64('docs/video/audio/opening-vo-3.mp3')],
    ...Object.fromEntries(
      Object.entries(foleyAssets()).map(([k, d]) => [k, ['audio/wav', d]]),
    ),
  };
  const assetsJs =
    `const assets=${JSON.stringify(media)};` +
    `for(const[key,[type,data]]of Object.entries(assets)){` +
    `const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0));` +
    `const src=URL.createObjectURL(new Blob([bytes],{type}));` +
    `for(const el of document.querySelectorAll(\`[data-media="${'$'}{key}"]\`))el.setAttribute("src",src);}`;
  html = html
    .replace('<title>Three teams want in — Doorknock opening (silent prototype)</title>',
      '<title>Doorknock — Three teams want in (63-second film)</title>')
    .replace('<ef-timegroup id="film" mode="sequence" fps="24" aria-label="Three teams want in">',
      `<script type="application/json" id="speech">${transcript.replace(/<\/script/gi, '<\\/script')}</script>\n<ef-timegroup id="reel" mode="fixed" duration="${REEL_DUR}s">\n<ef-timegroup id="film" mode="sequence" fps="24" aria-label="Three teams want in">`)
    .replace('<!--FOLLOW-->', () => readFileSync(`${dir}/film.html`, 'utf8').replace('<!--SEGMENTS-->', () => SEG_TAGS))
    .replace('    </ef-timegroup>\n  </div>',
      `    </ef-timegroup>\n    ${audioTracks()}\n    </ef-timegroup>\n  </div>`)
    .replace('<button id="replay" type="button">Replay</button>',
      '<button id="cc" type="button">CC</button><button id="mute" type="button">Mute</button><button id="replay" type="button">Replay</button>')
    .replace('<noscript><p class="nojs">Silent 30-second motion prototype',
      '<noscript><p class="nojs">Silent 100-second product film')
    .replace('Enable JavaScript to play.</p></noscript>',
      'Enable JavaScript to play.</p></noscript>')
    .replace('<!--PLAYER-->', () => `<script>${assetsJs}</script><script>${js}</script>`);
} else {
  html = html.replace('<!--PLAYER-->', () => `<script>${js}</script>`);
}

const notices = [
  'node_modules/@fontsource-variable/fraunces/LICENSE',
  'node_modules/@fontsource-variable/jetbrains-mono/LICENSE',
  `${deps}/@editframe/elements/LICENSE-FULL.md`,
].map((p) => readFileSync(p, 'utf8')).join('\n\n');
html = html.replace('</body>', () => `<script type="text/plain" id="licenses">${notices.replace(/<\/script/gi, '<\\/script')}</script>\n</body>`);

const out = FILM ? '.next/three-teams-v6.html' : '.next/three-teams.html';
writeFileSync(out, html);
console.log('wrote', out, (html.length / 1024).toFixed(0) + 'KB');
