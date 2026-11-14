/**
 * Preset scenario loaders.
 * @module sim/presets
 */

import SimState from '#store/SimState.js';
import { createAtom } from '#sim/atomManager.js';
import { createBond, addReactionLog } from '#sim/bondManager.js';

function dims() {
  const c = document.getElementById('simCanvas');
  return {
    w: c?.width || 720,
    h: c?.height || 460,
    cx: (c?.width || 720) * 0.5,
    cy: (c?.height || 460) * 0.5,
  };
}

export function resetField() {
  SimState.atoms = [];
  SimState.bonds = [];
  SimState.waves = [];
  SimState.reactionLog = [];
  SimState.lastDeltaH = 0;
  SimState.selectedAtomId = null;
}

/** @param {string} key */
export function loadPreset(key) {
  resetField();
  const { cx, cy } = dims();

  if (key === 'hf_water') {
    const f1 = createAtom('F', cx - 120, cy - 30, 0.3, 0.1, 19),
      h1 = createAtom('H', cx - 64, cy - 30, 0.3, 0.1);
    createBond(f1, h1, true);
    // H₂O at 104.5°: O at center, H atoms at ±52.25° from vertical
    const ohPx = 96 * 0.56, θh = 104.5 * Math.PI / 180;
    const hDx = Math.sin(θh / 2) * ohPx, hDy = Math.cos(θh / 2) * ohPx;
    const o1 = createAtom('O', cx + 45, cy - 20, -0.25, 0.15);
    const h2 = createAtom('H', cx + 45 - hDx, cy - 20 + hDy, -0.25, 0.15);
    const h3 = createAtom('H', cx + 45 + hDx, cy - 20 + hDy, -0.25, 0.15);
    createBond(o1, h2, true);
    createBond(o1, h3, true);
    const o2 = createAtom('O', cx - 30, cy + 110, 0.15, -0.2);
    const h4 = createAtom('H', cx - 30 - hDx, cy + 110 + hDy, 0.15, -0.2);
    const h5 = createAtom('H', cx - 30 + hDx, cy + 110 + hDy, 0.15, -0.2);
    createBond(o2, h4, true);
    createBond(o2, h5, true);
    createAtom('Ar', cx + 165, cy - 95, -0.18, 0.12, 40);
    SimState.selectedAtomId = f1.id;
    addReactionLog('Loaded HF + 2 H₂O + ⁴⁰Ar bath.', -565, 'Preset');
  } else if (key === 'h2_f2') {
    const hA = createAtom('H', cx - 150, cy - 35, 1.1, 0.15),
      hB = createAtom('H', cx - 150, cy + 12, 1.1, 0.15);
    createBond(hA, hB, true);
    const fA = createAtom('F', cx + 120, cy - 40, -0.6, -0.05),
      fB = createAtom('F', cx + 120, cy + 35, -0.6, -0.05);
    createBond(fA, fB, true);
    createAtom('H', cx - 40, cy + 120, 0.5, -0.6, 2);
    createAtom('F', cx + 40, cy + 120, -0.3, -0.4);
    SimState.selectedAtomId = fA.id;
    addReactionLog(
      'Loaded H₂ + F₂. Weak F–F (155 kJ/mol) vs strong H–F (565 kJ/mol).',
      -543,
      'Exothermic',
    );
  } else if (key === 'nacl_water') {
    const na = createAtom('Na', cx - 80, cy - 10, 0.4, 0.05),
      cl = createAtom('Cl', cx + 10, cy - 10, -0.2, -0.05);
    createBond(na, cl, true);
    const o1 = createAtom('O', cx - 140, cy + 95, 0.2, -0.2),
      h1 = createAtom('H', cx - 180, cy + 130, 0.2, -0.2),
      h2 = createAtom('H', cx - 100, cy + 130, 0.2, -0.2);
    createBond(o1, h1, true);
    createBond(o1, h2, true);
    createAtom('Ar', cx + 145, cy + 75, -0.15, -0.1, 40);
    SimState.selectedAtomId = na.id;
    addReactionLog('Loaded Na⁺Cl⁻ ionic adduct + H₂O + ⁴⁰Ar.', -412, 'Ionic');
  } else if (key === 'isotope_ch4') {
    const c = createAtom('C', cx, cy),
      h1 = createAtom('H', cx - 75, cy - 55, 0.5, 0.4, 1),
      h2 = createAtom('H', cx + 75, cy - 55, -0.5, 0.4, 1);
    const d1 = createAtom('H', cx - 75, cy + 65, 0.3, -0.25, 2),
      d2 = createAtom('H', cx + 75, cy + 65, -0.3, -0.25, 2);
    createBond(c, h1, true);
    createBond(c, h2, true);
    createBond(c, d1, true);
    createBond(c, d2, true);
    createAtom('Ar', cx + 180, cy, -0.2, 0.1, 40);
    SimState.selectedAtomId = d1.id;
    addReactionLog('Loaded CH₂D₂: compare ¹H vs ²D vibrational inertia.', -1644, 'Isotopes');
  }

  document.querySelectorAll('.preset-btn').forEach((b) => {
    b.className =
      b.dataset.preset === key
        ? 'preset-btn px-2.5 py-1 rounded text-xs font-medium bg-cyan-600/25 text-cyan-200 border border-cyan-500/50 transition'
        : 'preset-btn px-2.5 py-1 rounded text-xs font-medium bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800 transition';
  });
  document.getElementById('expGuideHud')?.classList.add('hidden');
  SimState.activeExperiment = null;
  SimState.experimentCompleted = false;
}
