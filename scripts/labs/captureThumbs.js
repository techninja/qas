#!/usr/bin/env node
/**
 * Thumbnail_Script: capture a WebP thumbnail for every Experiment_Catalog
 * entry and write them to src/data/thumbs/<id>.webp.
 *
 *   node scripts/labs/captureThumbs.js [url] [--only=a,b] [--headed]
 *
 * - Loads each entry via loadClassicExperiment with autoTrigger when the
 *   scene has an ignition, waits for the capture frame, hides all overlays,
 *   and screenshots #canvasContainer.
 * - Encodes to WebP ≤ 40 KB at 400×250 px.
 * - Checks the URL first; exits 1 when unreachable.
 * - Never starts or stops a server.
 * @module scripts/labs/captureThumbs
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { buildPlan, filterPlan, HIDE_OVERLAY_CSS } from './thumbPlan.js';
import { encodeThumb, THUMB_W, THUMB_H, THUMB_MAX_BYTES } from './thumbEncode.js';
import { waitReady } from '../perf/perfProbe.js';

const ROOT = resolve(fileURLToPath(import.meta.url), '../../..');
const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const url =
  (process.argv.slice(2).find((a) => !a.startsWith('--')) ?? 'http://localhost:6342/sandbox') +
  '?live=off';
const only = arg('only', '').split(',').filter(Boolean);
const headed = process.argv.includes('--headed');
const OUT = resolve(ROOT, 'src/data/thumbs');

async function checkReachable(u) {
  try {
    const r = await fetch(u, { signal: AbortSignal.timeout(5000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
  } catch (e) {
    console.error(`[thumbs] unreachable: ${u}\n  ${e.message}`);
    process.exit(1);
  }
}

/** Load a scene and wait until the bridge client is ready with atoms. */
async function loadAndWait(page, id, autoTrigger) {
  await page.evaluate(
    async ({ id: sceneId, autoTrigger: at }) => {
      const { loadClassicExperiment } = await import('/sim/experiments.js');
      await loadClassicExperiment(sceneId, { autoTrigger: at, frame: true });
    },
    { id, autoTrigger },
  );
  // Wait for the bridge client to be non-null and have atoms
  await page.waitForFunction(
    async () => {
      const { bridge } = await import('/sim/wasmBridgeState.js');
      return bridge.client !== null && (bridge.client.latest()?.atoms?.length ?? 0) > 0;
    },
    { timeout: 15000 },
  );
}

/** Wait until the sim has reached `frame` by polling the latest snapshot. */
async function waitForFrame(page, frame) {
  await page.waitForFunction(
    (f) => {
      const P = window.__perf;
      return P ? P.frames.length > 0 && P.frames[P.frames.length - 1].cmdSeq >= 0 : false;
    },
    frame,
    { timeout: 10000 },
  );
  // Pause the sim
  await page.evaluate(async () => {
    const { bridge } = await import('/sim/wasmBridgeState.js');
    bridge.client?.pause(true);
  });
}

const { EXPERIMENT_CATALOG } = await import(`${ROOT}/src/data/experimentCatalog.js`);
await checkReachable(url);
mkdirSync(OUT, { recursive: true });

const plan = filterPlan(buildPlan(EXPERIMENT_CATALOG), only);
console.log(`[thumbs] ${plan.length} entries → ${OUT}`);

const browser = await chromium.launch({ headless: !headed });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.on('pageerror', (e) => console.error(`[thumbs] pageerror: ${e.message}`));
await page.goto(url, { waitUntil: 'load' });
await waitReady(page);

let ok = 0;
let fail = 0;

for (const entry of plan) {
  try {
    await loadAndWait(page, entry.id, entry.autoTrigger);
    // Let the sim run to the capture frame
    await page.waitForTimeout(entry.frame * (1000 / 60));
    await page.evaluate(async () => {
      const { bridge } = await import('/sim/wasmBridgeState.js');
      bridge.client?.pause(true);
    });

    // Hide overlays and screenshot
    await page.addStyleTag({ content: HIDE_OVERLAY_CSS });
    const el = page.locator('#canvasContainer');
    const pngBuf = await el.screenshot({ type: 'png' });
    const pngUrl = `data:image/png;base64,${pngBuf.toString('base64')}`;

    const { dataUrl, bytes, quality } = await page.evaluate(encodeThumb, {
      pngUrl,
      w: THUMB_W,
      h: THUMB_H,
      maxBytes: THUMB_MAX_BYTES,
    });

    // Remove the overlay style for the next entry
    await page.evaluate(() => {
      document.querySelectorAll('style').forEach((s) => {
        if (s.textContent?.includes('experiment-chip')) s.remove();
      });
    });

    // Unpause for next load
    await page.evaluate(async () => {
      const { bridge } = await import('/sim/wasmBridgeState.js');
      bridge.client?.pause(false);
    });

    const b64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
    writeFileSync(resolve(OUT, `${entry.id}.webp`), Buffer.from(b64, 'base64'));
    console.log(`  ✓ ${entry.id}  ${bytes} B  q=${quality.toFixed(2)}`);
    ok++;
  } catch (e) {
    console.error(`  ✗ ${entry.id}  ${e.message}`);
    fail++;
    // Reload the page to recover from a broken state
    try {
      await page.goto(url, { waitUntil: 'load' });
      await waitReady(page);
    } catch (_) {
      // ignore recovery errors
    }
  }
}

await browser.close();
console.log(`\n[thumbs] done: ${ok} ok, ${fail} failed`);
process.exit(fail > 0 ? 1 : 0);
