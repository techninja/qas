/** Ammonia fragment and geometry metrics for Target_Test T35. */
import { bondAngles, bondLengths } from '../metrics.js';
import { parseTraj, trajAtoms } from '../parseDumps.js';
import { n } from './experimentsHelpers.js';
import { T35_BOX } from './phaseA2T35.js';

const mean = (/** @type {number[]} */ xs) =>
  xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null;

/**
 * NH₃ fragments (components of `bonds` with one N and three H): count, atom ids, internal bonds.
 * @param {{i: number, el: string}[]} atoms @param {{i: number, j: number}[]} bonds
 */
export function nh3Fragments(atoms, bonds) {
  /** @type {Map<number, number>} */
  const parent = new Map(atoms.map((a) => [a.i, a.i]));
  const find = (/** @type {number} */ x) => {
    while (parent.get(x) !== x) x = /** @type {number} */ (parent.get(x));
    return x;
  };
  for (const { i, j } of bonds) if (parent.has(i) && parent.has(j)) parent.set(find(i), find(j));
  /** @type {Map<number, string[]>} */
  const groups = new Map();
  for (const a of atoms) groups.set(find(a.i), [...(groups.get(find(a.i)) ?? []), a.el]);
  const roots = new Set(
    [...groups]
      .filter(
        ([, els]) =>
          els.length === 4 &&
          els.filter((e) => e === 'N').length === 1 &&
          els.filter((e) => e === 'H').length === 3,
      )
      .map(([g]) => g),
  );
  const ids = new Set(atoms.filter((a) => roots.has(find(a.i))).map((a) => a.i));
  return { count: roots.size, ids, bonds: bonds.filter((b) => ids.has(b.i) && ids.has(b.j)) };
}
/**
 * T35 metrics of one row: `{ nh3, H3N, brokenNH, formedNH, r, theta, nR,
 * nTheta, frames }`, or `{ error }` when the row lacks its detail.
 * @param {Record<string, any>} row
 */
export function t35Metrics(row, box = T35_BOX) {
  const traj = parseTraj(row);
  if (!traj?.frames.length || !Array.isArray(row.bond_list))
    return { error: 'no traj/bond_list detail' };
  const snaps = trajAtoms(traj);
  const frag = nh3Fragments(snaps[snaps.length - 1], row.bond_list);
  const [rs, ths] = [/** @type {number[]} */ ([]), /** @type {number[]} */ ([])];
  let frames = 0;
  traj.frames.forEach((f, k) => {
    if (f.frame === 0) return;
    const atoms = snaps[k].filter((a) => frag.ids.has(a.i));
    rs.push(...bondLengths(atoms, frag.bonds, 'H', 'N', box));
    ths.push(...bondAngles(atoms, frag.bonds, 'N', 'H', box));
    frames++;
  });
  return {
    nh3: frag.count,
    H3N: n(row.products, 'H3N'),
    brokenNH: n(row.broken, 'H-N'),
    formedNH: n(row.formed, 'H-N'),
    r: mean(rs),
    theta: mean(ths),
    nR: rs.length,
    nTheta: ths.length,
    frames,
  };
}
