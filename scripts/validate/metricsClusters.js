/**
 * Clusters and molecule assignment (design Component 6, Req 19.5, 19.6,
 * 20.4, 20.5). Pure functions on one frame of atoms `{ i, el, x, y, z }` (pm)
 * and a box `[W, H, D]` (pm; 0 or missing means "not periodic").
 *
 * Molecules come from, in order: an `a.mol` field on every atom; the reported
 * bonds (`{ i, j }` by atom id, union-find); or, without either, each heavy
 * atom is its own molecule and each H joins its nearest heavy atom within
 * `hCut` (default 130 pm, above every X–H bond length in the catalogue).
 * @module scripts/validate/metricsClusters
 */
import { micDist } from './metrics.js';
/** @typedef {import('./metrics.js').Atom} Atom */
/** @typedef {import('./metrics.js').Box} Box */
/** @typedef {import('./metrics.js').Bond} Bond */
/** Default X–H attachment cutoff (pm) when no bonds are given. */
export const H_ATTACH_PM = 130;
/** Union-find over `n` items; returns `find`, `union`, and `groups()` (index lists, in first-index order). */
export function unionFind(/** @type {number} */ n) {
  const p = Array.from({ length: n }, (_, k) => k);
  const find = (/** @type {number} */ k) => {
    while (p[k] !== k) k = p[k] = p[p[k]];
    return k;
  };
  const union = (/** @type {number} */ a, /** @type {number} */ b) => {
    const ra = find(a),
      rb = find(b);
    if (ra !== rb) p[Math.max(ra, rb)] = Math.min(ra, rb);
  };
  const groups = () => {
    /** @type {Map<number, number[]>} */ const m = new Map();
    for (let k = 0; k < n; k++) {
      const r = find(k);
      m.set(r, [...(m.get(r) ?? []), k]);
    }
    return [...m.values()];
  };
  return { find, union, groups };
}
/**
 * Molecule id per atom id (Map), ids are the smallest atom id in the molecule.
 * @param {Atom[]} atoms @param {{ bonds?: Bond[] | null, box?: Box, hCut?: number }} [opt]
 * @returns {Map<number, number>}
 */
export function moleculeIds(atoms, { bonds = null, box = null, hCut = H_ATTACH_PM } = {}) {
  if (
    atoms.length &&
    atoms.every(
      (a) => /** @type {any} */ (a).mol !== null && /** @type {any} */ (a).mol !== undefined,
    )
  )
    return new Map(atoms.map((a) => [a.i, /** @type {any} */ (a).mol]));
  const idx = new Map(atoms.map((a, k) => [a.i, k]));
  const uf = unionFind(atoms.length);
  if (bonds) {
    for (const { i, j } of bonds) {
      const a = idx.get(i),
        b = idx.get(j);
      if (a !== undefined && b !== undefined) uf.union(a, b);
    }
  } else {
    const heavy = atoms.map((a, k) => [a, k]).filter(([a]) => /** @type {Atom} */ (a).el !== 'H');
    atoms.forEach((h, k) => {
      if (h.el !== 'H') return;
      let best = -1,
        bd = hCut;
      for (const [a, ka] of heavy) {
        const d = micDist(h, /** @type {Atom} */ (a), box);
        if (d < bd) [bd, best] = [d, /** @type {number} */ (ka)];
      }
      if (best >= 0) uf.union(k, best);
    });
  }
  /** @type {Map<number, number>} */ const out = new Map();
  for (const g of uf.groups()) {
    const id = Math.min(...g.map((k) => atoms[k].i));
    for (const k of g) out.set(atoms[k].i, id);
  }
  return out;
}
/** Atoms grouped by molecule id. @param {Atom[]} atoms @param {Map<number, number>} mol @returns {Map<number, Atom[]>} */
export function groupByMolecule(atoms, mol) {
  /** @type {Map<number, Atom[]>} */ const m = new Map();
  for (const a of atoms) {
    const id = mol.get(a.i) ?? a.i;
    m.set(id, [...(m.get(id) ?? []), a]);
  }
  return m;
}
/**
 * Distance clusters: atoms (optionally only element `el`) linked when their
 * minimum-image distance is ≤ `cutoff`. Returns cluster sizes, largest first.
 * @param {Atom[]} atoms @param {Box} box @param {number} cutoff @param {{ el?: string }} [opt]
 */
export function distanceClusters(atoms, box, cutoff, { el } = {}) {
  const xs = el ? atoms.filter((a) => a.el === el) : atoms;
  const uf = unionFind(xs.length);
  for (let p = 0; p < xs.length; p++)
    for (let q = p + 1; q < xs.length; q++)
      if (micDist(xs[p], xs[q], box) <= cutoff) uf.union(p, q);
  return uf
    .groups()
    .map((g) => g.length)
    .sort((a, b) => b - a);
}
/** Cluster sizes from `n` items and linked index pairs, largest first. @param {number} n @param {Iterable<[number, number]>} links */
export function clusterSizes(n, links) {
  const uf = unionFind(n);
  for (const [a, b] of links) uf.union(a, b);
  return uf
    .groups()
    .map((g) => g.length)
    .sort((a, b) => b - a);
}
/** Total items in `sizes`. @param {number[]} sizes */
const total = (sizes) => sizes.reduce((s, x) => s + x, 0);
/** Fraction of items in the largest cluster; 0 for no items. @param {number[]} sizes */
export function largestClusterFraction(sizes) {
  const n = total(sizes);
  return n ? Math.max(...sizes) / n : 0;
}
/** Fraction of items in clusters of at least `k` items; 0 for no items. @param {number[]} sizes @param {number} k */
export function fractionInClusters(sizes, k) {
  const n = total(sizes);
  return n ? total(sizes.filter((s) => s >= k)) / n : 0;
}
/** Ar cluster criterion r ≤ 1.2 · 2^{1/6} · σ (pm) for the active non-bonded σ_ArAr. @param {number} sigma */
export function argonClusterCutoff(sigma) {
  return 1.2 * 2 ** (1 / 6) * sigma;
}
