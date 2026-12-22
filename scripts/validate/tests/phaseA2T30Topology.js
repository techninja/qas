/** Topology-based OH⁻ tracking for Target_Test T30. */
import { T30_BOND_PM } from './phaseA2T30.js';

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
      const dx = f.pos[3 * a] - f.pos[3 * b],
        dy = f.pos[3 * a + 1] - f.pos[3 * b + 1],
        dz = f.pos[3 * a + 2] - f.pos[3 * b + 2];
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
    f0.i.forEach((/** @type {number} */ i, /** @type {number} */ k) =>
      g.set(find(i), [...(g.get(find(i)) ?? []), f0.el[k]]),
    );
    return g;
  };
  const find0 = fragmentsOf(f0.i, nearPairs(f0));
  const at0 = groups(find0);
  const find = fragmentsOf(
    f0.i,
    row.bond_list.map((/** @type {{i: number, j: number}} */ b) => [b.i, b.j]),
  );
  const fin = groups(find);
  return f0.i
    .filter(
      (/** @type {number} */ i, /** @type {number} */ k) =>
        f0.el[k] === 'O' && formula(at0.get(find0(i)) ?? []) === 'HO',
    )
    .map((/** @type {number} */ i) => formula(/** @type {string[]} */ (fin.get(find(i)))));
}
