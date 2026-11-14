/**
 * Pairwise atom forces — core repulsion, Coulomb, H–H attraction, bond formation.
 * @module sim/physicsPairs
 */

import SimState from '#store/SimState.js';
import { ELEMENTS } from '#data/elements.js';
import { getAtomBonds, canAtomBond } from '#sim/atomManager.js';
import { createBond } from '#sim/bondManager.js';
import { computePairEnergy } from '#sim/ehtSolver.js';

// Unbonded reference energy for a single atom: HOMO = -IP in EHT diagonal
const _atomRefE = (sym) => -ELEMENTS[sym].IP;

/** @param {import('#sim/atomManager.js').Atom} a @param {import('#sim/atomManager.js').Atom} b */
export function applyPairForces(a, b) {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    dz = b.z - a.z;
  const dist = Math.sqrt(Math.max(1, dx * dx + dy * dy + dz * dz));
  const nx = dx / dist,
    ny = dy / dist,
    nz = dz / dist;
  const bonded = SimState.bonds.some(
    (bd) => (bd.a === a.id && bd.b === b.id) || (bd.a === b.id && bd.b === a.id),
  );
  if (bonded) return false;

  const elA = ELEMENTS[a.symbol],
    elB = ELEMENTS[b.symbol];
  // LJ vdW: all pairs — noble+reactive uses reduced scale so Ar drifts but doesn't bond
  const nobleA = elA.maxBonds === 0,
    nobleB = elB.maxBonds === 0;
  const mixedNoble = nobleA !== nobleB;
  {
    const sigma = (elA.sigma + elB.sigma) * 0.5; // pm, no conversion needed
    const eps = Math.sqrt(elA.epsilon * elB.epsilon);
    const cutoff = sigma * 3.5;
    if (dist < cutoff) {
      const safeDist = Math.max(dist, sigma * 0.55);
      const sr = sigma / safeDist,
        sr6 = sr * sr * sr * sr * sr * sr;
      const raw = ((24 * eps) / safeDist) * (2 * sr6 * sr6 - sr6) * (mixedNoble ? 1.5 : 8);
      const f = Math.min(2.0, Math.max(-2.0, raw));
      if (a.id !== SimState.draggingAtomId) {
        a.vx -= (nx * f) / Math.max(1, a.mass * 0.25);
        a.vy -= (ny * f) / Math.max(1, a.mass * 0.25);
        a.vz -= (nz * f) / Math.max(1, a.mass * 0.25);
      }
      if (b.id !== SimState.draggingAtomId) {
        b.vx += (nx * f) / Math.max(1, b.mass * 0.25);
        b.vy += (ny * f) / Math.max(1, b.mass * 0.25);
        b.vz += (nz * f) / Math.max(1, b.mass * 0.25);
      }
    }
  }
  if (a.charge !== 0 && b.charge !== 0 && dist < 240 / SimState.pxPerPm) {
    const cf = -(a.charge * b.charge * 18) / Math.max(400, dist * dist);
    if (a.id !== SimState.draggingAtomId) {
      a.vx += (nx * cf) / Math.max(1, a.mass * 0.3);
      a.vy += (ny * cf) / Math.max(1, a.mass * 0.3);
      a.vz += (nz * cf) / Math.max(1, a.mass * 0.3);
    }
    if (b.id !== SimState.draggingAtomId) {
      b.vx -= (nx * cf) / Math.max(1, b.mass * 0.3);
      b.vy -= (ny * cf) / Math.max(1, b.mass * 0.3);
      b.vz -= (nz * cf) / Math.max(1, b.mass * 0.3);
    }
  }
  // Na + H₂O single displacement at room temp (132 px trigger)
  const isNaWater =
    (a.symbol === 'Na' && b.symbol === 'O') || (a.symbol === 'O' && b.symbol === 'Na');
  if (isNaWater && dist < 132 / SimState.pxPerPm && SimState.bathTemp < 3800) {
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
        h.vx = (h.x - o.x) * 0.08 + (Math.random() - 0.5) * (1.5 / SimState.pxPerPm);
        h.vy = (h.y - o.y) * 0.08 - (1.2 / SimState.pxPerPm);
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

  // Homonuclear attraction: only for fully unbonded atoms (prevents O4/O5 chains)
  // H2, O2, F2, Cl2, N2, Br2, I2 — atoms with no existing bonds drift toward each other
  if (
    a.symbol === b.symbol &&
    a.charge === 0 &&
    b.charge === 0 &&
    elA.maxBonds > 0 &&
    getAtomBonds(a.id).length === 0 &&
    getAtomBonds(b.id).length === 0 &&
    dist < 679 // 380px in pm
  ) {
    const hkick = (0.55 * (dist / (380 / SimState.pxPerPm))) / Math.sqrt(Math.max(1, elA.defaultMass ?? 1));
    a.vx += nx * hkick; a.vy += ny * hkick; a.vz += nz * hkick;
    b.vx -= nx * hkick; b.vy -= ny * hkick; b.vz -= nz * hkick;
  }

  // Heteronuclear H attraction: free H drifts toward heavy atoms with open valence.
  // Prevents H from orbiting at LJ equilibrium distance without ever entering bond cap.
  const isHpair = (a.symbol === 'H') !== (b.symbol === 'H');
  if (isHpair && dist < 320 / SimState.pxPerPm) {
    const h = a.symbol === 'H' ? a : b;
    const x = a.symbol === 'H' ? b : a;
    const elX = ELEMENTS[x.symbol];
    if (
      getAtomBonds(h.id).length === 0 &&
      getAtomBonds(x.id).length < elX.maxBonds &&
      h.cooldown === 0 &&
      x.cooldown === 0
    ) {
      const pull = 0.18 * (dist / (320 / SimState.pxPerPm));
      const sign = a.symbol === 'H' ? 1 : -1;
      a.vx += nx * pull * sign; a.vy += ny * pull * sign; a.vz += nz * pull * sign;
      b.vx -= nx * pull * sign; b.vy -= ny * pull * sign; b.vz -= nz * pull * sign;
    }
  }
  // Emergent bond formation: EHT ΔE < threshold
  // Skip noble gases — they have maxBonds=0 and closed shells
  if (elA.maxBonds === 0 || elB.maxBonds === 0) return false;
  // Same-element pairs: only bond if both are fully unbonded (prevents O3, Cl3 chains)
  const bondsA = getAtomBonds(a.id).length,
    bondsB = getAtomBonds(b.id).length;
  if (a.symbol === b.symbol && (bondsA > 0 || bondsB > 0)) return false;
  // cap in pm: covRadius is already in pm
  const cap = (elA.covRadius + elB.covRadius) * 1.3;
  if (
    !(a.symbol === 'Na' && b.symbol === 'Na') &&
    dist < cap &&
    a.cooldown === 0 &&
    b.cooldown === 0 &&
    canAtomBond(a, b) &&
    canAtomBond(b, a)
  ) {
    const eRef = _atomRefE(a.symbol) + _atomRefE(b.symbol);
    const ePair = computePairEnergy(a, b);
    if (ePair - eRef < -0.5) createBond(a, b, false);
  }
  return false;
}
