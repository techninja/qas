/**
 * Phase B Target_Test T47, registered by `phaseB.js` (its TESTS list).
 * This module registers nothing itself.
 *
 * - T47 (Req 25.3, 25.4; risk R7): `nh3_hcl` (32 NH₃ + 32 HCl, periodic
 *   cube, 298 K, γ 0.05) over seeds +0..+5 for 20000 frames (30 ps),
 *   positions every 1000 frames (`traj:1000`). Per seed at the final frame:
 *   NH₄⁺–Cl⁻ ion pairs (`ionPairs` of `metricsIonPairs.js`: N with four H
 *   and a Cl with none, N···Cl ≤ 400 pm, matched one to one) over the
 *   limiting reagent (32). T47 passes when the fraction is ≥ 0.5 on every
 *   seed. Reported with it: NH₄⁺ and Cl⁻ counts, the heavy-atom cluster
 *   sizes (N/Cl linked at ≤ 400 pm), the highest fraction over the
 *   snapshots, and the Charge_Model of the run (`charge_model_used`;
 *   `sqe-*` falls back to QEq here, there is no H–Cl SQE row).
 * @module scripts/validate/tests/phaseBT47
 */
import { block } from '../matrixTests.js';
import { ionPairs } from '../metricsIonPairs.js';
import { parseTraj, trajAtoms } from '../parseDumps.js';
/** Seed offsets, frames, and traj stride of T47. */
export const T47_SEEDS = ['+0', '+1', '+2', '+3', '+4', '+5'];
export const T47_FRAMES = 20000;
export const T47_STRIDE = 1000;
/** Box edge of `nh3_hcl` (pm), from the task 5.24 pre-sweep. */
export const T47_L = 2400;
export const T47_BOX = /** @type {[number, number, number]} */ ([T47_L, T47_L, T47_L]);
/** Pass limit on the ion-pair fraction of the limiting reagent (Req 25.4). */
export const T47_LIMIT = 0.5;
const fmt = (/** @type {number | null | undefined} */ x, d = 3) =>
  x === null || x === undefined || !Number.isFinite(x) ? 'n/a' : x.toFixed(d);
/** Cluster sizes as `size×count` (largest first). @param {number[]} sizes */
export const clusterText = (sizes) => {
  /** @type {Map<number, number>} */ const m = new Map();
  for (const s of sizes) m.set(s, (m.get(s) ?? 0) + 1);
  return [...m.entries()].map(([s, c]) => `${s}×${c}`).join(',');
};
/**
 * T47 metrics of one row: final-frame ion pairs and clusters, the best
 * snapshot fraction, or `{ error }`.
 * @param {Record<string, any>} row
 */
export function t47Metrics(row, { box = T47_BOX } = {}) {
  const traj = parseTraj(row);
  if (!traj?.frames.length) return { error: 'no traj detail' };
  const per = trajAtoms(traj).map((a) => ionPairs(a, box));
  const fin = per[per.length - 1];
  return {
    ...fin,
    best: Math.max(...per.map((p) => p.fraction ?? 0)),
    lastFrame: traj.frames[traj.frames.length - 1].frame,
    snaps: per.length,
  };
}
/**
 * T47 check: every seed's row `ok`, no overflow, final ion-pair fraction ≥ 0.5.
 * @param {Record<string, any>[]} rows
 */
export function checkT47(rows) {
  const expected = {
    ion_pairs: `NH4+–Cl- contact pairs (N···Cl ≤ 400 pm) at frame ${T47_FRAMES} ≥ ${T47_LIMIT * 100} % of the limiting reagent on every seed`,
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
    const m = t47Metrics(r);
    if ('error' in m) {
      metrics[key] = 'n/a';
      return { pass: false, text: `${key}: FAIL ${m.error}` };
    }
    const ok =
      m.fraction !== null &&
      m.fraction !== undefined &&
      m.fraction >= T47_LIMIT &&
      m.lastFrame === T47_FRAMES;
    metrics[key] =
      `pairs:${m.pairs}/${m.limiting} fraction:${fmt(m.fraction)} NH4+:${m.nh4} Cl-:${m.clFree} best:${fmt(m.best)}` +
      ` clusters:${clusterText(m.clusters)} model:${r.charge_model_used ?? 'fixed charges'}` +
      (Number.isFinite(Number(r.t_mean_k)) ? ` T_mean:${Number(r.t_mean_k).toFixed(1)} K` : '');
    return {
      pass: ok,
      text: `${key}: ${ok ? 'PASS' : `FAIL fraction ${fmt(m.fraction)} < ${T47_LIMIT}`} ${metrics[key]}`,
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
/** T47 definition: one block over the six seeds of `nh3_hcl`. */
export const T47 = {
  id: 'T47',
  kind: /** @type {const} */ ('target'),
  name: 'NH₃ + HCl → NH₄⁺Cl⁻ ion pairs (nh3_hcl)',
  expected_products: 'H4N, Cl',
  matrix: [
    block(
      'run',
      { scene: 'nh3_hcl', frames: T47_FRAMES, seed: T47_SEEDS },
      { output: ['molecules'], detail: [`traj:${T47_STRIDE}`] },
    ),
  ],
  check: checkT47,
};
