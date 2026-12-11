/**
 * Full_Tier JSON → the Nuclide_Page_Data `src/data/nuclidesFull.json` (task
 * 11.1, design Component 14, Req 26.4, 26.6), which the Inspector fetches
 * once when a composition has no `src/data/nuclides.js` row (task 11.6).
 * `{ v, source, cols, flags, rows }`, one row per line: `[z, n, iso, flags,
 * halfLife, modes]` with the flags as the kernel's bits, the half-life as
 * "<text> <unit>" (null when stable or none) and `modes` a flat
 * `[kind, branchText, …]` list with the branches kept as the source text.
 * The half-life uncertainty is left out (it stays in the reference JSON):
 * with it the file is 210 KB, over the 192 KB budget (Req 26.6).
 * @module scripts/tables/subatomic/emitFullPage
 */
import { rowFlags } from './emitFullBin.js';
import { FLAG } from './fullLayout.js';

export const PAGE_COLS = ['z', 'n', 'iso', 'flags', 'halfLife', 'modes'];

/** One page row of a Full_Tier JSON row. @param {any[]} r */
export function pageRow(r) {
  const [z, n, iso, , , , , [text, unit]] = r;
  const f = rowFlags(r);
  const hl = f & FLAG.STABLE || text === null ? null : unit ? `${text} ${unit}` : text;
  return [z, n, iso, f, hl, r[9].flatMap((/** @type {any[]} */ m) => [m[0], m[1]])];
}

/**
 * @param {any} doc - parsed Full_Tier JSON
 * @returns {string}
 */
export function emitFullPage(doc) {
  const head = {
    v: doc.version,
    source: 'Generated from reference/nuclides.full.v1.json (NUBASE2020, AME2020); do not edit.',
    cols: PAGE_COLS,
    flags: FLAG,
  };
  const rows = doc.nuclides.map((/** @type {any[]} */ r) => JSON.stringify(pageRow(r)));
  return `${JSON.stringify(head).slice(0, -1)},"rows":[\n${rows.join(',\n')}\n]}\n`;
}
