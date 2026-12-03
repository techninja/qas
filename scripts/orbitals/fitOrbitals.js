#!/usr/bin/env node
/**
 * Orbital_Fit_Builder (canvas-first-ui task 21.1, Req 30.1–30.5): fits the
 * illustrative orbital densities to anisotropic 3D Gaussian mixtures and
 * writes the committed Orbital_Fits modules (`src/sim/splat/orbitalFits.js`,
 * `orbitalShapes*.js`, `orbitalDensity.js`).
 *
 * Usage:
 *   node scripts/orbitals/fitOrbitals.js           # fit and write the modules
 *   node scripts/orbitals/fitOrbitals.js --check   # fit and compare, write nothing
 *
 * Exits 1 when a fit exceeds the Orbital_Fit_Bound, or under --check when the
 * committed modules differ from a fresh build. Every step is seeded or fixed,
 * so two runs write byte-identical files (a few minutes on one core).
 * @module scripts/orbitals/fitOrbitals
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { EL_SYMBOLS } from '#sim/elementTable.js';
import { buildDensity, buildShapeSet, requiredShapes } from './build.js';
import { format } from './emit.js';
import {
  ORBITAL_FIT_BOUND,
  densityModule,
  groupTags,
  indexModule,
  shapeModules,
} from './modules.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const check = process.argv.includes('--check');
const t0 = Date.now();
const family = (/** @type {string} */ form) =>
  form === 's' ? 's' : form[0] === 'p' ? 'p' : form[0] === 'd' ? 'd' : 'hybrid';

/** @type {Record<string, number>} */
const worst = { s: 0, p: 0, hybrid: 0, d: 0, density: 0 };
/** @type {string[]} */
const over = [];
const note = (
  /** @type {string} */ key,
  /** @type {string} */ fam,
  /** @type {number} */ error,
) => {
  worst[fam] = Math.max(worst[fam], error);
  if (!(error <= ORBITAL_FIT_BOUND)) over.push(`${key}: ${error.toFixed(4)}`);
};

const sets = requiredShapes();
const files = [];
/** @type {[number, string[]][]} */
const tags = [];
for (const [ns, withD] of sets) {
  const set = buildShapeSet(ns, withD);
  for (const [form, v] of Object.entries(set)) {
    const fits = v.lobes ?? [v];
    fits.forEach((f, k) =>
      note(`n*=${ns} ${form}${v.lobes ? `[${k}]` : ''}`, family(form), f.error),
    );
  }
  const summary = Object.entries(set).map(
    ([f, v]) => `${f} ${(v.lobes?.[0] ?? v).error.toFixed(4)}`,
  );
  console.log(`n* = ${ns}: ${summary.join(', ')} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  files.push(...shapeModules(ns, set));
  tags.push([ns, groupTags(Object.keys(set))]);
}
/** @type {Record<string, any>} */
const density = {};
for (const sym of EL_SYMBOLS) {
  density[sym] = buildDensity(sym);
  note(`${sym} density`, 'density', density[sym].error);
}
console.log(
  `Density_Mode: ${EL_SYMBOLS.map((s) => `${s} ${density[s].error.toFixed(4)}`).join(', ')}`,
);
files.push(densityModule(density), indexModule(tags, worst));

if (over.length) {
  console.error(
    `✗ ${over.length} fit(s) above the Orbital_Fit_Bound ${ORBITAL_FIT_BOUND}:\n  ${over.join('\n  ')}`,
  );
  process.exit(1);
}
let stale = 0,
  bytes = 0;
for (const f of files) {
  const path = resolve(ROOT, f.file),
    text = await format(f.text, ROOT);
  bytes += Buffer.byteLength(text);
  const same = existsSync(path) && readFileSync(path, 'utf8') === text;
  if (check && !same) {
    stale++;
    console.error(`✗ ${f.file} differs from a fresh build`);
  } else if (!check && !same) writeFileSync(path, text);
  console.log(`${same ? '=' : check ? '≠' : '✎'} ${f.file} (${text.split('\n').length - 1} lines)`);
}
console.log(
  `worst error per family: ${JSON.stringify(worst)}; ${(bytes / 1024).toFixed(1)} KB; ${((Date.now() - t0) / 1000).toFixed(0)} s`,
);
if (stale) process.exit(1);
