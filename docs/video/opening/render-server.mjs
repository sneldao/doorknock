// Tiny localhost server: serves the render page and accepts the rendered MP4.
import http from 'node:http';
import { readFileSync, createWriteStream } from 'node:fs';

const out = process.argv[2] || '.next/three-teams-v5-rendered.mp4';
http.createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/upload') {
    const ws = createWriteStream(out);
    req.pipe(ws);
    ws.on('finish', () => { res.end('ok'); console.log('upload complete'); });
    return;
  }
  const path = req.url === '/' ? '/three-teams-render.html' : req.url.split('?')[0];
  try {
    const body = readFileSync('.next' + path);
    res.setHeader('content-type', path.endsWith('.html') ? 'text/html' : 'application/octet-stream');
    res.end(body);
  } catch {
    res.statusCode = 404;
    res.end('not found');
  }
}).listen(8931, () => console.log('render server on :8931'));
