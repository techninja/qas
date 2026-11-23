/**
 * Atom creation and query helpers.
 * @module sim/atomManager
 */

import SimState from '#store/SimState.js';
import { ELEMENTS } from '#data/elements.js';
import { pxToPm } from '#utils/coords.js';
import { wasmAddAtom, wasmRemoveAtom } from '#sim/wasmBridge.js';

/**
 * @typedef {{ id:number, symbol:string, mass:number, neutrons:number, electrons:number, charge:number, x:number, y:number, vx:number, vy:number, phase:number, cooldown:number }} Atom
 * @typedef {{ a:number, b:number, De:number, r0_pm:number, eqDist:number, ionicPct:number }} Bond
 */

/**
 * @param {string} symbol
 * @param {number} x_px @param {number} y_px
 * @param {number} [vx] @param {number} [vy]
 * @param {number|null} [customMass]
 * @param {number} [customCharge]
 * @returns {Atom}
 */
export function createAtom(
  symbol,
  x_px,
  y_px,
  vx = 0,
  vy = 0,
  customMass = null,
  customCharge = 0,
) {
  const el = ELEMENTS[symbol];
  const mass = customMass ?? el.defaultMass;
  const atom = {
    id: SimState.nextId++,
    symbol,
    mass,
    neutrons: Math.max(0, Math.round(mass - el.Z)),
    electrons: Math.max(0, el.Z - customCharge),
    charge: customCharge,
    x: pxToPm(x_px),
    y: pxToPm(y_px),
    z: 0,
    vx,
    vy,
    vz: 0,
    phase: Math.random() * Math.PI * 2,
    cooldown: 0,
  };
  SimState.atoms.push(atom);
  atom.wasmSlot = wasmAddAtom(atom);
  if (SimState.selectedAtomId === null) SimState.selectedAtomId = atom.id;
  return atom;
}

/** @param {number} id */
export function removeAtom(id) {
  const idx = SimState.atoms.findIndex((a) => a.id === id);
  if (idx < 0) return;
  wasmRemoveAtom(id);
  SimState.atoms.splice(idx, 1);
  if (SimState.selectedAtomId === id) SimState.selectedAtomId = null;
}

/** @param {number} id @returns {Atom|null} */
export function getAtomById(id) {
  return SimState.atoms.find((a) => a.id === id) ?? null;
}

/** @param {number} atomId @returns {Bond[]} */
export function getAtomBonds(atomId) {
  return SimState.bonds.filter((b) => b.a === atomId || b.b === atomId);
}

/**
 * @param {Atom} atom
 * @param {Atom|null} [partner]
 * @returns {boolean}
 */
export function canAtomBond(atom, partner = null) {
  if (SimState.bathTemp > 3800) return false;
  const el = ELEMENTS[atom.symbol];
  if (!el || el.maxBonds === 0) return false;
  const bonds = getAtomBonds(atom.id);
  // O can take a 3rd bond only for bare H⁺ proton solvation → H₃O⁺
  if (
    atom.symbol === 'O' &&
    bonds.length === 2 &&
    partner?.symbol === 'H' &&
    partner.charge === 1 &&
    partner.electrons === 0
  ) {
    return true;
  }
  return bonds.length < el.maxBonds;
}
