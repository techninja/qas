#!/usr/bin/env node
/**
 * Complexity_Script: measure render P95 and sim fps for every catalog entry,
 * fit the estimate coefficients, and write src/data/complexityRatings.json.
 *
 *   node scripts/labs/measureComplexity.js [url] [--only=a,b]
 *     [--seconds=3] [--trials=2] [--headed]
 *
 * Checks the URL first; exits 1 when unreachable. Never starts or stops a server.
 * @module scripts/labs/measureComplexity
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { fitCoefficients } from './complexityFit.js';
import { buildEntry, buildRatingsFile, roundCoeffs } from './complexityRecord.js';
import {
  waitBusiest,
  loadEntry,
  rendererPath,
  measureEntry,
  buildPaths,
} from './complexityMeasure.js';
import { installProbe, waitReady } from '../perf/perfProbe.js';
import { referenceDevice } from '../perf/perfDevice.js';

const ROOT = resolve(fileURLToPath(import.meta.url), '../../..');
const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const url =
  (process.argv.slice(2).find((a) => !a.startsWith('--')) ?? 'http://localhost:6342/sandbox') +
  '?live=off';
const only = arg('only', '').split(',').filter(Boolean);
const seconds = Number(arg('seconds', 3));
const trials = Number(arg('trials', 2));
const headed = process.argv.includes('--headed');
const OUT = resolve(ROOT, 'src/data/complexityRatings.json');

async function checkReachable(u) {
  try {
    const r = await fetch(u, { signal: AbortSignal.timeout(5000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
  } catch (e) {
    console.error(`[complexity] unreachable: ${u}\n  ${e.message}`);
    process.exit(1);
  }
}

const { EXPERIMENT_CATALOG } = await import(`${ROOT}/src/data/experimentCatalog.js`);
await checkReachable(url);

const catalog = only.length
  ? EXPERIMENT_CATALOG.filter((e) => only.includes(e.id))
  : EXPERIMENT_CATALOG;

console.log(`[complexity] ${catalog.length} entries, ${trials} trials × ${seconds} s`);

const browser = await chromium.launch({ headless: !headed });
const page = await browser.newPage({ viewport: { width: 1024, height: 768 } });
page.on('pageerror', (e) => console.error(`[complexity] pageerror: ${e.message}`));
await page.goto(url, { waitUntil: 'load' });
await waitReady(page);
await installProbe(page);
const device = await referenceDevice(browser, page, { headed });

const rawEntries = {};

for (const e of catalog) {
  const entry = {
    id: e.id,
    atoms: 0,
    autoTrigger: Boolean(e.trigger),
    subatomic: Boolean(e.decayClock || e.crossSection),
    layers: {
      subatomic: Boolean(e.decayClock || e.crossSection),
      config: 'baseline',
    },
  };
  try {
    entry.atoms = await loadEntry(page, entry);
    await waitBusiest(page, entry);
    const path = await rendererPath(page);
    const { renderP95Ms, simFps } = await measureEntry(page, {
      seconds,
      trials,
    });
    rawEntries[e.id] = {
      ...entry,
      simFps,
      paths: buildPaths(path, renderP95Ms),
    };
    console.log(`  ✓ ${e.id}  ${entry.atoms} atoms  ${path}  R=${renderP95Ms}ms  F=${simFps}fps`);
  } catch (err) {
    console.error(`  ✗ ${e.id}  ${err.message}`);
    rawEntries[e.id] = { ...entry, simFps: 0, paths: buildPaths('canvas', 0) };
  }
}

await browser.close();

const records = Object.values(rawEntries).filter((r) => r.simFps > 0);
const { render, sim, residuals } = fitCoefficients(records);
console.log('\n[complexity] fit residuals:', JSON.stringify(residuals, null, 2));

const entries = {};
for (const [id, raw] of Object.entries(rawEntries)) entries[id] = buildEntry(raw);

const model = {
  render: {
    canvas: roundCoeffs(render.canvas),
    'splat-canvas': roundCoeffs(render['splat-canvas']),
    webgpu: roundCoeffs(render.webgpu),
  },
  sim: roundCoeffs(sim),
};

const file = buildRatingsFile({ device, entries, model });
mkdirSync(resolve(ROOT, 'src/data'), { recursive: true });
writeFileSync(OUT, `${JSON.stringify(file, null, 2)}\n`);
console.log(`\n[complexity] written: ${OUT}`);
process.exit(0);
