/**
 * T3 "O–H bond energetics": reference entries and the `--pair-profile` well
 * (split from baseline.js).
 * @module scripts/validate/tests/baselineT3
 */
import { DEFINITIONS } from '../thresholds.js';
import { loadReference } from '../reference.js';

export const REF = loadReference();
/** Reference entry `id` of `doc`; throws if it is missing. */
export function refEntry(id, doc = REF) {
  const e = doc.entries.find((x) => x.id === id);
  if (!e) throw new Error(`missing reference entry ${id}`);
  return e;
}
/**
 * Rows `{r, pe, f, u}` of `qas_sim --pair-profile` stdout (r descending);
 * `#` and header lines are skipped.
 * @param {string} stdout
 */
export function parseProfile(stdout) {
  const rows = [];
  for (const line of String(stdout ?? '').split(/\r?\n/)) {
    if (!line || line.startsWith('#') || line.startsWith('r_pm')) continue;
    const [r, pe, f, u] = line.split('\t').map(Number);
    if ([r, pe, f, u].every(Number.isFinite)) rows.push({ r, pe, f, u });
  }
  return rows;
}
/**
 * Well of a profile: D_e = −min U_eff and r_e at that minimum, plus the PE
 * well (−min pe relative to the far end) for comparison.
 * @param {{ r: number, pe: number, f: number, u: number }[]} rows
 */
export function profileWell(rows) {
  if (!rows.length) return null;
  const m = rows.reduce((a, b) => (b.u < a.u ? b : a));
  const p = rows.reduce((a, b) => (b.pe < a.pe ? b : a));
  return { De: -m.u, re: m.r, peWell: rows[0].pe - p.pe, peR: p.r };
}
/** Accepted band `[lo, hi]` of reference entry `e`: uncertainty + margin·|value|. */
export const band = (/** @type {{ value: number, uncertainty: number }} */ e, margin) => {
  const w = e.uncertainty + margin * Math.abs(e.value);
  return [e.value - w, e.value + w];
};
export const T3_DEF = DEFINITIONS.T3.value;
export const fmtBand = (e, unit) => {
  const [lo, hi] = band(e, T3_DEF.margin);
  return `${lo.toFixed(2)}–${hi.toFixed(2)} ${unit} (${e.id} ${e.value} ${e.kind})`;
};
