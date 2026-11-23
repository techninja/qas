/**
 * Shared helpers of the Baseline_Tests: scenes, threshold lookups, angle and
 * last-frame readers (split from baseline.js).
 * @module scripts/validate/tests/baselineHelpers
 */
import { threshold } from '../thresholds.js';
import { parseAtoms, parseTSV } from '../parse.js';

export const WATER = 'water_cluster';
export const KNALL = 'knallgas';
/** @param {string} id */
export const lim = (id) => (/** @type {string} */ key) => threshold(id, key);
export const broke = (/** @type {Record<string, string>[]} */ rows) =>
  rows.some((r) => r.bond_log?.includes('BROKEN'));
export const RAD = 180 / Math.PI;

/** Angle in degrees at `c` between `a` and `b`, or null if an arm is < 1 pm. */
export function angleAt(c, a, b) {
  const u = [a.x - c.x, a.y - c.y, a.z - c.z];
  const v = [b.x - c.x, b.y - c.y, b.z - c.z];
  const du = Math.hypot(...u),
    dv = Math.hypot(...v);
  if (du < 1 || dv < 1) return null;
  const cos = (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (du * dv);
  return Math.acos(Math.max(-1, Math.min(1, cos))) * RAD;
}

/** Mean and population σ of `xs`. @param {number[]} xs */
export function meanSigma(xs) {
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  return { mean, sigma: Math.sqrt(xs.reduce((s, a) => s + (a - mean) ** 2, 0) / xs.length) };
}

/** Atoms of the last TSV frame, keyed by slot. */
export function lastFrameAtoms(stdout, stderr) {
  const rows = parseTSV(stdout);
  if (!rows.length) return null;
  const atoms = {};
  for (const a of parseAtoms(stderr, +rows.at(-1).frame)) atoms[a.i] = a;
  return atoms;
}

/** Shared pass rule and metric for the T7/T10 angle tests. */
export function angleResult(id, angles, expected, none) {
  if (!angles.length) return { pass: false, metric: none, expected };
  const t = lim(id);
  const { mean, sigma } = meanSigma(angles);
  const pass = mean >= t('mean_deg.min') && mean <= t('mean_deg.max') && sigma < t('sigma_deg');
  return { pass, metric: `mean=${mean.toFixed(1)}° σ=${sigma.toFixed(1)}°`, expected };
}

export const T = {
  T1: lim('T1'),
  T2: lim('T2'),
  T4: lim('T4'),
  T5: lim('T5'),
  T7: lim('T7'),
  T8: lim('T8'),
  T9: lim('T9'),
  T10: lim('T10'),
  T11: lim('T11'),
};
export const rng = (t, k) => `${t(`${k}.min`)}–${t(`${k}.max`)}`;
