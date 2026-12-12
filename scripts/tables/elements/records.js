/**
 * The 118 Element_Display_Records from their sources, with the checks of
 * Req 28.1 and 28.2 (subatomic-expansion task 11.7). Pure.
 *
 * - symbol and name: `iupacNames.csv`; each symbol must equal the kernel's
 *   `composition::SYMBOLS` (the page copy `#sim/nuclideFormat.js::SYMBOLS`).
 * - colour: Jmol's CPK colour of Z where `PAL.argbsCpk` has one, else the
 *   Unsupported_Fallback grey with the note "no standard colour" (Z 110–118
 *   at the pinned commit). Jmol's symbol comment must name the same element.
 * - radiusPm: `pyykko2009.csv`, an integer number of pm.
 * @module scripts/tables/elements/records
 */
import { SYMBOLS } from '#sim/nuclideFormat.js';
import { readCsv } from './parse.js';
import { FALLBACK_GREY, NO_STANDARD_COLOUR } from './sources.js';

/** Number of elements. */
export const Z_MAX = 118;

/**
 * @typedef {{ z: number, symbol: string, name: string, color: string,
 *   radiusPm: number, note: string | null }} DisplayRecord
 */

/**
 * The rows of a committed CSV with its expected header, checked to run
 * Z = 1…118 with the kernel's symbols.
 * @param {string} text @param {string[]} header @param {string} file @param {string[]} errs
 */
function rowsByZ(text, header, file, errs) {
  const csv = readCsv(text);
  if (csv.header.join(',') !== header.join(','))
    errs.push(`${file}: header ${csv.header.join(',')} (want ${header.join(',')})`);
  if (!csv.comments.length) errs.push(`${file}: no source citation in its # header`);
  if (csv.rows.length !== Z_MAX) errs.push(`${file}: ${csv.rows.length} rows (want ${Z_MAX})`);
  csv.rows.forEach(([z, symbol], i) => {
    if (Number(z) !== i + 1 || symbol !== SYMBOLS[i + 1])
      errs.push(`${file}: row ${i + 1} is ${z},${symbol} (want ${i + 1},${SYMBOLS[i + 1]})`);
  });
  return csv.rows;
}

/**
 * Assemble the records.
 * @param {{ colors: { z: number, symbol: string, color: string }[],
 *   radiiText: string, namesText: string }} src
 *   `colors`: Jmol's entries (`parsePal`), or the committed module's when the
 *   cache is absent (`check.js`)
 * @returns {{ records: DisplayRecord[], errors: string[] }}
 */
export function assemble({ colors, radiiText, namesText }) {
  const errors = [];
  const names = rowsByZ(namesText, ['Z', 'symbol', 'name'], 'iupacNames.csv', errors);
  const radii = rowsByZ(radiiText, ['Z', 'symbol', 'r1_pm'], 'pyykko2009.csv', errors);
  const byZ = new Map();
  for (const c of colors) {
    if (c.symbol !== SYMBOLS[c.z]) errors.push(`colour of Z ${c.z} is labelled ${c.symbol}`);
    if (!/^#[0-9a-f]{6}$/.test(c.color)) errors.push(`colour of Z ${c.z}: ${c.color}`);
    byZ.set(c.z, c.color);
  }
  /** @type {DisplayRecord[]} */
  const records = [];
  for (let z = 1; z <= Z_MAX; z++) {
    const name = names[z - 1]?.[2] ?? '';
    const radiusPm = Number(radii[z - 1]?.[2]);
    if (!/^[A-Z][a-z]+$/.test(name)) errors.push(`Z ${z}: name "${name}"`);
    if (!Number.isInteger(radiusPm) || radiusPm < 20 || radiusPm > 300)
      errors.push(`Z ${z}: radius ${radii[z - 1]?.[2]} pm`);
    const color = byZ.get(z);
    records.push({
      z,
      symbol: SYMBOLS[z],
      name,
      color: color ?? FALLBACK_GREY,
      radiusPm,
      note: color ? null : NO_STANDARD_COLOUR,
    });
  }
  return { records, errors };
}
