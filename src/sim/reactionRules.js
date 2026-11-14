/**
 * Activated bimolecular reaction rules.
 * @module sim/reactionRules
 */

import SimState from '#store/SimState.js';
import { createBond, addReactionLog } from '#sim/bondManager.js';
import { detectMolecules } from '#sim/moleculeDetector.js';
import { updateExperimentHud } from '#sim/experimentHud.js';
import { playQuantumSound } from '#utils/audioSynth.js';

function dims() {
  const c = document.getElementById('simCanvas');
  return { cx: (c?.width || 720) * 0.5, cy: (c?.height || 460) * 0.5 };
}
function wave(cx, cy, color) {
  SimState.waves.push({ x: cx, y: cy, r: 14, maxR: 155, alpha: 0.95, color });
}

/** @param {boolean} [forceSpark] @returns {boolean} */
export function checkAndRunActivatedReactions(forceSpark = false) {
  const clusters = detectMolecules(),
    byKey = {};
  clusters.forEach((c) => {
    if (!byKey[c.info.key]) byKey[c.info.key] = [];
    byKey[c.info.key].push(c);
  });
  const { cx, cy } = dims();

  if (byKey['HCl'] && byKey['NaOH']) {
    const hcl = byKey['HCl'][0],
      naoh = byKey['NaOH'][0];
    if (
      forceSpark ||
      Math.hypot(hcl.cx - naoh.cx, hcl.bottomY - naoh.bottomY) < 115 ||
      SimState.bathTemp > 450
    ) {
      const ids = new Set([...hcl.atomIds, ...naoh.atomIds]);
      SimState.bonds = SimState.bonds.filter((b) => !ids.has(b.a) && !ids.has(b.b));
      const cl = hcl.atoms.find((a) => a.symbol === 'Cl'),
        hA = hcl.atoms.find((a) => a.symbol === 'H');
      const na = naoh.atoms.find((a) => a.symbol === 'Na'),
        oB = naoh.atoms.find((a) => a.symbol === 'O'),
        hB = naoh.atoms.find((a) => a.symbol === 'H');
      if (cl && hA && na && oB && hB) {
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
    }
  }
  if ((byKey['Na'] || byKey['Na2']) && byKey['H2O'] && (forceSpark || SimState.bathTemp > 450)) {
    const nas = SimState.atoms.filter((a) => a.symbol === 'Na'),
      os = SimState.atoms.filter((a) => a.symbol === 'O'),
      hs = SimState.atoms.filter((a) => a.symbol === 'H');
    if (nas.length >= 2 && os.length >= 2 && hs.length >= 4) {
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
  }
  if (byKey['H2']?.length >= 2 && byKey['O2']) {
    const o2 = byKey['O2'][0],
      h2a = byKey['H2'][0];
    if (
      forceSpark ||
      SimState.bathTemp >= 680 ||
      Math.hypot(o2.cx - h2a.cx, o2.bottomY - h2a.bottomY) < 72
    ) {
      const os = SimState.atoms.filter((a) => a.symbol === 'O'),
        hs = SimState.atoms.filter((a) => a.symbol === 'H');
      if (os.length >= 2 && hs.length >= 4) {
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
    }
  }
  if (byKey['CH4'] && byKey['O2']?.length >= 2) {
    const ch4 = byKey['CH4'][0],
      o2 = byKey['O2'][0];
    if (
      forceSpark ||
      SimState.bathTemp >= 780 ||
      Math.hypot(ch4.cx - o2.cx, ch4.bottomY - o2.bottomY) < 78
    ) {
      const cA = SimState.atoms.find((a) => a.symbol === 'C'),
        os = SimState.atoms.filter((a) => a.symbol === 'O'),
        hs = SimState.atoms.filter((a) => a.symbol === 'H');
      if (cA && os.length >= 4 && hs.length >= 4) {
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
    }
  }
  if (byKey['H2O2']?.length >= 2 && (forceSpark || SimState.bathTemp >= 410)) {
    const os = SimState.atoms.filter((a) => a.symbol === 'O'),
      hs = SimState.atoms.filter((a) => a.symbol === 'H');
    if (os.length >= 4 && hs.length >= 4) {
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
  }
  return false;
}
