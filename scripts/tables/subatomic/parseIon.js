/**
 * Readers of the Ionization_Table sources (subatomic-expansion task 3.17,
 * Req 30.1, 30.2): the NIST ASD ionization-energy CSV and the committed
 * Ning–Lu 2022 transcription. Numbers stay the sources' decimal strings. Pure.
 * @module scripts/tables/subatomic/parseIon
 */

/** The header line of the NIST ASD CSV (`format=2`, eV, charge and uncertainty columns). */
export const NIST_HEADER =
  'At. num,Ion Charge,Prefix,Ionization Energy (a) (eV),Suffix,Uncertainty (b) (eV),';
const DEC = /^\d+(\.\d+)?$/;
const MARKS = { '': '', '[': '[]', '(': '()' };

/**
 * @typedef {{ z: number, q: number, ev: string | null, unc: string | null,
 *   mark: '' | '[]' | '()' }} NistRow
 *   One NIST ASD stage: the ion of element z with charge q, its energy and
 *   uncertainty in eV (null when the row is blank), and its mark.
 */

/**
 * The stages of the NIST ASD CSV, in file order. Each data line is six
 * Excel-style cells `"=""…"""` and a trailing comma; the notes after them
 * are skipped. Throws on a header, a cell or a mark it does not know.
 * @param {string} text
 * @returns {NistRow[]}
 */
export function parseNist(text) {
  const lines = text.split('\n').map((l) => l.replace(/\r$/, ''));
  if (lines[0] !== NIST_HEADER) throw new Error(`NIST ASD CSV: header ${JSON.stringify(lines[0])}`);
  /** @type {NistRow[]} */
  const rows = [];
  for (const [i, line] of lines.entries()) {
    if (i === 0 || !line.startsWith('"')) continue;
    const m = line.match(/^("=""[^"]*""",){6}$/);
    if (!m) throw new Error(`NIST ASD CSV line ${i + 1}: ${line}`);
    const [z, q, pre, ev, suf, unc] = [...line.matchAll(/"=""([^"]*)"""/g)].map((c) => c[1]);
    const mark = MARKS[/** @type {keyof typeof MARKS} */ (pre)];
    const ok =
      /^\d+$/.test(z) && /^(0|\+\d+)$/.test(q) && mark !== undefined && (mark[1] ?? '') === suf;
    if (!ok || (ev && !DEC.test(ev)) || (unc && !DEC.test(unc)) || (!ev && (pre || unc)))
      throw new Error(`NIST ASD CSV line ${i + 1}: ${line}`);
    rows.push({ z: Number(z), q: Number(q), ev: ev || null, unc: unc || null, mark });
  }
  return rows;
}

/**
 * Split one CSV line, with double-quoted fields that may hold commas.
 * @param {string} line
 */
function splitCsv(line) {
  const out = [];
  let cur = '';
  let quoted = false;
  for (const ch of line) {
    if (ch === '"') quoted = !quoted;
    else if (ch === ',' && !quoted) {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

/** Columns of the Ning–Lu transcription. */
export const EA_COLUMNS = ['z', 'symbol', 'status', 'ea_ev', 'ea_cm', 'method', 'refs', 'where'];

/**
 * The rows of the Ning–Lu 2022 transcription (`#` comment lines skipped), as
 * objects keyed by `EA_COLUMNS`. Throws on a header or a field count it does
 * not expect.
 * @param {string} text
 * @returns {Record<string, string>[]}
 */
export function parseEaCsv(text) {
  const lines = text.split('\n').map((l) => l.replace(/\r$/, ''));
  const [head, ...rows] = lines.filter((l) => l.trim() && !l.startsWith('#'));
  if (head !== EA_COLUMNS.join(',')) throw new Error(`EA CSV: header ${JSON.stringify(head)}`);
  return rows.map((l, i) => {
    const cells = splitCsv(l);
    if (cells.length !== EA_COLUMNS.length) throw new Error(`EA CSV row ${i + 1}: ${l}`);
    return Object.fromEntries(EA_COLUMNS.map((k, j) => [k, cells[j]]));
  });
}

/**
 * A value as the paper prints it, `0.754203832(4)`, `0.636`, `<0.005` or
 * `<0`: the value and the uncertainty as decimal strings (the parenthesis is
 * the uncertainty in the last digits: 4 → 0.000000004), and the limit.
 * Null for an empty field.
 * @param {string} s
 * @returns {{ value: string, unc: string | null, limit: '' | '<' } | null}
 */
export function paperValue(s) {
  if (!s) return null;
  const m = s.match(/^(<?)(\d+(?:\.(\d+))?)(?:\((\d+)\))?$/);
  if (!m) throw new Error(`EA value ${JSON.stringify(s)}`);
  const [, limit, value, frac = '', u] = m;
  let unc = null;
  if (u !== undefined) {
    const digits = u.padStart(frac.length + 1, '0');
    const cut = digits.length - frac.length;
    unc = frac.length ? `${digits.slice(0, cut)}.${digits.slice(cut)}` : u;
    unc = unc.replace(/^0+(?=\d)/, '');
  }
  return { value, unc, limit: /** @type {'' | '<'} */ (limit) };
}
