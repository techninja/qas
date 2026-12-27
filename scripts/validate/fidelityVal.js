/**
 * Realism_Metrics of the `val` Fidelity_Report (task 5.32, B-VAL; gaps G41,
 * G42, G43, G45): the O₃, NH₃ and N₂ geometry of the Phase A scenes the item
 * is judged on (T34 `ozone`, T35 `ammonia_gas`, T36 `n2_h2`), read from the
 * same Matrix_Rows the Target_Tests use, pooled over the six seeds.
 *
 * - `o3.r_oo`, `o3.theta_ooo`: every O–O length and O–O–O angle inside the
 *   final three-O fragments (`t34Metrics`), pooled (weighted by count) over
 *   seeds +0..+5 at frame 6000. No O₃ on any seed gives no value (error 1).
 * - `nh3.r_nh`, `nh3.theta_hnh`: the T35 traj averages (frames 50–500),
 *   pooled over the seeds.
 * - `n2.r_nn`: mean N–N length of the final two-N fragments of `n2_h2`
 *   (frame 3000) against the N≡N r_e `bond.N-N-triple.r`.
 * @module scripts/validate/fidelityVal
 */
import { block } from './matrixTests.js';
import { bondLengths } from './metrics.js';
import { parseTraj, trajAtoms } from './parseDumps.js';
import { T34, T34_BOX, t34Metrics } from './tests/phaseA2T34.js';
import { T35, t35Metrics } from './tests/phaseA2T35.js';
import { T36, T36_FRAMES } from './tests/phaseA2T36.js';
/** @typedef {Record<string, any>} Row */
const okRows = (/** @type {Row[]} */ rows, /** @type {string} */ id) =>
  rows.filter((r) => r.block === id && r.status === 'ok');
/** Count-weighted mean of `[value, count]` pairs; null without counts. @param {[number | null, number][]} xs */
export const pooled = (xs) => {
  const ys = xs.filter(([v, k]) => typeof v === 'number' && Number.isFinite(v) && k > 0);
  const n = ys.reduce((s, [, k]) => s + k, 0);
  return n ? ys.reduce((s, [v, k]) => s + /** @type {number} */ (v) * k, 0) / n : null;
};
/**
 * N–N lengths of the final two-N fragments (components of `bond_list` with
 * exactly two N atoms) of one `n2_h2` row.
 * @param {Row} row
 */
export function n2Lengths(row, box = T34_BOX) {
  const traj = parseTraj(row);
  if (!traj?.frames.length || !Array.isArray(row.bond_list)) return [];
  const snaps = trajAtoms(traj);
  const atoms = snaps[snaps.length - 1];
  /** @type {Map<number, number>} */
  const parent = new Map(atoms.map((a) => [a.i, a.i]));
  const find = (/** @type {number} */ x) => {
    while (parent.get(x) !== x) x = /** @type {number} */ (parent.get(x));
    return x;
  };
  for (const { i, j } of row.bond_list)
    if (parent.has(i) && parent.has(j)) parent.set(find(i), find(j));
  /** @type {Map<number, typeof atoms>} */
  const groups = new Map();
  for (const a of atoms) groups.set(find(a.i), [...(groups.get(find(a.i)) ?? []), a]);
  const n2 = [...groups.values()]
    .filter((g) => g.length === 2 && g.every((a) => a.el === 'N'))
    .flat();
  const ids = new Set(n2.map((a) => a.i));
  return bondLengths(
    n2,
    row.bond_list.filter((/** @type {any} */ b) => ids.has(b.i) && ids.has(b.j)),
    'N',
    'N',
    box,
  );
}
/**
 * One metric block with the axes and detail of Target_Test `def`'s only
 * block (scene, frames, seeds and the spark that fires the scene's
 * ignition, e.g. the `ozone` Photolysis) plus the two presets.
 * @param {string} id @param {{ matrix: readonly any[] }} def @param {string[]} presets
 */
const fromTest = (id, def, presets) => {
  const b = def.matrix[0];
  return block(id, { ...b.axes, preset: presets }, { detail: b.detail });
};
/** Matrix_Blocks of the `val` metrics, for presets `presets`. */
export const VAL_BLOCKS = {
  ozone: (/** @type {string[]} */ presets) => fromTest('ozone', T34, presets),
  nh3: (/** @type {string[]} */ presets) => fromTest('nh3', T35, presets),
  n2: (/** @type {string[]} */ presets) =>
    block(
      'n2',
      { ...T36.matrix[0].axes, preset: presets },
      { detail: [`traj:${T36_FRAMES}`, 'bond_list'] },
    ),
};
const t34 = (/** @type {Row[]} */ rows) => okRows(rows, 'ozone').map((r) => t34Metrics(r));
const t35 = (/** @type {Row[]} */ rows) => okRows(rows, 'nh3').map((r) => t35Metrics(r));
/** Metric definitions of the `val` item (`fidelityMetrics.METRICS` entries). */
export const VAL_METRICS = {
  'o3.r_oo': {
    id: 'o3.r_oo',
    ref: 'o3.r_oo',
    block: 'ozone',
    compute: (/** @type {Row[]} */ rows) =>
      pooled(t34(rows).map((m) => [m.r ?? null, Number(m.nR ?? 0)])),
  },
  'o3.theta_ooo': {
    id: 'o3.theta_ooo',
    ref: 'o3.theta_ooo',
    block: 'ozone',
    compute: (/** @type {Row[]} */ rows) =>
      pooled(t34(rows).map((m) => [m.theta ?? null, Number(m.nTheta ?? 0)])),
  },
  'nh3.r_nh': {
    id: 'nh3.r_nh',
    ref: 'nh3.r_nh',
    block: 'nh3',
    compute: (/** @type {Row[]} */ rows) =>
      pooled(t35(rows).map((m) => [m.r ?? null, Number(m.nR ?? 0)])),
  },
  'nh3.theta_hnh': {
    id: 'nh3.theta_hnh',
    ref: 'nh3.theta_hnh',
    block: 'nh3',
    compute: (/** @type {Row[]} */ rows) =>
      pooled(t35(rows).map((m) => [m.theta ?? null, Number(m.nTheta ?? 0)])),
  },
  'n2.r_nn': {
    id: 'n2.r_nn',
    ref: 'bond.N-N-triple.r',
    block: 'n2',
    compute: (/** @type {Row[]} */ rows) => {
      const rs = okRows(rows, 'n2').flatMap((r) => n2Lengths(r));
      return rs.length ? rs.reduce((s, x) => s + x, 0) / rs.length : null;
    },
  },
};
