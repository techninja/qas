/**
 * Phase A Target_Test T34, registered by `phaseA2.js` (its TESTS list);
 * split out to keep `phaseA2.js` within its line budget. This module
 * registers nothing itself.
 *
 * - T34 (Req 17.2, 17.3): `ozone` (64 O₂ in a 2400 pm periodic cube,
 *   298 K, γ 0.05, Photolysis of 8 O₂ at frame 10 with 984 kJ/mol, the
 *   Lyman-α 121.6 nm line) over seeds +0..+5 for 6000 frames, with the final positions
 *   (`traj:6000`, last frame) and the final reported bonds (`bond_list`).
 *   Per seed:
 *   - O3: the final `O3` Product_Count; a seed needs O3 ≥ 1 (Req 17.2).
 *   - Geometry: the O₃ fragments are the connected components of the final
 *     bond graph with exactly three O atoms. r_OO is the mean of every O–O
 *     bond length inside those fragments (`bondLengths`), θ_OOO the mean of
 *     every O–O–O angle at a fragment atom bonded to two others
 *     (`bondAngles`; a ring gives three ≈ 60° angles). When an O₃ exists, a
 *     seed also needs r_OO and θ_OOO inside the Reference_Tolerance bands of
 *     `o3.r_oo` and `o3.theta_ooo` (Req 17.3).
 *   - Other products: every Product_Count other than O2 and O3 (e.g. O, O4,
 *     O6 clusters) is reported.
 *   T34 passes when every seed does.
 * @module scripts/validate/tests/phaseA2T34
 */
import { block } from '../matrixTests.js';
import { bandOf, withinBand } from '../phaseReport.js';
import { bondAngles, bondLengths } from '../metrics.js';
import { parseTraj, trajAtoms } from '../parseDumps.js';
import { refEntry } from './baselineT3.js';
import { SPARK_D, n } from './experimentsHelpers.js';
/** Seed offsets of T34. */
export const T34_SEEDS = ['+0', '+1', '+2', '+3', '+4', '+5'];
/** Frames of the T34 run (design Phase A table). */
export const T34_FRAMES = 6000;
/** Periodic box of `ozone` (pm). */
export const T34_BOX = /** @type {[number, number, number]} */ ([2400, 2400, 2400]);
/** Minimum O₃ per seed (Req 17.2). */
export const T34_NEED_O3 = 1;
/** Reference_Dataset entries of T34. */
export const T34_REFS = Object.freeze({ r: 'o3.r_oo', theta: 'o3.theta_ooo' });
const fmt = (/** @type {number | null | undefined} */ x, d = 1) => (x == null || !Number.isFinite(x) ? 'n/a' : x.toFixed(d));
const mean = (/** @type {number[]} */ xs) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);
/**
 * O₃ fragments of a final snapshot: connected components of `bonds` whose
 * atoms are exactly three O. Returns the atoms and the internal bonds.
 * @param {import('../metrics.js').Atom[]} atoms @param {{i: number, j: number}[]} bonds
 */
export function o3Fragments(atoms, bonds) {
  /** @type {Map<number, number>} */
  const parent = new Map(atoms.map((a) => [a.i, a.i]));
  const find = (/** @type {number} */ x) => {
    while (parent.get(x) !== x) x = /** @type {number} */ (parent.get(x));
    return x;
  };
  for (const { i, j } of bonds) if (parent.has(i) && parent.has(j)) parent.set(find(i), find(j));
  /** @type {Map<number, import('../metrics.js').Atom[]>} */
  const groups = new Map();
  for (const a of atoms) groups.set(find(a.i), [...(groups.get(find(a.i)) ?? []), a]);
  const frags = [...groups.values()].filter((g) => g.length === 3 && g.every((a) => a.el === 'O'));
  const inFrag = new Set(frags.flat().map((a) => a.i));
  return { frags, atoms: frags.flat(), bonds: bonds.filter((b) => inFrag.has(b.i) && inFrag.has(b.j)) };
}
/**
 * T34 metrics of one row: `{ O3, frags, r, theta, nR, nTheta, others }`, or
 * `{ error }` when the row lacks its `traj`/`bond_list` detail.
 * @param {Record<string, any>} row
 */
export function t34Metrics(row, box = T34_BOX) {
  const traj = parseTraj(row);
  if (!traj?.frames.length || !Array.isArray(row.bond_list)) return { error: 'no traj/bond_list detail' };
  const snaps = trajAtoms(traj);
  const last = snaps[snaps.length - 1];
  const o3 = o3Fragments(last, row.bond_list);
  const rs = bondLengths(o3.atoms, o3.bonds, 'O', 'O', box);
  const ths = bondAngles(o3.atoms, o3.bonds, 'O', 'O', box);
  const others = Object.entries(row.products ?? {})
    .filter(([k, v]) => k !== 'O2' && k !== 'O3' && Number(v) > 0)
    .map(([k, v]) => `${k}:${v}`);
  return {
    O3: n(row.products, 'O3'),
    frags: o3.frags.length,
    r: mean(rs),
    theta: mean(ths),
    nR: rs.length,
    nTheta: ths.length,
    others,
    frame: traj.frames[traj.frames.length - 1].frame,
  };
}
/**
 * T34 check: every seed's row must be `ok` with no overflow, have O3 ≥ 1,
 * and have the mean O–O length and O–O–O angle of its final O₃ inside the
 * Reference_Tolerance bands.
 * @param {Record<string, any>[]} rows
 */
export function checkT34(rows) {
  const refs = { r: refEntry(T34_REFS.r), theta: refEntry(T34_REFS.theta) };
  const bands = { r: bandOf(refs.r), theta: bandOf(refs.theta) };
  const expected = {
    O3: `>= ${T34_NEED_O3} on every seed at frame ${T34_FRAMES}`,
    [refs.r.id]: `${bands.r.text} (mean O–O of final O₃)`,
    [refs.theta.id]: `${bands.theta.text} (mean O–O–O of final O₃)`,
  };
  const runs = rows.filter((r) => r.block === 'run');
  if (!runs.length) return { pass: false, metrics: {}, expected, detail: 'no Matrix_Row for block run' };
  /** @type {Record<string, string>} */
  const metrics = {};
  const lines = runs.map((r) => {
    const key = `seed ${r.seed}`;
    if (r.status !== 'ok' || Number(r.overflow) > 0) {
      metrics[key] = 'n/a';
      return { pass: false, text: `${key}: FAIL status ${r.status}${r.error ? ` (${r.error})` : ''}, overflow ${r.overflow}` };
    }
    const m = t34Metrics(r);
    if (m.error) {
      metrics[key] = `O3:${n(r.products, 'O3')}`;
      return { pass: false, text: `${key}: FAIL ${m.error} ${metrics[key]}` };
    }
    const geo = /** @type {number} */ (m.frags) > 0;
    const bad = [
      /** @type {number} */ (m.O3) < T34_NEED_O3 && `O3 ${m.O3} < ${T34_NEED_O3}`,
      geo && !withinBand(/** @type {number} */ (m.r), bands.r) && `r_OO ${fmt(m.r)} outside ${bands.r.text}`,
      geo && !withinBand(/** @type {number} */ (m.theta), bands.theta) && `θ_OOO ${fmt(m.theta)} outside ${bands.theta.text}`,
      !geo && /** @type {number} */ (m.O3) > 0 && 'O3 counted but no O₃ fragment in bond_list',
    ].filter(Boolean).join('; ');
    metrics[key] =
      `O3:${m.O3} r_OO:${fmt(m.r)} pm (${m.nR}) θ_OOO:${fmt(m.theta)}° (${m.nTheta})` +
      ` other:${/** @type {string[]} */ (m.others).join(',') || 'none'}` +
      (Number.isFinite(Number(r.t_mean_k)) ? ` T_mean:${Number(r.t_mean_k).toFixed(0)} K` : '');
    return { pass: !bad, text: `${key}: ${bad ? `FAIL ${bad}` : 'PASS'} ${metrics[key]}` };
  });
  const passed = lines.filter((l) => l.pass).length;
  metrics.seeds = `${passed}/${lines.length}`;
  return { pass: passed === lines.length, metrics, expected, detail: lines.map((l) => l.text).join('\n  ') };
}
/** T34 definition: one block over the six seeds of `ozone`. */
export const T34 = {
  id: 'T34',
  kind: /** @type {const} */ ('target'),
  name: 'ozone formation and geometry (ozone)',
  expected_products: 'O3',
  matrix: [
    block('run', { scene: 'ozone', frames: T34_FRAMES, spark: SPARK_D, seed: T34_SEEDS }, { detail: [`traj:${T34_FRAMES}`, 'bond_list'] }),
  ],
  check: checkT34,
};
