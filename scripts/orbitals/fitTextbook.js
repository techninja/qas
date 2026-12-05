#!/usr/bin/env node
/**
 * Textbook_Lobe fit builder (canvas-first-ui task 25.1, Req 32.7): fits the
 * textbook lobe densities (textbook.js) with the Orbital_Fit_Builder's own
 * pipeline and writes the second committed fit set
 * (`src/sim/splat/orbitalTextbookFits.js` and `orbitalShapesTextbook*.js`).
 *
 * Usage:
 *   node scripts/orbitals/fitTextbook.js           # fit and write the modules
 *   node scripts/orbitals/fitTextbook.js --check   # fit and compare, write nothing
 *
 * Exits 1 when a fit of any shape family (p, hybrid, d) exceeds the
 * Orbital_Fit_Bound, or under --check when the committed modules differ from
 * a fresh build. Every step is seeded or fixed, so two runs write
 * byte-identical files (about a minute and a half on one core).
 * @module scripts/orbitals/fitTextbook
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { format } from './emit.js';
import { ORBITAL_FIT_BOUND } from './modules.js';
import { buildTextbookSet } from './textbook.js';
import { textbookModules } from './textbookModules.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const check = process.argv.includes('--check');
const t0 = Date.now();
const family = (/** @type {string} */ form) =>
  form[0] === 'p' ? 'p' : form[0] === 'd' ? 'd' : 'hybrid';

const set = buildTextbookSet();
/** @type {Record<string, number>} */
const worst = { p: 0, hybrid: 0, d: 0 };
/** @type {string[]} */
const over = [];
for (const [form, v] of Object.entries(set))
  (v.lobes ?? [v]).forEach((/** @type {{ error: number }} */ f, /** @type {number} */ k) => {
    worst[family(form)] = Math.max(worst[family(form)], f.error);
    if (!(f.error <= ORBITAL_FIT_BOUND)) over.push(`${form}[${k}]: ${f.error.toFixed(4)}`);
  });
const summary = Object.entries(set).map(([f, v]) => `${f} ${(v.lobes?.[0] ?? v).error.toFixed(4)}`);
console.log(`Textbook_Lobe: ${summary.join(', ')} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
if (over.length) {
  console.error(
    `✗ ${over.length} fit(s) above the Orbital_Fit_Bound ${ORBITAL_FIT_BOUND}:\n  ${over.join('\n  ')}`,
  );
  process.exit(1);
}
let stale = 0;
for (const f of textbookModules(set, worst)) {
  const path = resolve(ROOT, f.file),
    text = await format(f.text, ROOT);
  const same = existsSync(path) && readFileSync(path, 'utf8') === text;
  if (check && !same) {
    stale++;
    console.error(`✗ ${f.file} differs from a fresh build`);
  } else if (!check && !same) writeFileSync(path, text);
  console.log(`${same ? '=' : check ? '≠' : '✎'} ${f.file} (${text.split('\n').length - 1} lines)`);
}
console.log(
  `worst error per family: ${JSON.stringify(worst)}; ${((Date.now() - t0) / 1000).toFixed(0)} s`,
);
if (stale) process.exit(1);
