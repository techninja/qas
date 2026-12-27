/**
 * Phase A Target_Test T41, registered by `phaseA3.js` (its TESTS list).
 * This module registers nothing itself.
 *
 * - T41 (Req 20.5): `water_liquid` (128 H₂O, 1564 pm periodic cube, 298 K,
 *   γ 0.05) over seeds +0..+5 for 6000 frames, positions every 500 frames
 *   (`traj:500`). Per snapshot from frame 1000 (the T39 window, 11
 *   snapshots), the fraction of molecules in the largest H-bonded cluster
 *   (`hbondClusters`, Luzar–Chandler R_OO < 350 pm, β < 30°), averaged over
 *   the snapshots; the minimum snapshot and the mean H-bonds per molecule
 *   (`hbondCount`) are reported too. T41 passes when the mean exceeds 0.9
 *   on every seed.
 * @module scripts/validate/tests/phaseA3T41
 */
import { block } from '../matrixTests.js';
import { largestClusterFraction } from '../metricsClusters.js';
import { hbondClusters, hbondCount } from '../metricsHbond.js';
import { parseTraj, trajAtoms } from '../parseDumps.js';
/** Seed offsets of T41. */
export const T41_SEEDS = ['+0', '+1', '+2', '+3', '+4', '+5'];
/** Frames of each T41 run and the first frame of the averaging window. */
export const T41_FRAMES = 6000;
export const T41_FROM = 1000;
/** Traj stride (frames). */
export const T41_STRIDE = 500;
/** Periodic box of `water_liquid` (pm). */
export const T41_BOX = /** @type {[number, number, number]} */ ([1564, 1564, 1564]);
/** Pass limit on the largest-cluster fraction (Req 20.5). */
export const T41_LIMIT = 0.9;
const fmt = (/** @type {number | null | undefined} */ x, d = 3) =>
  x === null || x === undefined || !Number.isFinite(x) ? 'n/a' : x.toFixed(d);
/**
 * T41 metrics of one row over snapshots with frame ≥ `from`: `{ frac, min,
 * hb, snaps }`, or `{ error }`.
 * @param {Record<string, any>} row
 */
export function t41Metrics(row, { box = T41_BOX, from = T41_FROM } = {}) {
  const traj = parseTraj(row);
  if (!traj?.frames.length) return { error: 'no traj detail' };
  const win = trajAtoms(traj).filter((_, k) => traj.frames[k].frame >= from);
  if (!win.length) return { error: `no traj snapshot at frame ≥ ${from}` };
  const fr = win.map((a) => largestClusterFraction(hbondClusters(a, box)));
  const hb = win.map((a) => hbondCount(a, box).mean ?? 0);
  const mean = (/** @type {number[]} */ xs) => xs.reduce((s, x) => s + x, 0) / xs.length;
  return { frac: mean(fr), min: Math.min(...fr), hb: mean(hb), snaps: win.length };
}
/**
 * T41 check: every seed's row must be `ok` with no overflow and have a mean
 * largest-H-bonded-cluster fraction > 0.9.
 * @param {Record<string, any>[]} rows
 */
export function checkT41(rows) {
  const expected = {
    largest: `fraction of H2O in the largest H-bonded cluster > ${T41_LIMIT} (mean over frames ${T41_FROM}–${T41_FRAMES}, every ${T41_STRIDE}) on every seed`,
    criterion: 'Luzar–Chandler: R(O···O) < 350 pm, β(O···O–H) < 30°',
  };
  const runs = rows.filter((r) => r.block === 'run');
  if (!runs.length)
    return { pass: false, metrics: {}, expected, detail: 'no Matrix_Row for block run' };
  /** @type {Record<string, string>} */
  const metrics = {};
  const lines = runs.map((r) => {
    const key = `seed ${r.seed}`;
    if (r.status !== 'ok' || Number(r.overflow) > 0) {
      metrics[key] = 'n/a';
      return {
        pass: false,
        text: `${key}: FAIL status ${r.status}${r.error ? ` (${r.error})` : ''}, overflow ${r.overflow}`,
      };
    }
    const m = t41Metrics(r);
    if (m.error) {
      metrics[key] = 'n/a';
      return { pass: false, text: `${key}: FAIL ${m.error}` };
    }
    const ok = /** @type {number} */ (m.frac) > T41_LIMIT;
    metrics[key] =
      `largest:${fmt(m.frac)} min:${fmt(m.min)} HB/mol:${fmt(m.hb, 2)} (${m.snaps} snapshots)` +
      (Number.isFinite(Number(r.t_mean_k)) ? ` T_mean:${Number(r.t_mean_k).toFixed(1)} K` : '');
    return {
      pass: ok,
      text: `${key}: ${ok ? 'PASS' : `FAIL largest ${fmt(m.frac)} <= ${T41_LIMIT}`} ${metrics[key]}`,
    };
  });
  const passed = lines.filter((l) => l.pass).length;
  metrics.seeds = `${passed}/${lines.length}`;
  return {
    pass: passed === lines.length,
    metrics,
    expected,
    detail: lines.map((l) => l.text).join('\n  '),
  };
}
/** T41 definition: one block over the six seeds of `water_liquid`. */
export const T41 = {
  id: 'T41',
  kind: /** @type {const} */ ('target'),
  name: 'liquid water H-bond network spans the box (water_liquid)',
  expected_products: 'H2O',
  matrix: [
    block(
      'run',
      { scene: 'water_liquid', frames: T41_FRAMES, seed: T41_SEEDS },
      {
        detail: [`traj:${T41_STRIDE}`],
      },
    ),
  ],
  check: checkT41,
};
