/** Ozone fragment and geometry metrics for Target_Test T34. */
import { bondAngles, bondLengths } from '../metrics.js';
import { parseTraj, trajAtoms } from '../parseDumps.js';
import { n } from './experimentsHelpers.js';
import { T34_BOX } from './phaseA2T34.js';

const mean = (/** @type {number[]} */ xs) =>
  xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null;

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
  return {
    frags,
    atoms: frags.flat(),
    bonds: bonds.filter((b) => inFrag.has(b.i) && inFrag.has(b.j)),
  };
}
/**
 * T34 metrics of one row: `{ O3, frags, r, theta, nR, nTheta, others }`, or
 * `{ error }` when the row lacks its `traj`/`bond_list` detail.
 * @param {Record<string, any>} row
 */
export function t34Metrics(row, box = T34_BOX) {
  const traj = parseTraj(row);
  if (!traj?.frames.length || !Array.isArray(row.bond_list))
    return { error: 'no traj/bond_list detail' };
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
