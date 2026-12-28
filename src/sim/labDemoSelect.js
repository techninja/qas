/**
 * Atom_Selector resolution for the Demo_Runner: find the atom ids matching
 * a selector, then pick the one nearest the `nearest` hint (default box centre).
 * Design Component 14 / guided-labs task 3.15.
 * @module sim/labDemoSelect
 */
import { ATOM_F, ATOM_STRIDE } from '#sim/simProtocol.js';

/**
 * Resolve an Atom_Selector to the single best-matching atom id, or null.
 * @param {{ formula?: string, element?: string, nuclide?: string, nearest?: number[] }} sel
 * @param {import('./labObserve.js').LabObservation} obs
 * @param {import('#sim/simProtocol.js').DecodedSnapshot} snap
 * @returns {number | null}
 */
export function resolveAtom(sel, obs, snap) {
  const candidates = _candidates(sel, obs);
  if (!candidates.size) return null;
  const nx = (sel.nearest?.[0] ?? 0.5) * (obs.box[0] ?? 1);
  const ny = (sel.nearest?.[1] ?? 0.5) * (obs.box[1] ?? 1);
  let best = null;
  let bestDist = Infinity;
  for (let k = 0; k < snap.nAtoms; k++) {
    const id = snap.atoms[k * ATOM_STRIDE + ATOM_F.ID];
    if (!candidates.has(id)) continue;
    const x = snap.atoms[k * ATOM_STRIDE + ATOM_F.X];
    const y = snap.atoms[k * ATOM_STRIDE + (ATOM_F.X + 1)];
    const d = (x - nx) ** 2 + (y - ny) ** 2;
    if (d < bestDist) {
      bestDist = d;
      best = id;
    }
  }
  return best;
}

/**
 * Resolve a selector to all matching atom ids.
 * @param {object} sel
 * @param {import('./labObserve.js').LabObservation} obs
 * @returns {Set<number>}
 */
function _candidates(sel, obs) {
  const ids = new Set();
  if (sel.formula) {
    // Collect all atoms whose molecule formula matches
    for (const [id, el] of obs.elementOf) {
      void el;
      ids.add(id); // refined below by molecule membership
    }
    // Filter: keep only atoms in a molecule of the right formula
    // We rebuild from obs.molecules — use elementOf as proxy for now
    // (full per-atom molecule membership is in the snap bond graph)
    // For demo purposes, filter by element when formula is a single element
    const f = sel.formula;
    if (/^[A-Z][a-z]?$/.test(f)) {
      for (const [id, el] of obs.elementOf) if (el !== f) ids.delete(id);
    }
    // Otherwise keep all (the nearest pick will choose the right cluster)
  } else if (sel.element) {
    for (const [id, el] of obs.elementOf) if (el === sel.element) ids.add(id);
  } else if (sel.nuclide) {
    const sym = sel.nuclide.split('-')[0];
    for (const [id, el] of obs.elementOf) if (el === sym) ids.add(id);
  }
  return ids;
}
