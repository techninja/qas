/**
 * Molecule detection for the Lab_Observer: union-find over the snapshot's
 * reported bonds, then classifyCluster on each component.
 * Design Component 11 / guided-labs task 3.3.
 * @module sim/labObserveMolecules
 */
import { classifyCluster } from '#data/moleculeClassifier.js';
import { ATOM_F, ATOM_STRIDE, BOND_STRIDE, COMP_F, COMP_STRIDE } from '#sim/simProtocol.js';
import { EL_SYMBOLS } from '#sim/simCoreReads.js';
import { ELEMENTS_ALL } from '#data/elementsAll.js';

/** Symbol for atomic number Z (1-based), using the full 118-element table. */
const symOfZ = (z) => ELEMENTS_ALL[z - 1]?.[1] ?? '?';

/**
 * Element symbol for atom at index `k` in the snapshot.
 * Uses the composition Z when the Subatomic_Layer is on, else el_idx.
 * @param {Float64Array} atoms @param {Float64Array|null} comp
 * @param {number} k @param {boolean} subatomic
 */
export function elSymbol(atoms, comp, k, subatomic) {
  if (subatomic && comp) {
    const z = comp[k * COMP_STRIDE + COMP_F.Z];
    return symOfZ(z);
  }
  return EL_SYMBOLS[atoms[k * ATOM_STRIDE + ATOM_F.EL]] ?? '?';
}

/**
 * Nuclide string "El-A" for atom at index `k`, or '' when not subatomic.
 * @param {Float64Array} atoms @param {Float64Array|null} comp
 * @param {number} k @param {boolean} subatomic
 */
export function nuclideStr(atoms, comp, k, subatomic) {
  if (!subatomic || !comp) return '';
  const z = comp[k * COMP_STRIDE + COMP_F.Z];
  const n = comp[k * COMP_STRIDE + COMP_F.N];
  const sym = symOfZ(z);
  return `${sym}-${z + n}`;
}

/**
 * Build molecule formula counts and element/nuclide maps from a snapshot.
 * @param {{ nAtoms: number, atoms: Float64Array, bonds: Float64Array,
 *   nBonds: number, comp: Float64Array|null, subatomic: boolean,
 *   box: number[] }} snap
 * @returns {{ molecules: Map<string,number>, elements: Map<string,number>,
 *   nuclides: Map<string,number>, elementOf: Map<number,string>,
 *   bonds: Set<string>, bondPairs: Map<string,number> }}
 */
export function observeMolecules(snap) {
  const { nAtoms, atoms, bonds, nBonds, comp, subatomic } = snap;

  // Build id→index and adjacency
  const idToK = new Map();
  for (let k = 0; k < nAtoms; k++) idToK.set(atoms[k * ATOM_STRIDE + ATOM_F.ID], k);

  const adj = new Map();
  const bondSet = new Set();
  const bondPairs = new Map();
  for (let b = 0; b < nBonds; b++) {
    const ia = bonds[b * BOND_STRIDE],
      ib = bonds[b * BOND_STRIDE + 1];
    const key = `${Math.min(ia, ib)}:${Math.max(ia, ib)}`;
    bondSet.add(key);
    if (!adj.has(ia)) adj.set(ia, []);
    if (!adj.has(ib)) adj.set(ib, []);
    adj.get(ia).push(ib);
    adj.get(ib).push(ia);
    const ka = idToK.get(ia),
      kb = idToK.get(ib);
    if (ka !== undefined && kb !== undefined) {
      const ea = elSymbol(atoms, comp, ka, subatomic);
      const eb = elSymbol(atoms, comp, kb, subatomic);
      const pk = [ea, eb].sort().join('-');
      bondPairs.set(pk, (bondPairs.get(pk) ?? 0) + 1);
    }
  }

  // Union-find clusters
  const visited = new Set();
  const molecules = new Map();
  const elements = new Map();
  const nuclides = new Map();
  const elementOf = new Map();

  for (let k = 0; k < nAtoms; k++) {
    const id = atoms[k * ATOM_STRIDE + ATOM_F.ID];
    const el = elSymbol(atoms, comp, k, subatomic);
    const nuc = nuclideStr(atoms, comp, k, subatomic);
    elements.set(el, (elements.get(el) ?? 0) + 1);
    if (nuc) nuclides.set(nuc, (nuclides.get(nuc) ?? 0) + 1);
    elementOf.set(id, el);
    if (visited.has(id)) continue;
    // BFS cluster
    const cluster = [];
    const queue = [id];
    while (queue.length) {
      const cur = queue.shift();
      if (visited.has(cur)) continue;
      visited.add(cur);
      const ki = idToK.get(cur);
      if (ki !== undefined) {
        const sym = elSymbol(atoms, comp, ki, subatomic);
        const mass = atoms[ki * ATOM_STRIDE + ATOM_F.MASS];
        const charge = atoms[ki * ATOM_STRIDE + ATOM_F.Q];
        cluster.push({ id: cur, el: sym, symbol: sym, mass, charge });
      }
      for (const nb of adj.get(cur) ?? []) if (!visited.has(nb)) queue.push(nb);
    }
    const info = classifyCluster(cluster);
    const formula = info?.key ?? el;
    molecules.set(formula, (molecules.get(formula) ?? 0) + 1);
  }

  return {
    molecules,
    elements,
    nuclides,
    elementOf,
    bonds: bondSet,
    bondPairs,
  };
}
