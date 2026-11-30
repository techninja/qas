/**
 * Phase A Target_Tests T30–T36.
 *
 * Each test is a registry def (`scripts/validate/registry.js`); a
 * Matrix_Sweep-backed test reports per seed (Req 8.2–8.4).
 *
 * - T30 (Req 14.2–14.4): `neutralization_3d` (4 H₃O⁺ + 4 OH⁻ + 120 H₂O,
 *   charges per design D9) over seeds +0..+5 for 20000 frames at 298 K.
 *   Product_Counts carry no charge, and a drop in `HO` is not conversion
 *   (two OH⁻ can bond to H2O2), so each OH⁻ is tracked by its oxygen: an O
 *   bonded to one H and nothing else in the frame-0 topology (atoms within
 *   `T30_BOND_PM` in the frame-0 `traj` positions). Topology, not the D9
 *   charge −1.33, so a Charge_Model preset finds the same 4 O (task 5.38).
 *   An OH⁻ is converted when that
 *   O ends in an `H2O` fragment of the final reported-bond graph
 *   (`bond_list` detail). The threshold is ≥ 90 % of the 4 OH⁻, rounded up
 *   to whole ions: ceil(0.9 · 4) = 4, so a seed passes only when all 4
 *   convert. Final H3O, HO, H2O Product_Counts and the fragment of each
 *   unconverted OH⁻ O are reported on every seed.
 * - T31 (Req 15.1, 15.2): `nacl_dissolve_3d`, defined in `phaseA2T31.js`.
 * - T32 (Req 15.3, 15.4): `caf2_precipitate` vs `caf2_control`, defined in
 *   `phaseA2T32.js`.
 * - T33 (Req 16.2, 16.3): `peroxide_hot_3d`, defined in `phaseA2T33.js`.
 * - T34 (Req 17.2, 17.3): `ozone`, defined in `phaseA2T34.js`.
 * - T35 (Req 18.1, 18.2): `ammonia_gas`, defined in `phaseA2T35.js`.
 * - T36 (Req 18.3, 18.4): `n2_h2`, defined in `phaseA2T36.js`.
 * @module scripts/validate/tests/phaseA2
 */
import { registry } from '../registry.js';
import { registerPhase } from '../registryPhase.js';
import { block } from '../matrixTests.js';
import { n } from './experimentsHelpers.js';
import { T31 } from './phaseA2T31.js';
import { T32 } from './phaseA2T32.js';
import { T33 } from './phaseA2T33.js';
import { T34 } from './phaseA2T34.js';
import { T35 } from './phaseA2T35.js';
import { T36 } from './phaseA2T36.js';
/** Phase of this file's tests (default for a def without `phase`). */
export const PHASE = 'A';
/** Seed offsets of T30. */
export const T30_SEEDS = ['+0', '+1', '+2', '+3', '+4', '+5'];
/** Frames of the T30 run (no ignition). */
export const T30_FRAMES = 20000;
/** OH⁻ ions at load. */
export const T30_OH0 = 4;
/** Required conversion fraction (Req 14.3). */
export const T30_FRACTION = 0.9;
/** Whole OH⁻ that must convert: ceil(0.9 · 4) = 4. */
export const T30_NEED = Math.ceil(T30_FRACTION * T30_OH0 - 1e-9);
/** Product_Counts reported by T30 (Req 14.4). */
export const T30_REPORT = Object.freeze(['H3O', 'HO', 'H2O']);
/**
 * Frame-0 bond distance (pm): two atoms closer than this at load are bonded
 * in the frame-0 topology. The scene places O–H at 96 pm and the nearest
 * non-bonded contact (H–H within a molecule 152 pm, other molecules
 * ≥ 199 pm on seeds +0..+5) above it.
 */
export const T30_BOND_PM = 130;
/** Formula of a fragment from its element symbols (C, H, then alphabetical). */
const formula = (/** @type {string[]} */ els) => {
  /** @type {Map<string, number>} */
  const c = new Map();
  for (const e of els) c.set(e, (c.get(e) ?? 0) + 1);
  const rank = (/** @type {string} */ e) => (e === 'C' ? 0 : e === 'H' ? 1 : 2);
  return [...c.keys()]
    .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
    .map((e) => `${e}${c.get(e) === 1 ? '' : c.get(e)}`)
    .join('');
};
/**
 * Fragments of the slot ids `ids` under the bonds `pairs` (slot ids), by union-find.
 * @param {number[]} ids
 * @param {Iterable<[number, number]>} pairs
 * @returns {(i: number) => number} slot id → fragment root
 */
const fragmentsOf = (ids, pairs) => {
  /** @type {Map<number, number>} */
  const parent = new Map(ids.map((i) => [i, i]));
  const find = (/** @type {number} */ x) => {
    while (parent.get(x) !== x) x = /** @type {number} */ (parent.get(x));
    return x;
  };
  for (const [i, j] of pairs) if (parent.has(i) && parent.has(j)) parent.set(find(i), find(j));
  return find;
};
/**
 * Atom pairs (slot ids) of a `traj` frame closer than `T30_BOND_PM`.
 * @param {{i: number[], pos: number[]}} f
 * @returns {Generator<[number, number]>}
 */
function* nearPairs(f) {
  const c2 = T30_BOND_PM * T30_BOND_PM;
  for (let a = 0; a < f.i.length; a++)
    for (let b = a + 1; b < f.i.length; b++) {
      const dx = f.pos[3 * a] - f.pos[3 * b], dy = f.pos[3 * a + 1] - f.pos[3 * b + 1], dz = f.pos[3 * a + 2] - f.pos[3 * b + 2];
      if (dx * dx + dy * dy + dz * dz < c2) yield [f.i[a], f.i[b]];
    }
}
/**
 * Final fragment formula of every OH⁻ oxygen of a row. An OH⁻ oxygen is
 * found by topology, not charge (a Charge_Model rewrites the fixed −1.33):
 * an O whose frame-0 fragment (atoms within `T30_BOND_PM` in the frame-0
 * `traj` positions) is that O and one H. Its final fragment is grouped over
 * `bond_list`. `null` when the row lacks the `traj` or `bond_list` detail.
 * @param {Record<string, any>} row
 * @returns {string[] | null}
 */
export function ohFragments(row) {
  const f0 = row.traj?.frames?.[0];
  if (!f0 || !Array.isArray(row.bond_list)) return null;
  /** @type {(find: (i: number) => number) => Map<number, string[]>} */
  const groups = (find) => {
    const g = new Map();
    f0.i.forEach((/** @type {number} */ i, /** @type {number} */ k) => g.set(find(i), [...(g.get(find(i)) ?? []), f0.el[k]]));
    return g;
  };
  const find0 = fragmentsOf(f0.i, nearPairs(f0));
  const at0 = groups(find0);
  const find = fragmentsOf(f0.i, row.bond_list.map((/** @type {{i: number, j: number}} */ b) => [b.i, b.j]));
  const fin = groups(find);
  return f0.i
    .filter((/** @type {number} */ i, /** @type {number} */ k) => f0.el[k] === 'O' && formula(at0.get(find0(i)) ?? []) === 'HO')
    .map((/** @type {number} */ i) => formula(/** @type {string[]} */ (fin.get(find(i)))));
}
/**
 * T30 check: every seed's row must be `ok` with no overflow, have
 * `T30_OH0` OH⁻ oxygens, and at least `T30_NEED` of them in `H2O` fragments.
 * @param {Record<string, any>[]} rows
 */
export function checkT30(rows) {
  const runs = rows.filter((r) => r.block === 'run');
  const expected = {
    oh_converted: `>= ${T30_NEED}/${T30_OH0} (${T30_FRACTION * 100} % rounded up) on every seed at frame ${T30_FRAMES}`,
  };
  if (!runs.length) return { pass: false, metrics: {}, expected, detail: 'no Matrix_Row for block run' };
  /** @type {Record<string, string>} */
  const metrics = {};
  const lines = runs.map((r) => {
    const got = T30_REPORT.map((k) => `${k}:${n(r.products, k)}`).join(' ');
    const frags = ohFragments(r);
    const conv = frags ? frags.filter((f) => f === 'H2O').length : 0;
    const left = (frags ?? []).filter((f) => f !== 'H2O');
    const bad =
      r.status !== 'ok' || Number(r.overflow) > 0
        ? `status ${r.status}${r.error ? ` (${r.error})` : ''}, overflow ${r.overflow}`
        : !frags ? 'no traj/bond_list detail'
          : frags.length !== T30_OH0 ? `${frags.length} OH⁻ oxygens at load, expected ${T30_OH0}`
            : conv < T30_NEED ? `converted ${conv}/${T30_OH0} < ${T30_NEED}` : '';
    metrics[`seed ${r.seed}`] = `converted:${conv}/${T30_OH0} ${got}${left.length ? ` OH⁻ in ${left.join(',')}` : ''}`;
    return { pass: !bad, text: `seed ${r.seed}: ${bad ? `FAIL ${bad}` : 'PASS'} ${metrics[`seed ${r.seed}`]}` };
  });
  const passed = lines.filter((l) => l.pass).length;
  metrics.seeds = `${passed}/${lines.length}`;
  return { pass: passed === lines.length, metrics, expected, detail: lines.map((l) => l.text).join('\n  ') };
}
/** T30 definition: one block over the six seeds of `neutralization_3d`. */
export const T30 = {
  id: 'T30',
  kind: /** @type {const} */ ('target'),
  name: 'acid–base neutralization (neutralization_3d)',
  expected_products: 'H2O',
  matrix: [
    block('run', { scene: 'neutralization_3d', frames: T30_FRAMES, seed: T30_SEEDS }, { detail: [`traj:${T30_FRAMES}`, 'bond_list'] }),
  ],
  check: checkT30,
};
/** @type {readonly import('../registry.js').TestDef[]} */
export const TESTS = Object.freeze([T30, T31, T32, T33, T34, T35, T36]);
/** Register this file's tests in `reg`. @param {any} [reg] */
export const register = (reg = registry) => registerPhase(reg, TESTS, PHASE);
register();
