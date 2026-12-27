/**
 * The headless Chromium page that renders the audio feedback clips
 * (`audioClips.js`, canvas-first-ui task 17.6). Node has no
 * OfflineAudioContext, so the Audio_Engine runs in the browser. The page is
 * not the dev server's: Playwright answers every request to ORIGIN itself,
 * serving `src/` as the dev server does (with the import map of
 * `src/index.html`, so the modules resolve their `#` aliases as in the
 * sandbox), each recorded clip's Snapshots at `/__clip/<name>.bin`, and
 * this folder's page-side modules at `/__diag/<file>.js`. So
 * the dev server need not run, and a concurrent save cannot reload the page.
 * @module scripts/diag/audioClipsPage
 */
import { readFileSync } from 'node:fs';
import { extname } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The page origin; never on the network (every request is fulfilled here). */
export const ORIGIN = 'http://qas-audio-clips.test';
const SRC = new URL('../../src/', import.meta.url);
/** This folder: its page-side modules (`audioClipsTaps.js`) are served at `/__diag/`. */
const DIAG = new URL('./', import.meta.url);
const TYPES = { '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css' };

/** The `<script type="importmap">` of the sandbox page. */
function importMap() {
  const html = readFileSync(new URL('index.html', SRC), 'utf8');
  const m = html.match(/<script type="importmap">([\s\S]*?)<\/script>/);
  if (!m) throw new Error('src/index.html has no import map');
  return m[1];
}

/**
 * A page of `browser` serving `src/` and the clips' Snapshot bytes.
 * @param {import('playwright').Browser} browser
 * @param {Map<string, { data: Float64Array }>} clips  name → recording
 * @returns {Promise<{ page: import('playwright').Page, problems: string[] }>}
 */
export async function openClipPage(browser, clips) {
  const page = await browser.newPage();
  /** @type {string[]} */
  const problems = [];
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') problems.push(`console: ${m.text()}`);
  });
  const doc = `<!doctype html><meta charset="utf-8"><title>audio clips</title>
<script type="importmap">${importMap()}</script>`;
  await page.route(`${ORIGIN}/**`, (route) => {
    const path = decodeURIComponent(new URL(route.request().url()).pathname);
    if (path === '/') return route.fulfill({ contentType: 'text/html', body: doc });
    const clip = path.match(/^\/__clip\/([\w-]+)\.bin$/);
    if (clip) {
      const rec = clips.get(clip[1]);
      if (!rec?.data) return route.fulfill({ status: 404, body: '' });
      const { buffer, byteOffset, byteLength } = rec.data;
      const body = Buffer.from(buffer, byteOffset, byteLength);
      return route.fulfill({ contentType: 'application/octet-stream', body });
    }
    const diag = path.match(/^\/__diag\/([\w-]+\.js)$/);
    const file = diag ? new URL(diag[1], DIAG) : new URL(`.${path}`, SRC);
    if (!diag && !file.href.startsWith(SRC.href)) return route.fulfill({ status: 403, body: '' });
    try {
      const body = readFileSync(fileURLToPath(file));
      return route.fulfill({ contentType: TYPES[extname(path)] ?? 'text/plain', body });
    } catch (e) {
      problems.push(`not served: ${path} (${e?.code ?? e})`);
      return route.fulfill({ status: 404, body: '' });
    }
  });
  await page.goto(`${ORIGIN}/`, { waitUntil: 'load' });
  return { page, problems };
}
