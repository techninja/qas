/**
 * Pairwise atom forces — core repulsion, Coulomb, H–H attraction, bond formation.
 * @module sim/physicsPairs
 */

import SimState from '#store/SimState.js';
import { ELEMENTS } from '#data/elements.js';
import { getAtomBonds, canAtomBond } from '#sim/atomManager.js';
import { createBond } from '#sim/bondManager.js';

/** @param {import('#sim/atomManager.js').Atom} a @param {import('#sim/atomManager.js').Atom} b */
export function applyPairForces(a, b) {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const dist = Math.sqrt(Math.max(1, dx * dx + dy * dy));
  const nx = dx / dist,
    ny = dy / dist;
  const bonded = SimState.bonds.some(
    (bd) => (bd.a === a.id && bd.b === b.id) || (bd.a === b.id && bd.b === a.id),
  );
  if (bonded) return false;

  const minCore = (ELEMENTS[a.symbol].covRadius + ELEMENTS[b.symbol].covRadius) * 0.78;
  if (dist < minCore) {
    const f = (minCore - dist) * 0.18;
    if (a.id !== SimState.draggingAtomId) {
      a.vx -= (nx * f) / Math.max(1, a.mass * 0.25);
      a.vy -= (ny * f) / Math.max(1, a.mass * 0.25);
    }
    if (b.id !== SimState.draggingAtomId) {
      b.vx += (nx * f) / Math.max(1, b.mass * 0.25);
      b.vy += (ny * f) / Math.max(1, b.mass * 0.25);
    }
  }
  if (a.charge !== 0 && b.charge !== 0 && dist < 240) {
    const cf = -(a.charge * b.charge * 18) / Math.max(400, dist * dist);
    if (a.id !== SimState.draggingAtomId) {
      a.vx += (nx * cf) / Math.max(1, a.mass * 0.3);
      a.vy += (ny * cf) / Math.max(1, a.mass * 0.3);
    }
    if (b.id !== SimState.draggingAtomId) {
      b.vx -= (nx * cf) / Math.max(1, b.mass * 0.3);
      b.vy -= (ny * cf) / Math.max(1, b.mass * 0.3);
    }
  }
  if (
    a.symbol === 'H' &&
    b.symbol === 'H' &&
    a.charge === 0 &&
    b.charge === 0 &&
    getAtomBonds(a.id).length === 0 &&
    getAtomBonds(b.id).length === 0 &&
    dist < 380
  ) {
    a.vx += nx * 0.65;
    a.vy += ny * 0.65;
    b.vx -= nx * 0.65;
    b.vy -= ny * 0.65;
    if (dist < 85) {
      a.cooldown = 0;
      b.cooldown = 0;
      createBond(a, b, false);
      return true; // signal continue
    }
  }
  // Na + H₂O single displacement at room temp (132 px trigger)
  const isNaWater =
    (a.symbol === 'Na' && b.symbol === 'O') || (a.symbol === 'O' && b.symbol === 'Na');
  if (isNaWater && dist < 132 && SimState.bathTemp < 3800) {
    const na = a.symbol === 'Na' ? a : b;
    const o = a.symbol === 'O' ? a : b;
    const oHBonds = getAtomBonds(o.id).filter((bd) => {
      const nb = bd.a === o.id ? bd.b : bd.a;
      const nbAtom = SimState.atoms.find((x) => x.id === nb);
      return nbAtom?.symbol === 'H';
    });
    if (oHBonds.length >= 1 && getAtomBonds(na.id).length === 0) {
      const bondIdx = SimState.bonds.indexOf(oHBonds[0]);
      const hId = oHBonds[0].a === o.id ? oHBonds[0].b : oHBonds[0].a;
      const h = SimState.atoms.find((x) => x.id === hId);
      if (h && bondIdx !== -1) {
        SimState.bonds.splice(bondIdx, 1);
        h.charge = 0;
        h.electrons = 1;
        h.vx = (h.x - o.x) * 0.08 + (Math.random() - 0.5) * 1.5;
        h.vy = (h.y - o.y) * 0.08 - 1.2;
        h.cooldown = 45;
        na.charge = +1;
        na.electrons = 10;
        o.charge = -1;
        o.electrons = 9;
        createBond(na, o, false);
        return true;
      }
    }
  }

  const cap = (ELEMENTS[a.symbol].covRadius + ELEMENTS[b.symbol].covRadius) * 1.15;
  if (
    !(a.symbol === 'Na' && b.symbol === 'Na') &&
    dist < cap &&
    a.cooldown === 0 &&
    b.cooldown === 0 &&
    canAtomBond(a, b) &&
    canAtomBond(b, a)
  )
    createBond(a, b, false);
  return false;
}
