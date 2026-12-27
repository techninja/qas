/**
 * Per-molecule Dipole_Moments (design Component 6, Req 24.1, 24.2). Each
 * molecule is unwrapped along its reported bonds by minimum-image steps
 * (atoms not reached by a bond are placed at the minimum image of the
 * molecule's first atom), then μ = Σ qᵢ (rᵢ − r₀) in e·pm, converted with
 * 1 D = 20.819434 e·pm. r₀ is the geometric centre of the unwrapped
 * molecule: μ of a neutral molecule does not depend on it, and for an ion it
 * makes the result independent of the box origin. Charges are `a.q` (e).
 * @module scripts/validate/metricsDipole
 */
import { micVec } from './metrics.js';
import { moleculeIds, groupByMolecule } from './metricsClusters.js';
/** @typedef {import('./metrics.js').Atom & { q?: number }} QAtom */
/** @typedef {import('./metrics.js').Box} Box */
/** @typedef {import('./metrics.js').Bond} Bond */
/** e·pm per debye: 1 D = 1e-21 / c C·m = 3.33564e-30 C·m; / (1.602176634e-19 C · 1e-12 m). */
export const E_PM_PER_DEBYE = 20.819434;
/** e·pm → debye. @param {number} ePm */
export const ePmToDebye = (ePm) => ePm / E_PM_PER_DEBYE;
/**
 * Unwrapped copies of one molecule's atoms: BFS along `bonds` from the first
 * atom, each neighbour at its predecessor + the minimum-image bond vector.
 * @param {QAtom[]} atoms one molecule @param {Bond[] | null} bonds @param {Box} box @returns {QAtom[]}
 */
export function unwrapMolecule(atoms, bonds, box) {
  if (!atoms.length) return [];
  const by = new Map(atoms.map((a) => [a.i, a]));
  /** @type {Map<number, number[]>} */ const nb = new Map();
  for (const { i, j } of bonds ?? [])
    if (by.has(i) && by.has(j)) {
      nb.set(i, [...(nb.get(i) ?? []), j]);
      nb.set(j, [...(nb.get(j) ?? []), i]);
    }
  const root = atoms[0];
  /** @type {Map<number, QAtom>} */ const placed = new Map([[root.i, { ...root }]]);
  const queue = [root.i];
  while (queue.length) {
    const k = /** @type {number} */ (queue.shift());
    const p = /** @type {QAtom} */ (placed.get(k));
    for (const j of nb.get(k) ?? []) {
      if (placed.has(j)) continue;
      const a = /** @type {QAtom} */ (by.get(j));
      const [dx, dy, dz] = micVec(/** @type {QAtom} */ (by.get(k)), a, box);
      placed.set(j, { ...a, x: p.x + dx, y: p.y + dy, z: p.z + dz });
      queue.push(j);
    }
  }
  return atoms.map((a) => {
    const u = placed.get(a.i);
    if (u) return u;
    const [dx, dy, dz] = micVec(root, a, box);
    return { ...a, x: root.x + dx, y: root.y + dy, z: root.z + dz };
  });
}
/**
 * Dipole of one unwrapped molecule: `{ vec }` (e·pm), `debye` (|μ| in D), `q` (net e).
 * @param {QAtom[]} atoms
 */
export function moleculeDipole(atoms) {
  const n = atoms.length || 1;
  const c = [0, 0, 0];
  for (const a of atoms) [c[0], c[1], c[2]] = [c[0] + a.x / n, c[1] + a.y / n, c[2] + a.z / n];
  const vec = [0, 0, 0];
  let q = 0;
  for (const a of atoms) {
    const qi = a.q ?? 0;
    q += qi;
    vec[0] += qi * (a.x - c[0]);
    vec[1] += qi * (a.y - c[1]);
    vec[2] += qi * (a.z - c[2]);
  }
  return { vec, debye: ePmToDebye(Math.hypot(...vec)), q };
}
/**
 * Per-molecule dipoles of one frame, in ascending molecule id. Molecules from
 * `moleculeIds` (`a.mol`, `bonds`, or H attachment).
 * @param {QAtom[]} atoms @param {Box} box @param {{ bonds?: Bond[] | null }} [opt]
 * @returns {{ mol: number, formula: string, debye: number, vec: number[], q: number }[]}
 */
export function dipoles(atoms, box, { bonds = null } = {}) {
  const mol = moleculeIds(atoms, { bonds, box });
  return [...groupByMolecule(atoms, mol)]
    .sort(([a], [b]) => a - b)
    .map(([id, as]) => ({
      mol: id,
      formula: formula(as),
      ...moleculeDipole(unwrapMolecule(as, bonds, box)),
    }));
}
/** Hill-order formula of a molecule (C, H first, then alphabetical), e.g. "H2O". @param {QAtom[]} as */
export function formula(as) {
  /** @type {Record<string, number>} */ const n = {};
  for (const a of as) n[a.el] = (n[a.el] ?? 0) + 1;
  const els = Object.keys(n).sort();
  const order = n.C ? ['C', 'H', ...els.filter((e) => e !== 'C' && e !== 'H')] : els;
  return order
    .filter((e) => n[e])
    .map((e) => e + (n[e] > 1 ? n[e] : ''))
    .join('');
}
