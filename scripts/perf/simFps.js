#!/usr/bin/env node
/**
 * Perf harness: the canvas-first UI Performance_Budgets (Req 18) on the
 * Reference_Device, measured in the served sandbox page with Playwright.
 * It never starts or stops the server.
 *
 *   node scripts/perf/simFps.js [url=http://localhost:6342/sandbox]
 *     [--scenes=knallgas_3d,water_liquid] [--seconds=5] [--slow-render=50]
 *     [--trials=10] [--out=.check/perf/simFps-<stamp>.json] [--headed]
 *
 * - Render fps (Req 18.2, 18.3): drawn frames per second of the ~200-atom
 *   (≥ 60 fps) and ~400-atom (≥ 30 fps) reference scenes at 1× sim speed.
 * - Sim isolation (Req 18.4): the worker's steps/s (its snapshot frame
 *   counter) with and without a `--slow-render` ms busy-wait inside every
 *   render callback, at 1× and at max speed, on the ~200-atom scene.
 * - Interaction latency (Req 18.5): `--trials` rounds of tap (Selection),
 *   drag (Trap) and long-press (Slingshot) on the ~200-atom scene.
 * - Tracks and rays (subatomic Req 34.11, `perfTracks.js`, `perfRays.js`): the
 *   track pass at full rings, with a β⁻ source and γ sources, ≤ 2 ms, ≥ 57 fps.
 * Instruments: `perfProbe.js`; gestures: `perfGestures.js`; budgets and
 * tolerances: `perfBudgets.js`. Prints the Reference_Device and a budget
 * table, writes the JSON result to `--out`, and exits 1 when a budget fails.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { chromium } from 'playwright';
import * as B from './perfBudgets.js';
import { formatReport } from './perfFormat.js';
import { installProbe, loadScene, measureWindow, waitReady } from './perfProbe.js';
import { latencyTrials } from './perfGestures.js';
import { referenceDevice } from './perfDevice.js';
import { trackRows } from './perfTracks.js';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const url =
  process.argv.slice(2).find((a) => !a.startsWith('--')) ?? 'http://localhost:6342/sandbox';
const [light, heavy] = arg(
  'scenes',
  `${B.REFERENCE.scenes.light},${B.REFERENCE.scenes.heavy}`,
).split(',');
const seconds = Number(arg('seconds', 5));
const slowMs = Number(arg('slow-render', B.REFERENCE.slowRenderMs));
const trials = Number(arg('trials', 10));
const headed = process.argv.includes('--headed');
const stamp = new Date()
  .toISOString()
  .replace(/[-:]/g, '')
  .replace(/\.\d+Z$/, 'Z');
const out = arg('out', `.check/perf/simFps-${stamp}.json`);

const browser = await chromium.launch({ headless: !headed });
const page = await browser.newPage({
  viewport: B.REFERENCE.viewport,
  deviceScaleFactor: B.REFERENCE.deviceScaleFactor,
});
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));
await page.goto(url, { waitUntil: 'load' });
await waitReady(page);
await installProbe(page);
const device = await referenceDevice(browser, page, { headed });
const say = (s) => process.stderr.write(`[perf] ${s}\n`);
const rows = [];
const raw = { render: [], isolation: [], latency: null };

for (const [scene, target, req] of [
  [light, B.REFERENCE.fps.light, '18.2'],
  [heavy, B.REFERENCE.fps.heavy, '18.3'],
]) {
  const atoms = await loadScene(page, scene);
  say(`render fps: ${scene} (${atoms} atoms), ${seconds} s`);
  const m = { scene, atoms, ...B.summarize(await measureWindow(page, { seconds })) };
  raw.render.push(m);
  rows.push(B.checkFps(m, target, req));
}

await loadScene(page, light);
for (const speed of [1, 'max']) {
  say(`isolation: ${light} at speed ${speed}, render busy-wait 0 and ${slowMs} ms`);
  const base = B.summarize(await measureWindow(page, { seconds, speed }));
  const slowed = B.summarize(await measureWindow(page, { seconds, speed, slowMs }));
  const m = { scene: light, speed, slowMs, base, slowed };
  raw.isolation.push(m);
  rows.push(B.checkIsolation(m));
}

await loadScene(page, light);
say(`latency: ${trials} trials of tap, drag and long-press on ${light}`);
const lat = await latencyTrials(page, trials);
raw.latency = lat;
const col = (list, k) => list.map((r) => r[k]).filter((v) => v != null);
rows.push(
  B.checkLatency(
    'select',
    'Selection: tap → drawn',
    'frames',
    1,
    col(lat.select, 'frames'),
    col(lat.select, 'ms'),
  ),
  B.checkLatency(
    'trap.command',
    'Trap: drag → trap Command posted',
    'ms',
    B.FRAME_MS,
    col(lat.trap, 'cmdMs'),
  ),
  B.checkLatency(
    'trap.drawn',
    'Trap: drag → drawn with the Trap applied',
    'frames',
    1,
    col(lat.trap, 'frames'),
    col(lat.trap, 'ms'),
  ),
  B.checkLatency(
    'aim',
    'Slingshot: long-press → aim drawn',
    'frames',
    1,
    col(lat.aim, 'frames'),
    col(lat.aim, 'ms'),
  ),
);
say(`tracks (Req 34.11): a full Track_Buffer on ${light}; tritium_decay with a β⁻ source`);
const tracks = await trackRows(page, { seconds, light });
Object.assign(raw, { tracks: tracks.raw });
rows.push(...tracks.rows);
await browser.close();

const pass = B.allPass(rows);
const result = {
  tool: 'scripts/perf/simFps.js',
  at: new Date().toISOString(),
  url,
  referenceDevice: { ...device, definition: B.REFERENCE },
  settings: { seconds, slowRenderMs: slowMs, trials, scenes: { light, heavy } },
  budgets: rows,
  measurements: raw,
  consoleErrors: errors,
  pass,
};
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, `${JSON.stringify(result, null, 2)}\n`);
console.log(formatReport(device, rows, pass));
if (errors.length)
  console.log(`\nconsole errors (${errors.length}):\n  ${errors.slice(0, 10).join('\n  ')}`);
console.log(`\nresult: ${out}`);
process.exit(pass ? 0 : 1);
