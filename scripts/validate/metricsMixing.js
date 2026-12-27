/**
 * Mixing index for T46 (design Component 6, Req 25.2): the like-neighbour
 * fraction is the mean, over heavy atoms, of the share of its `k` (default 6)
 * nearest heavy-atom neighbours (minimum image) that belong to the same
 * species. Neighbours in the atom's own molecule are skipped when molecule
 * ids are known (`a.mol` or `bonds`), so a polyatomic heavy-atom species is
 * not counted as like with itself. Species default to the heavy atom's
 * element; pass `species` (atom → string) for molecule-type labels.
 * A separated two-phase box scores near 1; a random 50:50 mixture near 0.5.
 * @module scripts/validate/metricsMixing
 */
import { micDist } from './metrics.js';
import { moleculeIds } from './metricsClusters.js';
/** @typedef {import('./metrics.js').Atom} Atom */
/** @typedef {import('./metrics.js').Box} Box */
/** @typedef {import('./metrics.js').Bond} Bond */
/**
 * @param {Atom[]} atoms @param {Box} box
 * @param {{ k?: number, species?: (a: Atom) => string, bonds?: Bond[] | null }} [opt]
 * @returns {number | null} null when fewer than k + 1 heavy atoms
 */
export function likeNeighbourFraction(atoms, box, opt = {}) {
  const { k = 6, species = (a) => a.el, bonds = null } = opt;
  const heavy = atoms.filter((a) => a.el !== 'H');
  if (heavy.length < k + 1) return null;
  const hasMol =
    bonds !== null ||
    atoms.every(
      (a) => /** @type {any} */ (a).mol !== null && /** @type {any} */ (a).mol !== undefined,
    );
  const mol = hasMol ? moleculeIds(atoms, { bonds, box }) : null;
  let sum = 0,
    n = 0;
  for (const a of heavy) {
    const sa = species(a);
    const near = heavy
      .filter((b) => b !== a && !(mol && mol.get(a.i) === mol.get(b.i)))
      .map((b) => ({ b, d: micDist(a, b, box) }))
      .sort((x, y) => x.d - y.d || x.b.i - y.b.i)
      .slice(0, k);
    if (near.length < k) continue;
    sum += near.filter(({ b }) => species(b) === sa).length / k;
    n++;
  }
  return n ? sum / n : null;
}
/**
 * T46 change: final − frame-0 like-neighbour fraction (pass when ≥ 0.10).
 * @param {Atom[]} first @param {Atom[]} last @param {Box} box @param {Parameters<typeof likeNeighbourFraction>[2]} [opt]
 */
export function mixingChange(first, last, box, opt = {}) {
  const a = likeNeighbourFraction(first, box, opt),
    b = likeNeighbourFraction(last, box, opt);
  return {
    first: a,
    last: b,
    delta: a === null || b === null ? null : b - a,
  };
}
