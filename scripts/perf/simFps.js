#!/usr/bin/env node
/**
 * Measure sim steps/s and render fps in the sandbox page with Playwright.
 *
 *   node scripts/perf/simFps.js [url=http://localhost:6342/sandbox] [--scenes=knallgas_3d,water_liquid]
 *     [--seconds=5] [--slow-render=50] [--speed=max] [--headed]
 *
 * Sim steps/s is the rate of the kernel frame counter (Observables FRAME, read
 * through `wasmObs()` from `/sim/wasmBridge.js`), render fps the rate of
 * `requestAnimationFrame` callbacks in the page. `--slow-render=MS` adds a
 * busy loop of MS ms to every rAF tick, to show whether a slow renderer slows
 * the sim. `--speed` sets the worker sim speed (ignored by builds without it).
 * Prints one JSON line per scene and render load.
 */
import { chromium } from 'playwright';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=')[1] ?? d;
const url =
  process.argv.slice(2).find((a) => !a.startsWith('--')) ?? 'http://localhost:6342/sandbox';
const scenes = arg('scenes', 'knallgas_3d,water_liquid').split(',');
const seconds = Number(arg('seconds', 5));
const slow = Number(arg('slow-render', 0));
const speed = arg('speed', 'max');

const browser = await chromium.launch({ headless: !process.argv.includes('--headed') });
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(
  async () => {
    const b = await import('/sim/wasmBridge.js');
    return b.wasmReady();
  },
  null,
  { timeout: 30000 },
);

for (const scene of scenes) {
  for (const load of slow > 0 ? [0, slow] : [0]) {
    const r = await page.evaluate(
      async ({ scene, seconds, load, speed }) => {
        const ex = await import('/sim/experiments.js');
        const br = await import('/sim/wasmBridge.js');
        await ex.loadClassicExperiment(scene);
        const client = br.simClient?.();
        if (client && speed) client.setSpeed(speed === 'max' ? Infinity : Number(speed));
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        await sleep(1000);
        let stop = false;
        let ticks = 0;
        const tick = () => {
          if (stop) return;
          ticks++;
          if (load > 0) {
            const t = performance.now();
            while (performance.now() - t < load);
          }
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
        await sleep(300);
        const f0 = br.wasmObs()?.[0] ?? 0;
        const t0 = performance.now();
        const k0 = ticks;
        await sleep(seconds * 1000);
        const f1 = br.wasmObs()?.[0] ?? 0;
        const t1 = performance.now();
        const k1 = ticks;
        stop = true;
        const dt = (t1 - t0) / 1000;
        return {
          scene,
          atoms: (await import('/store/SimState.js')).default.atoms.length,
          slowRenderMs: load,
          simStepsPerSec: +((f1 - f0) / dt).toFixed(1),
          renderFps: +((k1 - k0) / dt).toFixed(1),
          worker: Boolean(client),
        };
      },
      { scene, seconds, load, speed },
    );
    console.log(JSON.stringify(r));
  }
}
if (errors.length) console.log('console errors:', JSON.stringify(errors.slice(0, 10)));
await browser.close();
