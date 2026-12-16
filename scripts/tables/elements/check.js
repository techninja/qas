#!/usr/bin/env node
/**
 * Element_Display_Record check (subatomic-expansion task 11.7, Req 28.1,
 * 28.2). Runs in the Check_Command `spec` stage as the `tables elements`
 * extension of clearstack.spec.js (`node scripts/spec.js tables` runs it with
 * the Nuclide_Table check). Never needs the network.
 *
 *   1. With `PAL.java` cached: rebuild the three modules in memory from it and
 *      the committed CSVs, and compare them byte for byte with
 *      `src/data/elementsAll.js`, `elementsAllP1to5.js` and `elementsAllP6to7.js`.
 *   2. Without it: rebuild them from the committed CSVs and the colours and
 *      `PAL.java` metadata the committed module carries, and compare. That
 *      checks every symbol, name, radius, note and the layout, but not the
 *      colours against Jmol, and says so.
 *
 * Either way the Placement_Defaults (task 13.7) are re-derived from the
 * committed `reference/nuclides.full.v1.json` by `placement.js`, so a row
 * whose `place` differs from its rule fails.
 *
 * Exits 1 on any problem.
 * @module scripts/tables/elements/check
 */
import { existsSync, readFileSync } from 'node:fs';
import { relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { emitModules } from './emit.js';
import { parsePal } from './parse.js';
import { readFullTier, withPlacement } from './placement.js';
import { assemble } from './records.js';
import { NAMES_CSV, OUT, RADII_CSV, ROOT, palCached, readPal } from './sources.js';

const rel = (/** @type {string} */ p) => relative(ROOT, p);
/** First differing line of two texts. @param {string} a @param {string} b */
function firstDiff(a, b) {
  const [x, y] = [a.split('\n'), b.split('\n')];
  const k = x.findIndex((l, i) => l !== y[i]);
  const i = k < 0 ? Math.min(x.length, y.length) : k;
  return `line ${i + 1}: ${JSON.stringify(x[i] ?? '<end>')} ≠ ${JSON.stringify(y[i] ?? '<end>')}`;
}

/** Colours and `PAL.java` metadata: the cache's, else the committed module's. */
async function colourSource() {
  if (palCached()) {
    const pal = readPal();
    return { colors: parsePal(pal.text), pal, from: 'the cached PAL.java' };
  }
  const m = await import(pathToFileURL(OUT.index).href);
  const { COL, ELEMENTS_ALL, SOURCES } = m;
  const colors = ELEMENTS_ALL.filter((/** @type {any[]} */ r) => r[COL.NOTE] === undefined).map(
    (/** @type {any[]} */ r) => ({ z: r[COL.Z], symbol: r[COL.SYMBOL], color: r[COL.COLOR] }),
  );
  console.log('check: PAL.java not cached; colours not compared with Jmol (build.js fetches it)');
  return { colors, pal: SOURCES.color, from: 'the committed colours' };
}

const errs = [];
const missing = Object.values(OUT).filter((p) => !existsSync(p));
for (const p of missing) errs.push(`${rel(p)} missing`);
let from = '';
if (!missing.length) {
  try {
    const src = await colourSource();
    from = src.from;
    const base = assemble({
      colors: src.colors,
      radiiText: readFileSync(RADII_CSV, 'utf8'),
      namesText: readFileSync(NAMES_CSV, 'utf8'),
    });
    // The Placement_Defaults, re-derived from the committed Full_Tier (task 13.7).
    const { records, errors } = withPlacement(base.records, readFullTier());
    errs.push(...base.errors, ...errors);
    const want = emitModules(records, src.pal);
    for (const k of /** @type {const} */ (['index', 'p1to5', 'p6to7'])) {
      const got = readFileSync(OUT[k], 'utf8');
      if (got !== want[k])
        errs.push(`${rel(OUT[k])} differs from a rebuild (${firstDiff(got, want[k])})`);
    }
  } catch (e) {
    errs.push(`rebuild failed: ${/** @type {Error} */ (e).message}`);
  }
}
if (errs.length) {
  for (const e of errs) console.error(`  ✗ ${e}`);
  console.error(`check: ${errs.length} problem(s) in the Element_Display_Records`);
  process.exit(1);
}
console.log(`check: Element_Display_Records OK (${rel(OUT.index)} and its halves ↔ ${from})`);
