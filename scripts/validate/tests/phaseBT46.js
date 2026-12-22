/**
 * Phase B Target_Test T46, registered by `phaseB.js` (its TESTS list).
 * This module registers nothing itself.
 *
 * - T46 (Req 25.1, 25.2): `oil_water` (32 CH₄ + 112 H₂O randomly mixed in a
 *   1750 pm periodic cube, 298 K, γ 0.05) over seeds +0..+5 for 20000
 *   frames (30 ps), positions every 1000 frames (`traj:1000`, frame 0
 *   included). Per seed, the like-neighbour fraction (`likeNeighbourFraction`
 *   of `metricsMixing.js`: mean share of the 6 nearest heavy-atom neighbours,
 *   minimum image, that have the same element, C or O) at frame 0 and at the
 *   final frame. T46 passes when final − frame 0 ≥ 0.10 on every seed. The
 *   mean over the last five snapshots is reported too. A random mixture of
 *   32 C and 112 O scores (32·31 + 112·111)/(144·143) ≈ 0.652.
 * @module scripts/validate/tests/phaseBT46
 */
import { block } from '../matrixTests.js';
import { likeNeighbourFraction } from '../metricsMixing.js';
import { parseTraj, trajAtoms } from '../parseDumps.js';
/** Seed offsets, frames, and traj stride of T46. */
export const T46_SEEDS = ['+0', '+1', '+2', '+3', '+4', '+5'];
export const T46_FRAMES = 20000;
export const T46_STRIDE = 1000;
/** Periodic box of `oil_water` (pm). */
export const T46_BOX = /** @type {[number, number, number]} */ ([1750, 1750, 1750]);
/** Pass limit on the like-neighbour fraction gain (Req 25.2). */
export const T46_GAIN = 0.1;
const fmt = (/** @type {number | null | undefined} */ x, d = 3) =>
  x === null || x === undefined || !Number.isFinite(x) ? 'n/a' : x.toFixed(d);
/**
 * T46 metrics of one row: `{ first, last, delta, tail, snaps }`, or `{ error }`.
 * @param {Record<string, any>} row
 */
export function t46Metrics(row, { box = T46_BOX } = {}) {
  const traj = parseTraj(row);
  if (!traj?.frames.length) return { error: 'no traj detail' };
  if (traj.frames[0].frame !== 0) return { error: 'no frame-0 traj snapshot' };
  const snaps = trajAtoms(traj);
  const f = snaps.map((a) => likeNeighbourFraction(a, box));
  const first = f[0],
    last = f[f.length - 1];
  const tail = f.slice(-5).filter((x) => x !== null && x !== undefined);
  return {
    first,
    last,
    delta: first === null || last === null ? null : last - first,
    tail: tail.length
      ? tail.reduce((s, x) => s + /** @type {number} */ (x), 0) / tail.length
      : null,
    lastFrame: traj.frames[traj.frames.length - 1].frame,
    snaps: snaps.length,
  };
}
/**
 * T46 check: every seed's row `ok`, no overflow, final − frame-0 ≥ 0.10.
 * @param {Record<string, any>[]} rows
 */
export function checkT46(rows) {
  const expected = {
    like_gain: `like-neighbour fraction (6 nearest heavy atoms, C or O) at frame ${T46_FRAMES} − frame 0 ≥ ${T46_GAIN} on every seed`,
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
    const m = t46Metrics(r);
    if (m.error) {
      metrics[key] = 'n/a';
      return { pass: false, text: `${key}: FAIL ${m.error}` };
    }
    const ok =
      m.delta !== null &&
      m.delta !== undefined &&
      m.delta >= T46_GAIN - 1e-12 &&
      m.lastFrame === T46_FRAMES;
    metrics[key] =
      `like0:${fmt(m.first)} like_final:${fmt(m.last)} gain:${fmt(m.delta)} tail5_mean:${fmt(m.tail)} (${m.snaps} snapshots)` +
      (Number.isFinite(Number(r.t_mean_k)) ? ` T_mean:${Number(r.t_mean_k).toFixed(1)} K` : '');
    return {
      pass: ok,
      text: `${key}: ${ok ? 'PASS' : `FAIL gain ${fmt(m.delta)} < ${T46_GAIN}`} ${metrics[key]}`,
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
/** T46 definition: one block over the six seeds of `oil_water`. */
export const T46 = {
  id: 'T46',
  kind: /** @type {const} */ ('target'),
  name: 'oil and water demix: like-neighbour gain (oil_water)',
  expected_products: 'CH4, H2O',
  matrix: [
    block(
      'run',
      { scene: 'oil_water', frames: T46_FRAMES, seed: T46_SEEDS },
      { detail: [`traj:${T46_STRIDE}`] },
    ),
  ],
  check: checkT46,
};
