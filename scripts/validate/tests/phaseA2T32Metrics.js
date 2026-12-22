/** Shell-population metrics for Target_Test T32. */
import { micDist } from '../metrics.js';
import { parseTraj, trajAtoms } from '../parseDumps.js';
import { T32_BOX, T32_FROM } from './phaseA2T32.js';

/**
 * Fraction of `cat` atoms with at least `need` `an` atoms within `cut` pm
 * in one snapshot; null when there is no `cat` atom.
 * @param {import('../metrics.js').Atom[]} atoms
 * @param {{ cat: string, an: string, cut: number, need: number }} s
 */
export function shellFraction(atoms, { cat, an, cut, need }, box = T32_BOX) {
  const cs = atoms.filter((a) => a.el === cat);
  if (!cs.length) return null;
  const as = atoms.filter((a) => a.el === an);
  const hit = cs.filter((c) => as.filter((a) => micDist(c, a, box) < cut).length >= need).length;
  return hit / cs.length;
}
/**
 * `{ mean, final, frames, n }` of one row for scene spec `s`, or `{ error }`.
 * @param {Record<string, any>} row
 * @param {{ cat: string, an: string, cut: number, need: number }} s
 */
export function t32Fraction(row, s, box = T32_BOX) {
  const traj = parseTraj(row);
  if (!traj?.frames.length) return { error: 'no traj detail' };
  const snaps = trajAtoms(traj);
  const win = snaps.filter((_, k) => traj.frames[k].frame >= T32_FROM);
  if (!win.length) return { error: `no traj frame at or after ${T32_FROM}` };
  const fs = win.map((a) => shellFraction(a, s, box));
  if (fs.some((f) => f === null)) return { error: `no ${s.cat} atom` };
  const last = snaps[snaps.length - 1];
  return {
    mean: /** @type {number[]} */ (fs).reduce((x, y) => x + y, 0) / fs.length,
    final: shellFraction(last, s, box),
    frames: win.length,
    n: last.filter((a) => a.el === s.cat).length,
  };
}
