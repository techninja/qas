/**
 * Phase A Target_Test T40, registered by `phaseA3.js` (its TESTS list).
 * This module registers nothing itself.
 *
 * - T40 (Req 20.3, 20.4): `water_vapor` (64 H₂O in a 12000 pm periodic
 *   cube, 1.108 kg/m³ = 81 % of the IAPWS-95 saturated vapour density at
 *   400 K, γ 0.05) over seeds +0..+5 for 6000 frames (9 ps), positions every
 *   500 frames (`traj:500`, 13 snapshots including frame 0). Per snapshot,
 *   the fraction of molecules in H-bonded clusters of ≥ 3 molecules
 *   (`hbondClusters`, Luzar–Chandler R_OO < 350 pm, β < 30°). "Stays below"
 *   is the maximum over the snapshots; the mean is reported too. T40 passes
 *   when the maximum is < 0.2 on every seed.
 * @module scripts/validate/tests/phaseA3T40
 */
import { block } from '../matrixTests.js';
import { fractionInClusters } from '../metricsClusters.js';
import { hbondClusters } from '../metricsHbond.js';
import { parseTraj, trajAtoms } from '../parseDumps.js';
/** Seed offsets of T40. */
export const T40_SEEDS = ['+0', '+1', '+2', '+3', '+4', '+5'];
/** Frames of each T40 run. */
export const T40_FRAMES = 6000;
/** Traj stride (frames). */
export const T40_STRIDE = 500;
/** Periodic box of `water_vapor` (pm). */
export const T40_BOX = /** @type {[number, number, number]} */ ([12000, 12000, 12000]);
/** Cluster size counted (Req 20.4) and the pass limit. */
export const T40_MIN_SIZE = 3;
export const T40_LIMIT = 0.2;
const fmt = (/** @type {number | null | undefined} */ x, d = 3) =>
  x === null || x === undefined || !Number.isFinite(x) ? 'n/a' : x.toFixed(d);
/**
 * T40 metrics of one row: `{ max, mean, final, largest, snaps }` (largest: biggest cluster seen) over every
 * traj snapshot, or `{ error }`.
 * @param {Record<string, any>} row
 */
export function t40Metrics(row, { box = T40_BOX } = {}) {
  const traj = parseTraj(row);
  if (!traj?.frames.length) return { error: 'no traj detail' };
  const sizes = trajAtoms(traj).map((a) => hbondClusters(a, box));
  const fr = sizes.map((s) => fractionInClusters(s, T40_MIN_SIZE));
  return {
    max: Math.max(...fr),
    mean: fr.reduce((s, x) => s + x, 0) / fr.length,
    final: fr[fr.length - 1],
    largest: Math.max(0, ...sizes.map((s) => s[0] ?? 0)),
    snaps: fr.length,
  };
}
/**
 * T40 check: every seed's row must be `ok` with no overflow and keep the
 * fraction in H-bonded clusters of ≥ 3 below 0.2 at every snapshot.
 * @param {Record<string, any>[]} rows
 */
export function checkT40(rows) {
  const expected = {
    clusters: `fraction of H2O in H-bonded clusters >= ${T40_MIN_SIZE} < ${T40_LIMIT} at every snapshot (every ${T40_STRIDE} frames, 0–${T40_FRAMES}) on every seed`,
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
    const m = t40Metrics(r);
    if (m.error) {
      metrics[key] = 'n/a';
      return { pass: false, text: `${key}: FAIL ${m.error}` };
    }
    const ok = /** @type {number} */ (m.max) < T40_LIMIT;
    metrics[key] =
      `max:${fmt(m.max)} mean:${fmt(m.mean)} final:${fmt(m.final)} largest:${m.largest} (${m.snaps} snapshots)` +
      (Number.isFinite(Number(r.t_mean_k)) ? ` T_mean:${Number(r.t_mean_k).toFixed(1)} K` : '');
    return {
      pass: ok,
      text: `${key}: ${ok ? 'PASS' : `FAIL max ${fmt(m.max)} >= ${T40_LIMIT}`} ${metrics[key]}`,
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
/** T40 definition: one block over the six seeds of `water_vapor`. */
export const T40 = {
  id: 'T40',
  kind: /** @type {const} */ ('target'),
  name: 'water vapour stays unclustered at 400 K (water_vapor)',
  expected_products: 'H2O',
  matrix: [
    block(
      'run',
      { scene: 'water_vapor', frames: T40_FRAMES, seed: T40_SEEDS },
      {
        detail: [`traj:${T40_STRIDE}`],
      },
    ),
  ],
  check: checkT40,
};
