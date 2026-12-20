// Build .next/three-teams-render.html — the film bundle plus the render harness.
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const deps = resolve('.next/dk-opener-tool/node_modules');
const bundle = await build({
  entryPoints: ['docs/video/opening/render-entry.js'],
  nodePaths: [deps],
  write: false,
  bundle: true,
  format: 'iife',
  platform: 'browser',
  minify: true,
  target: 'es2022',
});
const js = bundle.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
let html = readFileSync('.next/three-teams-v6.html', 'utf8');
// replace the player bundle script with the combined render bundle: the player
// bundle is the LAST inline classic script before the licenses blob
const marker = '<script type="text/plain" id="licenses">';
const head = html.slice(0, html.indexOf(marker));
const tail = html.slice(html.indexOf(marker));
const idx = head.lastIndexOf('<script>');
html = head.slice(0, idx) + `<script>${js}</script>` + tail;
writeFileSync('.next/three-teams-render.html', html);
console.log('wrote .next/three-teams-render.html', (html.length / 1024).toFixed(0) + 'KB');
