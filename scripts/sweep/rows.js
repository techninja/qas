/**
 * Matrix_Row parsing of the CSV and JSONL files written by `qas_sim`
 * (split from parse.js; see that module for the row shape).
 * @module scripts/sweep/rows
 */
import { parseCsvRecords } from './csv.js';
export { parseCsvRecords };

/** Cell_Coordinates columns of the CSV, in `coords` order. */
export const COORD_COLUMNS = [
  'i_block',
  'i_scene',
  'i_preset',
  'i_seed',
  'i_bath',
  'i_gamma',
  'i_morse',
  'i_spark',
  'i_photon',
  'i_frames',
];

/** CSV columns kept as strings. */
const STRING_COLUMNS = new Set(['block', 'scene', 'preset', 'state_hash', 'status', 'error']);
/** CSV map-column prefixes (`bonds.H-O`, ...). */
const MAP_PREFIXES = ['bonds', 'formed', 'broken'];

// ── JSONL ─────────────────────────────────────────────────────────────────────

/**
 * Parse JSONL: one object per non-empty line.
 * @param {string} text
 * @returns {Record<string, any>[]}
 */
export function parseJsonl(text) {
  return text
    .split('\n')
    .filter((l) => l.trim())
    .map((l, i) => {
      try {
        return JSON.parse(l);
      } catch (e) {
        throw new Error(`jsonl line ${i + 1}: ${/** @type {Error} */ (e).message}`);
      }
    });
}

// ── CSV ───────────────────────────────────────────────────────────────────────

/**
 * `F:n;F:n` → `{F: n}`; empty → `{}`.
 * @param {string} s
 * @returns {Record<string, number>}
 */
export function parseProducts(s) {
  /** @type {Record<string, number>} */
  const out = {};
  if (!s) return out;
  for (const item of s.split(';')) {
    const k = item.lastIndexOf(':');
    if (k < 0) throw new Error(`products: bad item '${item}'`);
    out[item.slice(0, k)] = Number(item.slice(k + 1));
  }
  return out;
}

/**
 * Typed value of one scalar CSV field: empty → null, `spark_fired` →
 * boolean, string columns as-is, otherwise a number when the text is one.
 * @param {string} col
 * @param {string} v
 */
function scalar(col, v) {
  if (v === '') return null;
  if (STRING_COLUMNS.has(col)) return v;
  if (v === 'true' || v === 'false') return v === 'true';
  const n = Number(v);
  return Number.isFinite(n) ? n : v;
}

/**
 * Parse the CSV Matrix_Rows into the JSONL row shape (see module doc).
 * @param {string} text
 * @returns {Record<string, any>[]}
 */
export function parseCsv(text) {
  const [header, ...records] = parseCsvRecords(text);
  if (!header) return [];
  return records.map((vals, ri) => {
    if (vals.length !== header.length) {
      throw new Error(`csv record ${ri + 2}: ${vals.length} fields for ${header.length} columns`);
    }
    /** @type {Record<string, any>} */
    const row = { coords: [], bonds: {}, formed: {}, broken: {}, products: {} };
    const coords = new Array(COORD_COLUMNS.length).fill(null);
    header.forEach((col, i) => {
      const v = vals[i];
      const ci = COORD_COLUMNS.indexOf(col);
      const dot = col.indexOf('.');
      const prefix = dot > 0 ? col.slice(0, dot) : '';
      if (ci >= 0) coords[ci] = Number(v);
      else if (col === 'products') row.products = parseProducts(v);
      else if (MAP_PREFIXES.includes(prefix)) {
        if (v !== '') row[prefix][col.slice(dot + 1)] = Number(v);
      } else row[col] = scalar(col, v);
    });
    row.coords = coords;
    return row;
  });
}
