/**
 * Reaction rules A — acid/base neutralization and Na+water displacement.
 * @module sim/reactionRulesA
 */

import SimState from '#store/SimState.js';
import { createBond, addReactionLog } from '#sim/bondManager.js';
import { updateExperimentHud } from '#sim/experimentHud.js';
import { playQuantumSound } from '#utils/audioSynth.js';

function wave(cx, cy, color) {
  SimState.waves.push({ x: cx, y: cy, r: 14, maxR: 155, alpha: 0.95, color });
}

/** @param {object} byKey @param {number} cx @param {number} cy @param {boolean} forceSpark @returns {boolean} */
export function tryNeutralization(byKey, cx, cy, forceSpark) {
  if (!byKey['HCl'] || !byKey['NaOH']) return false;
  const hcl = byKey['HCl'][0],
    naoh = byKey['NaOH'][0];
  if (
    !forceSpark &&
    Math.hypot(hcl.cx - naoh.cx, hcl.bottomY - naoh.bottomY) >= 115 &&
    SimState.bathTemp <= 450
  )
    return false;
  const ids = new Set([...hcl.atomIds, ...naoh.atomIds]);
  SimState.bonds = SimState.bonds.filter((b) => !ids.has(b.a) && !ids.has(b.b));
  const cl = hcl.atoms.find((a) => a.symbol === 'Cl'),
    hA = hcl.atoms.find((a) => a.symbol === 'H');
  const na = naoh.atoms.find((a) => a.symbol === 'Na'),
    oB = naoh.atoms.find((a) => a.symbol === 'O'),
    hB = naoh.atoms.find((a) => a.symbol === 'H');
  if (!cl || !hA || !na || !oB || !hB) return false;
  oB.x = cx - 70;
  oB.y = cy;
  oB.charge = 0;
  oB.electrons = 8;
  hB.x = cx - 110;
  hB.y = cy + 32;
  hA.x = cx - 30;
  hA.y = cy + 32;
  hA.charge = 0;
  hA.electrons = 1;
  createBond(oB, hB, true);
  createBond(oB, hA, true);
  na.x = cx + 70;
  na.y = cy;
  cl.x = cx + 132;
  cl.y = cy;
  createBond(na, cl, true);
  wave(cx, cy, '#34d399');
  playQuantumSound('bond', 459);
  addReactionLog('HCl+NaOH→NaCl+H₂O (ΔH=−57 kJ/mol)', -57, 'Neutralization');
  updateExperimentHud(true);
  return true;
}

/** @param {object} byKey @param {number} cx @param {number} cy @param {boolean} forceSpark @returns {boolean} */
export function trySodiumWater(byKey, cx, cy, forceSpark) {
  if (!(byKey['Na'] || byKey['Na2']) || !byKey['H2O']) return false;
  if (!forceSpark && SimState.bathTemp <= 450) return false;
  const nas = SimState.atoms.filter((a) => a.symbol === 'Na'),
    os = SimState.atoms.filter((a) => a.symbol === 'O'),
    hs = SimState.atoms.filter((a) => a.symbol === 'H');
  if (nas.length < 2 || os.length < 2 || hs.length < 4) return false;
  SimState.bonds = [];
  for (let k = 0; k < 2; k++) {
    const y = k === 0 ? -55 : 55;
    nas[k].x = cx - 95;
    nas[k].y = cy + y;
    os[k].x = cx - 38;
    os[k].y = cy + y;
    os[k].charge = -1;
    hs[k].x = cx + 12;
    hs[k].y = cy + y;
    hs[k].charge = 0;
    createBond(nas[k], os[k], true);
    createBond(os[k], hs[k], true);
  }
  hs[2].x = cx + 95;
  hs[2].y = cy - 10;
  hs[2].vx = 1.8;
  hs[2].vy = -1.4;
  hs[3].x = cx + 138;
  hs[3].y = cy - 10;
  hs[3].vx = 1.8;
  hs[3].vy = -1.4;
  createBond(hs[2], hs[3], true);
  wave(cx, cy, '#f43f5e');
  playQuantumSound('bond', 520);
  addReactionLog('2Na+2H₂O→2NaOH+H₂↑ (ΔH=−368 kJ/mol)', -368, 'Redox');
  updateExperimentHud(true);
  return true;
}
