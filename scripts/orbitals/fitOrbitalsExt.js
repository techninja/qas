#!/usr/bin/env node
/**
 * Orbital_Fit_Builder extension (subatomic-expansion task 11.9, Req
 * 29.5–29.7): fits what the Composition_Clouds of Z up to 118 need beyond
 * the committed Orbital_Fits (extModules.js) with the same pipeline
 * (build.js, modules.js, emit.js), and writes `src/sim/splat/orbitalFitsExt.js`,
 * `orbitalDensityExt.js`, `orbitalShapes3_7d.js`, `orbitalShapes4d.js` and
 * `orbitalShapes4_2{,h,d}.js`. It never writes a module of `fitOrbitals.js`.
 *
 * Usage:
 *   node scripts/orbitals/fitOrbitalsExt.js           # fit and write the modules
 *   node scripts/orbitals/fitOrbitalsExt.js --check   # fit and compare, write nothing
 *
 * The d sets of n* = 3.7 and 4.0 come from a full `buildShapeSet`, whose s, p
 * and hybrids are the committed modules of those n*; they are rebuilt and
 * compared, never written, which checks that the extension runs the committed
 * pipeline. Exits 1 when a fit exceeds the Orbital_Fit_Bound, or under --check
 * when an extension module differs from a fresh build. Every step is seeded or
 * fixed, so two runs write byte-identical files.
 * @module scripts/orbitals/fitOrbitalsExt
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDensity, buildShapeSet } from './build.js';
import { format } from './emit.js';
import { EXT_BY, EXT_DENSITY, EXT_SHAPES, extDensityModule, extIndexModule } from './extModules.js';
import { ORBITAL_FIT_BOUND, groupTags, shapeModules } from './modules.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const check = process.argv.includes('--check');
const t0 = Date.now();
const secs = () => ((Date.now() - t0) / 1000).toFixed(0);
const family = (/** @type {string} */ form) =>
  form === 's' ? 's' : form[0] === 'p' ? 'p' : form[0] === 'd' ? 'd' : 'hybrid';
const pick = (/** @type {Record<string, any>} */ set, /** @type {(f: string) => boolean} */ has) =>
  Object.fromEntries(Object.entries(set).filter(([f]) => has(f)));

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

/** @type {{ file: string, text: string }[]} */
const files = [];
/** Committed modules rebuilt on the way (compared, never written). */
const rebuilt = [];
/** @type {[number, string[]][]} */
const tags = [];
for (const [ns, dOnly] of /** @type {[number, boolean][]} */ (EXT_SHAPES)) {
  const full = buildShapeSet(ns, true);
  const set = dOnly ? pick(full, (f) => f[0] === 'd') : full;
  const committed = pick(full, (f) => f[0] !== 'd');
  if (dOnly) rebuilt.push(...shapeModules(ns, committed));
  for (const [form, v] of Object.entries(set))
    (v.lobes ?? [v]).forEach((/** @type {{ error: number }} */ f, /** @type {number} */ k) =>
      note(`n*=${ns} ${form}${v.lobes ? `[${k}]` : ''}`, family(form), f.error),
    );
  const summary = Object.entries(set).map(
    ([f, v]) =>
      `${f} ${Math.max(...(v.lobes ?? [v]).map((/** @type {any} */ l) => l.error)).toFixed(4)}`,
  );
  console.log(`n* = ${ns}${dOnly ? ' (d)' : ''}: ${summary.join(', ')} (${secs()} s)`);
  files.push(...shapeModules(ns, set, EXT_BY));
  tags.push([ns, groupTags(Object.keys(set))]);
}
/** @type {Record<string, any>} */
const density = {};
for (const [sym, Z] of Object.entries(EXT_DENSITY)) {
  density[sym] = buildDensity(sym, Z);
  note(`${sym} density`, 'density', density[sym].error);
}
console.log(
  `Density_Mode: ${Object.entries(density)
    .map(([s, d]) => `${s} ${d.error.toFixed(4)}`)
    .join(', ')}`,
);
files.push(extDensityModule(density), extIndexModule(tags, worst));

if (over.length) {
  console.error(
    `✗ ${over.length} fit(s) above the Orbital_Fit_Bound ${ORBITAL_FIT_BOUND}:\n  ${over.join('\n  ')}`,
  );
  process.exit(1);
}
let stale = 0,
  bytes = 0;
/**
 * Compare a fresh module with its file and, unless --check, write it; a committed module
 * (`own` false) is only compared.
 * @param {{ file: string, text: string }} f @param {boolean} [own]
 */
async function emit(f, own = true) {
  const path = resolve(ROOT, f.file),
    text = await format(f.text, ROOT);
  if (own) bytes += Buffer.byteLength(text);
  const same = existsSync(path) && readFileSync(path, 'utf8') === text;
  if ((check || !own) && !same) {
    stale++;
    console.error(`✗ ${f.file} differs from a fresh build${own ? '' : ' (committed)'}`);
  } else if (!same) writeFileSync(path, text);
  const mark = same ? '=' : check || !own ? '≠' : '✎';
  console.log(
    `${mark} ${f.file} (${text.split('\n').length - 1} lines${own ? '' : ', committed'})`,
  );
}
for (const f of files) await emit(f);
for (const f of rebuilt) await emit(f, false);
console.log(
  `worst error per family: ${JSON.stringify(worst)}; ${(bytes / 1024).toFixed(1)} KB; ${secs()} s`,
);
if (stale) process.exit(1);
