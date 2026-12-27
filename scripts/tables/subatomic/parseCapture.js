/**
 * Reader of the NCNR "Neutron scattering lengths and cross sections" page
 * (subatomic-expansion task 3.22, Req 31.3): the rows of its data table and
 * the absorption cell (column 8, barns at 2200 m/s). Numbers stay the page's
 * decimal text. Pure.
 *
 * Parse rules for column 8:
 * - `0.3326`: a value with no stated uncertainty. The hand transcription
 *   kept only the uncertainties Sears printed with a decimal point and
 *   dropped the last-digit ones (`6.15(6)` in Sears is `6.15` here).
 * - `18.1(1.5)`, `5333.(7.)`, `89.7(1.)`: the parenthesis, which always has a
 *   decimal point in this column, is the uncertainty in barns. A trailing
 *   point is dropped from both numbers (`5333.(7.)` is 5333 ± 7).
 * - `<8.` or `<8`: an upper limit, with no uncertainty.
 * - `---`: no value.
 * Anything else throws, so a changed page cannot be read silently.
 * @module scripts/tables/subatomic/parseCapture
 */

/** The data table's column headers, in order. */
export const NCNR_HEADERS = [
  'Isotope',
  'conc',
  'Coh b',
  'Inc b',
  'Coh xs',
  'Inc xs',
  'Scatt xs',
  'Abs xs',
];
const NUM = String.raw`\d+(?:\.\d*)?`;
const ABS = new RegExp(String.raw`^(<?)(${NUM})(?:\((${NUM})\))?$`);
const trimPoint = (/** @type {string} */ s) => s.replace(/\.$/, '');

/**
 * @typedef {{ value: string, unc: string | null, limit: '' | '<' }} AbsValue
 */

/**
 * One column-8 cell as its value, uncertainty in barns and limit, or null
 * for `---`.
 * @param {string} text
 * @returns {AbsValue | null}
 */
export function parseAbs(text) {
  if (text === '---') return null;
  const m = text.match(ABS);
  if (!m) throw new Error(`NCNR absorption ${JSON.stringify(text)}: unknown form`);
  const [, limit, value, unc] = m;
  if (unc !== undefined && !unc.includes('.'))
    throw new Error(`NCNR absorption ${JSON.stringify(text)}: last-digit uncertainty`);
  if (limit && unc !== undefined)
    throw new Error(`NCNR absorption ${JSON.stringify(text)}: a limit with an uncertainty`);
  return {
    value: trimPoint(value),
    unc: unc === undefined ? null : trimPoint(unc),
    limit: /** @type {'' | '<'} */ (limit),
  };
}

/**
 * @typedef {{ line: number, a: number | null, symbol: string, conc: string,
 *   abs: string }} NcnrRow
 *   One data row: its line in the page, the mass number (null for an element
 *   row), the element symbol, and the raw column-2 and column-8 cells.
 */

/**
 * The data rows of the page, in page order. The data table is the one after
 * `<table border=4>`; each row is one line of eight `<td>` cells ending in
 * `<tr>`. Throws on a header, a row shape or an isotope cell it does not know.
 * @param {string} html
 * @returns {NcnrRow[]}
 */
export function parseNcnr(html) {
  const start = html.indexOf('<table border=4>');
  const end = html.indexOf('</table>', start);
  if (start < 0 || end < 0) throw new Error('NCNR page: no data table');
  const lines = html.slice(0, end).split('\n');
  const first = html.slice(0, start).split('\n').length;
  const heads = [...html.slice(start, end).matchAll(/<th>\s*([^<]*?)\s*(?=<th>|<tr>)/g)];
  const names = heads.map((h) => h[1]);
  if (names.join('|') !== NCNR_HEADERS.join('|'))
    throw new Error(`NCNR page: headers ${JSON.stringify(names)}`);
  /** @type {NcnrRow[]} */
  const rows = [];
  for (let i = first; i < lines.length; i++) {
    const line = lines[i].replace(/\r$/, '');
    if (!line.startsWith('<td>')) continue;
    const cells = line.split('<td>').slice(1);
    const last = cells.length - 1;
    if (cells.length !== 8 || !/<tr>\s*$/.test(cells[last]))
      throw new Error(`NCNR page line ${i + 1}: ${cells.length} cells`);
    cells[last] = cells[last].replace(/<tr>\s*$/, '');
    const [iso, conc, , , , , , abs] = cells.map((c) => c.trim());
    const m = iso.match(/^(\d+)?([A-Z][a-z]?)$/);
    if (!m) throw new Error(`NCNR page line ${i + 1}: isotope ${JSON.stringify(iso)}`);
    rows.push({ line: i + 1, a: m[1] ? Number(m[1]) : null, symbol: m[2], conc, abs });
  }
  return rows;
}

/**
 * Column 2 of a row: `---` (a natural element of several isotopes), an
 * abundance in % (`100` for a mono-isotopic element), or a half-life
 * `(12.32 a)` / `(2.3E5 a)` in years for a radioisotope.
 * @param {string} text
 * @returns {{ kind: 'none' } | { kind: 'abundance', pct: number } |
 *   { kind: 'half_life', years: number }}
 */
export function parseConc(text) {
  if (text === '---') return { kind: 'none' };
  if (/^\d+(\.\d+)?$/.test(text)) return { kind: 'abundance', pct: Number(text) };
  const m = text.match(/^\((\d+(?:\.\d+)?(?:E\d+)?) a\)$/);
  if (m) return { kind: 'half_life', years: Number(m[1]) };
  throw new Error(`NCNR concentration ${JSON.stringify(text)}: unknown form`);
}
