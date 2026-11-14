/**
 * Reaction rules B — combustion and decomposition reactions.
 * @module sim/reactionRulesB
 */

import SimState from '#store/SimState.js';
import { createBond, addReactionLog } from '#sim/bondManager.js';
import { updateExperimentHud } from '#sim/experimentHud.js';
import { playQuantumSound } from '#utils/audioSynth.js';

function wave(cx, cy, color) {
  SimState.waves.push({ x: cx, y: cy, r: 14, maxR: 155, alpha: 0.95, color });
}

/** @param {object} byKey @param {number} cx @param {number} cy @param {boolean} forceSpark @returns {boolean} */
export function tryKnallgas(byKey, cx, cy, forceSpark) {
  if (!byKey['H2'] || byKey['H2'].length < 2 || !byKey['O2']) return false;
  const o2 = byKey['O2'][0],
    h2a = byKey['H2'][0];
  if (
    !forceSpark &&
    SimState.bathTemp < 680 &&
    Math.hypot(o2.cx - h2a.cx, o2.bottomY - h2a.bottomY) >= 72
  )
    return false;
  const os = SimState.atoms.filter((a) => a.symbol === 'O'),
    hs = SimState.atoms.filter((a) => a.symbol === 'H');
  if (os.length < 2 || hs.length < 4) return false;
  SimState.bonds = [];
  for (let k = 0; k < 2; k++) {
    const x = k === 0 ? -85 : 85;
    os[k].x = cx + x;
    os[k].y = cy - 10;
    hs[k * 2].x = cx + x - 40;
    hs[k * 2].y = cy + 28;
    hs[k * 2 + 1].x = cx + x + 40;
    hs[k * 2 + 1].y = cy + 28;
    createBond(os[k], hs[k * 2], true);
    createBond(os[k], hs[k * 2 + 1], true);
  }
  wave(cx, cy, '#38bdf8');
  playQuantumSound('bond', 565);
  addReactionLog('2H₂+O₂→2H₂O (ΔH=−484 kJ/mol)', -484, 'Combustion');
  updateExperimentHud(true);
  return true;
}

/** @param {object} byKey @param {number} cx @param {number} cy @param {boolean} forceSpark @returns {boolean} */
export function tryMethaneCombustion(byKey, cx, cy, forceSpark) {
  if (!byKey['CH4'] || !byKey['O2'] || byKey['O2'].length < 2) return false;
  const ch4 = byKey['CH4'][0],
    o2 = byKey['O2'][0];
  if (
    !forceSpark &&
    SimState.bathTemp < 780 &&
    Math.hypot(ch4.cx - o2.cx, ch4.bottomY - o2.bottomY) >= 78
  )
    return false;
  const cA = SimState.atoms.find((a) => a.symbol === 'C'),
    os = SimState.atoms.filter((a) => a.symbol === 'O'),
    hs = SimState.atoms.filter((a) => a.symbol === 'H');
  if (!cA || os.length < 4 || hs.length < 4) return false;
  SimState.bonds = [];
  cA.x = cx;
  cA.y = cy - 55;
  os[0].x = cx - 56;
  os[0].y = cy - 55;
  os[1].x = cx + 56;
  os[1].y = cy - 55;
  createBond(cA, os[0], true);
  createBond(cA, os[1], true);
  for (let k = 0; k < 2; k++) {
    const x = k === 0 ? -95 : 95;
    os[2 + k].x = cx + x;
    os[2 + k].y = cy + 45;
    hs[k * 2].x = cx + x - 40;
    hs[k * 2].y = cy + 80;
    hs[k * 2 + 1].x = cx + x + 40;
    hs[k * 2 + 1].y = cy + 80;
    createBond(os[2 + k], hs[k * 2], true);
    createBond(os[2 + k], hs[k * 2 + 1], true);
  }
  wave(cx, cy, '#f59e0b');
  playQuantumSound('bond', 600);
  addReactionLog('CH₄+2O₂→CO₂+2H₂O (ΔH=−802 kJ/mol)', -802, 'Combustion');
  updateExperimentHud(true);
  return true;
}

/** @param {object} byKey @param {number} cx @param {number} cy @param {boolean} forceSpark @returns {boolean} */
export function tryPeroxideDecomp(byKey, cx, cy, forceSpark) {
  if (!byKey['H2O2'] || byKey['H2O2'].length < 2) return false;
  if (!forceSpark && SimState.bathTemp < 410) return false;
  const os = SimState.atoms.filter((a) => a.symbol === 'O'),
    hs = SimState.atoms.filter((a) => a.symbol === 'H');
  if (os.length < 4 || hs.length < 4) return false;
  SimState.bonds = [];
  for (let k = 0; k < 2; k++) {
    const x = k === 0 ? -105 : 105;
    os[k].x = cx + x;
    os[k].y = cy + 20;
    hs[k * 2].x = cx + x - 40;
    hs[k * 2].y = cy + 56;
    hs[k * 2 + 1].x = cx + x + 40;
    hs[k * 2 + 1].y = cy + 56;
    createBond(os[k], hs[k * 2], true);
    createBond(os[k], hs[k * 2 + 1], true);
  }
  os[2].x = cx - 28;
  os[2].y = cy - 60;
  os[2].vy = -1.2;
  os[3].x = cx + 28;
  os[3].y = cy - 60;
  os[3].vy = -1.2;
  createBond(os[2], os[3], true);
  wave(cx, cy, '#38bdf8');
  playQuantumSound('bond', 495);
  addReactionLog('2H₂O₂→2H₂O+O₂↑ (ΔH=−196 kJ/mol)', -196, 'Decomposition');
  updateExperimentHud(true);
  return true;
}
