/**
 * Static dev server — serves src/ for the browser with SPA fallback.
 * @module server
 */

import express from 'express';
import { watch } from 'node:fs';

/** @type {any} */
const app = express();

/** @type {Set<import('node:http').ServerResponse>} */
const reloadClients = new Set();

/** This server's start time: a page that sees a new one knows the server restarted. */
const BOOT = Date.now();
/** A comment this often keeps an HTTPS proxy from cutting the idle stream (~60-90 s). */
const PING_MS = 25_000;

// Live reload stream, read by src/utils/liveReload.js. X-Accel-Buffering asks
// an nginx proxy not to buffer it.
app.get('/_reload', (req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.write(': connected\n\n');
  res.write(`event: hello\ndata: ${JSON.stringify({ boot: BOOT })}\n\n`);
  reloadClients.add(res);
  const ping = setInterval(() => res.write(': ping\n\n'), PING_MS);
  req.on('close', () => {
    clearInterval(ping);
    reloadClients.delete(res);
  });
});

watch('src', { recursive: true }, () => {
  for (const res of reloadClients) res.write('event: reload\ndata: {}\n\n');
});

// Cross-origin isolation, so the Sim_Worker can publish snapshots through a
// SharedArrayBuffer (task 24.7). Google Fonts (the only cross-origin assets)
// send `Cross-Origin-Resource-Policy: cross-origin`, so `require-corp` keeps
// them loading; without isolation the worker falls back to postMessage.
app.use((_req, res, next) => {
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  next();
});

app.use(express.static('src'));
app.use('/scenes', express.static('scenes'));

// Inject server-side env flags as a JS module so the browser can read them.
// Set QAS_PHYSICS_DEBUG=1 in .env.local to auto-start bond capture from frame 0.
app.get('/debug-config.js', (_req, res) => {
  res.setHeader('Content-Type', 'application/javascript');
  res.send(`export const PHYSICS_DEBUG_AUTOSTART = ${process.env.QAS_PHYSICS_DEBUG === '1'};\n`);
});

app.use((req, res, next) => {
  if (req.method === 'GET' && !req.path.includes('.')) {
    return res.sendFile('index.html', { root: 'src' });
  }
  next();
});

/** @param {number} [port] */
export function start(port = 3000) {
  const server = app.listen(port, () => console.log(`http://localhost:${port}`));
  return server;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  start(parseInt(process.env.PORT) || 3000);
}

export default app;
