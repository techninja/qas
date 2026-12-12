#!/usr/bin/env node
/**
 * Element_Display_Record build (subatomic-expansion task 11.7, design
 * Component 15, Req 28.1, 28.2).
 *
 * Usage:
 *   node scripts/tables/elements/build.js            # fetch PAL.java when not cached, write the modules
 *   node scripts/tables/elements/build.js --offline  # use the cache only (no network)
 *   node scripts/tables/elements/build.js --refresh  # download PAL.java again
 *
 * Reads Jmol's CPK colours (`PAL.argbsCpk`, Jmol-SwingJS 709fd54, cached in
 * `.check/tables/elements/sources/`), the Pyykkö–Atsumi single-bond radii
 * (`pyykko2009.csv`) and the IUPAC names (`iupacNames.csv`), and writes
 * `src/data/elementsAll.js`, `elementsAllP1to5.js` and `elementsAllP6to7.js`.
 * Exits 1 on any problem (a missing row, a symbol that is not the kernel's,
 * an unreadable colour), writing nothing.
 * @module scripts/tables/elements/build
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { relative } from 'node:path';
import { emitModules } from './emit.js';
import { parsePal } from './parse.js';
import { assemble } from './records.js';
import { NAMES_CSV, OUT, RADII_CSV, ROOT, fetchPal, palCached, readPal } from './sources.js';

const offline = process.argv.includes('--offline');
if (offline) {
  if (!palCached()) {
    console.error('build: --offline but PAL.java is not cached; run without --offline once');
    process.exit(1);
  }
} else {
  fetchPal({ refresh: process.argv.includes('--refresh') });
}
const pal = readPal();
const { records, errors } = assemble({
  colors: parsePal(pal.text),
  radiiText: readFileSync(RADII_CSV, 'utf8'),
  namesText: readFileSync(NAMES_CSV, 'utf8'),
});
if (errors.length) {
  for (const e of errors) console.error(`  ✗ ${e}`);
  console.error(`build: ${errors.length} problem(s); nothing written`);
  process.exit(1);
}
const out = emitModules(records, pal);
for (const k of /** @type {const} */ (['index', 'p1to5', 'p6to7'])) writeFileSync(OUT[k], out[k]);
const grey = records.filter((r) => r.note).map((r) => r.symbol);
console.log(
  `build: ${records.length} Element_Display_Records (${records.length - grey.length} Jmol colours, ` +
    `no standard colour: ${grey.join(' ')}) → ${Object.values(OUT)
      .map((p) => relative(ROOT, p))
      .join(', ')}`,
);
