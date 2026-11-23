/**
 * Bond management — create, break, log.
 * @module sim/bondManager
 */

import SimState from '#store/SimState.js';
import { ELEMENTS } from '#data/elements.js';
import { getBondParams, computePaulingIonicPercent } from '#data/bondHelpers.js';
import { getAtomById } from '#sim/atomManager.js';
import { playQuantumSound } from '#utils/audioSynth.js';
import { syncAngles } from '#sim/wasmBridge.js';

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

/** @param {import('#sim/atomManager.js').Atom} atomA @param {import('#sim/atomManager.js').Atom} atomB @param {boolean} [silent] @param {boolean} [wasmDriven] @returns {boolean} */
export function createBond(atomA, atomB, silent = false, wasmDriven = false) {
  if (atomA.id === atomB.id) return false;
  if (
    SimState.bonds.some(
      (b) => (b.a === atomA.id && b.b === atomB.id) || (b.a === atomB.id && b.b === atomA.id),
    )
  )
    return false;
  const params = getBondParams(atomA.symbol, atomB.symbol);
  const ionicPct = computePaulingIonicPercent(atomA.symbol, atomB.symbol);
  const eqDist = params.r0;
  if (!wasmDriven && ionicPct >= 60) {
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
  if (!wasmDriven) {
    const dvx = atomB.vx - atomA.vx,
      dvy = atomB.vy - atomA.vy;
    atomA.vx += dvx * 0.225;
    atomA.vy += dvy * 0.225;
    atomB.vx -= dvx * 0.225;
    atomB.vy -= dvy * 0.225;
    SimState.waves.push({
      x: (atomA.x + atomB.x) * 0.5,
      y: (atomA.y + atomB.y) * 0.5,
      r: 10,
      maxR: 95,
      alpha: 0.85,
      color: '#22d3ee',
    });
    syncAngles();
    if (!silent) {
      playQuantumSound('bond', params.De);
      addReactionLog(
        `${atomA.symbol}+${atomB.symbol}→${atomA.symbol}–${atomB.symbol} (${ionicPct.toFixed(0)}% ionic)`,
        -params.De,
        ionicPct > 50 ? 'Ionic Snap' : 'Covalent Snap',
      );
    }
  }
  return true;
}

/** @param {number} bondIndex @param {string} [reason] @param {boolean} [wasmDriven] */
export function breakBond(bondIndex, reason = 'Dissociation', wasmDriven = false) {
  const bond = SimState.bonds[bondIndex];
  if (!bond) return;
  const atomA = getAtomById(bond.a),
    atomB = getAtomById(bond.b);
  SimState.bonds.splice(bondIndex, 1);
  if (!wasmDriven && atomA && atomB) {
    SimState.waves.push({
      x: (atomA.x + atomB.x) * 0.5,
      y: (atomA.y + atomB.y) * 0.5,
      r: 8,
      maxR: 75,
      alpha: 0.75,
      color: '#fb7185',
    });
    syncAngles();
    playQuantumSound('break', bond.De);
    addReactionLog(
      `${atomA.symbol}–${atomB.symbol} dissociated (${reason})`,
      +bond.De,
      'Endothermic',
    );
  }
}
