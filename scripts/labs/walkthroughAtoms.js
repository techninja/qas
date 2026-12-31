/**
 * Atom-resolution helpers for the Lab_Walkthrough_Test kit.
 * Reads decoded snapshots; no kernel calls.
 * @module scripts/labs/walkthroughAtoms
 */
import { ATOM_F, ATOM_STRIDE } from '../../src/sim/simProtocol.js';
import { EL_SYMBOLS } from '../../src/sim/simCoreReads.js';
import { ELEMENTS_ALL } from '../../src/data/elementsAll.js';

/** Symbol for atomic number Z (1-based), full 118-element table. */
export const symOfZ = (z) => ELEMENTS_ALL[z - 1]?.[1] ?? '?';

/** el_idx for a symbol in the 16-element page set, or 0 as fallback. */
export const elIdxOf = (sym) => {
  const i = EL_SYMBOLS.indexOf(sym);
  return i < 0 ? 0 : i;
};

export function elAt(decoded, k) {
  const COMP_STRIDE = 5;
  if (decoded.subatomic && decoded.comp) return symOfZ(decoded.comp[k * COMP_STRIDE]);
  return EL_SYMBOLS[decoded.atoms[k * ATOM_STRIDE + ATOM_F.EL]] ?? '?';
}

export function nuclideAt(decoded, k) {
  if (!decoded.comp || !decoded.subatomic) return '';
  const COMP_STRIDE = 5;
  const z = decoded.comp[k * COMP_STRIDE];
  const n = decoded.comp[k * COMP_STRIDE + 1];
  return `${symOfZ(z)}-${z + n}`;
}

export function resolveAtom(sel, decoded) {
  if (!sel) return null;
  const nx = (sel.nearest?.[0] ?? 0.5) * (decoded.box[0] ?? 1);
  const ny = (sel.nearest?.[1] ?? 0.5) * (decoded.box[1] ?? 1);
  let best = null,
    bestDist = Infinity;
  for (let k = 0; k < decoded.nAtoms; k++) {
    const id = decoded.atoms[k * ATOM_STRIDE + ATOM_F.ID];
    const el = elAt(decoded, k);
    const nuc = nuclideAt(decoded, k);
    let match = false;
    if (sel.formula) {
      match = /^[A-Z][a-z]?$/.test(sel.formula) ? el === sel.formula : true;
    } else if (sel.element) {
      match = el === sel.element;
    } else if (sel.nuclide) {
      match = nuc === sel.nuclide || el === sel.nuclide.split('-')[0];
    }
    if (!match) continue;
    const x = decoded.atoms[k * ATOM_STRIDE + ATOM_F.X];
    const y = decoded.atoms[k * ATOM_STRIDE + (ATOM_F.X + 1)];
    const d = (x - nx) ** 2 + (y - ny) ** 2;
    if (d < bestDist) {
      bestDist = d;
      best = id;
    }
  }
  return best;
}

export function atomX(decoded, id) {
  for (let k = 0; k < decoded.nAtoms; k++)
    if (decoded.atoms[k * ATOM_STRIDE + ATOM_F.ID] === id)
      return decoded.atoms[k * ATOM_STRIDE + ATOM_F.X];
  return 0;
}

export function atomY(decoded, id) {
  for (let k = 0; k < decoded.nAtoms; k++)
    if (decoded.atoms[k * ATOM_STRIDE + ATOM_F.ID] === id)
      return decoded.atoms[k * ATOM_STRIDE + (ATOM_F.X + 1)];
  return 0;
}

export function atomEl(decoded, id) {
  for (let k = 0; k < decoded.nAtoms; k++)
    if (decoded.atoms[k * ATOM_STRIDE + ATOM_F.ID] === id) return elAt(decoded, k);
  return '?';
}

export function atomNuclide(decoded, id) {
  for (let k = 0; k < decoded.nAtoms; k++)
    if (decoded.atoms[k * ATOM_STRIDE + ATOM_F.ID] === id) return nuclideAt(decoded, k);
  return '';
}
