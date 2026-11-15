/**
 * Bond management — create, break, log.
 * @module sim/bondManager
 */

import SimState from '#store/SimState.js';
import { ELEMENTS } from '#data/elements.js';
import { getBondParams, computePaulingIonicPercent } from '#data/bondHelpers.js';
import { getAtomById } from '#sim/atomManager.js';
import { playQuantumSound } from '#utils/audioSynth.js';

export { detectMolecules } from '#sim/moleculeDetector.js';

/** @param {string} text @param {number} deltaH @param {string} [tag] */
export function addReactionLog(text, deltaH, tag = 'Reaction') {
  SimState.lastDeltaH = deltaH;
  SimState.reactionLog.unshift({
    time: new Date().toLocaleTimeString([], {
      hour12: false,
      minute: '2-digit',
      second: '2-digit',
    }),
    text,
    deltaH,
    tag,
  });
  if (SimState.reactionLog.length > 30) SimState.reactionLog.pop();
}

/** @param {import('#sim/atomManager.js').Atom} atomA @param {import('#sim/atomManager.js').Atom} atomB @param {boolean} [silent] @returns {boolean} */
export function createBond(atomA, atomB, silent = false) {
  if (atomA.id === atomB.id) return false;
  if (
    SimState.bonds.some(
      (b) => (b.a === atomA.id && b.b === atomB.id) || (b.a === atomB.id && b.b === atomA.id),
    )
  )
    return false;
  const params = getBondParams(atomA.symbol, atomB.symbol);
  const ionicPct = computePaulingIonicPercent(atomA.symbol, atomB.symbol);
  const eqDist = params.r0; // pm — matches BAOAB unit system
  if (ionicPct >= 60) {
    const elA = ELEMENTS[atomA.symbol],
      elB = ELEMENTS[atomB.symbol];
    if (elA.chi < elB.chi && atomA.charge === 0 && atomB.charge === 0) {
      atomA.charge = +1;
      atomA.electrons = Math.max(0, elA.Z - 1);
      atomB.charge = -1;
      atomB.electrons = elB.Z + 1;
    } else if (elB.chi < elA.chi && atomA.charge === 0 && atomB.charge === 0) {
      atomB.charge = +1;
      atomB.electrons = Math.max(0, elB.Z - 1);
      atomA.charge = -1;
      atomA.electrons = elA.Z + 1;
    }
  }
  SimState.bonds.push({
    a: atomA.id,
    b: atomB.id,
    De: params.De,
    r0_pm: params.r0,
    alpha: params.alpha ?? 1.8,
    eqDist,
    ionicPct,
  });
  // Bleed relative velocity on bond formation so atoms don't immediately bounce apart
  const dvx = atomB.vx - atomA.vx,
    dvy = atomB.vy - atomA.vy;
  const bleed = 0.45;
  atomA.vx += dvx * bleed * 0.5;
  atomA.vy += dvy * bleed * 0.5;
  atomB.vx -= dvx * bleed * 0.5;
  atomB.vy -= dvy * bleed * 0.5;
  SimState.waves.push({
    x: (atomA.x + atomB.x) * 0.5,
    y: (atomA.y + atomB.y) * 0.5,
    r: 10,
    maxR: 95,
    alpha: 0.85,
    color: '#22d3ee',
  });
  if (!silent) {
    playQuantumSound('bond', params.De);
    addReactionLog(
      `${atomA.symbol}+${atomB.symbol}→${atomA.symbol}–${atomB.symbol} (${ionicPct.toFixed(0)}% ionic)`,
      -params.De,
      ionicPct > 50 ? 'Ionic Snap' : 'Covalent Snap',
    );
  }
  return true;
}

/** @param {number} bondIndex @param {string} [reason] */
export function breakBond(bondIndex, reason = 'Dissociation') {
  const bond = SimState.bonds[bondIndex];
  if (!bond) return;
  const atomA = getAtomById(bond.a),
    atomB = getAtomById(bond.b);
  SimState.bonds.splice(bondIndex, 1);
  if (atomA && atomB) {
    // Cooldown scales with bond strength — strong bonds leave longer refractory period
    // H gets a short cooldown so it can quickly find a new partner after dissociation
    const isH = atomA.symbol === 'H' || atomB.symbol === 'H';
    const cd = isH ? 8 : Math.round(20 + Math.min(bond.De, 600) * 0.06);
    atomA.cooldown = cd;
    atomB.cooldown = cd;
    const dChi = Math.abs(ELEMENTS[atomA.symbol].chi - ELEMENTS[atomB.symbol].chi);
    if (dChi >= 0.9 && (atomA.symbol === 'H' || atomB.symbol === 'H')) {
      const h = atomA.symbol === 'H' ? atomA : atomB;
      const x = atomA.symbol === 'H' ? atomB : atomA;
      h.charge = +1;
      h.electrons = 0;
      x.charge = -1;
      x.electrons = ELEMENTS[x.symbol].Z + 1;
    }
    SimState.waves.push({
      x: (atomA.x + atomB.x) * 0.5,
      y: (atomA.y + atomB.y) * 0.5,
      r: 8,
      maxR: 75,
      alpha: 0.75,
      color: '#fb7185',
    });
    playQuantumSound('break', bond.De);
    addReactionLog(
      `${atomA.symbol}–${atomB.symbol} dissociated (${reason})`,
      +bond.De,
      'Endothermic',
    );
  }
}
