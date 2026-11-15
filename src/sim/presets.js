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
  SimState.bathTemp = SimState.targetBathTemp; // snap to target on reset — no ramp lag
}

/** @param {string} key */
export function loadPreset(key) {
  resetField();
  const { cx, cy } = dims();
  // All positions in px (pxPerPm=0.56). All initial velocities zero — thermostat
  // brings molecules up to bath temperature from rest, injecting no spurious energy.
  const p = 0.56; // px per pm

  if (key === 'hf_water') {
    // HF: F–H along x, r0=92pm
    const f1 = createAtom('F', cx - 200, cy - 80);
    const h1 = createAtom('H', cx - 200 + 92*p, cy - 80);
    createBond(f1, h1, true);
    // H₂O #1: O with bisector pointing down (+y canvas), H atoms below-left/below-right
    // hDx=sin(52.25°)*96*p, hDy=cos(52.25°)*96*p
    const hDx = 42.507, hDy = 32.913; // px, exact for 104.5° / 96pm
    const o1 = createAtom('O', cx + 80, cy - 60);
    const h2 = createAtom('H', cx + 80 - hDx, cy - 60 + hDy);
    const h3 = createAtom('H', cx + 80 + hDx, cy - 60 + hDy);
    createBond(o1, h2, true);
    createBond(o1, h3, true);
    // H₂O #2 — separated by 250px (446pm) from H₂O #1 to avoid O-O LJ repulsion
    const o2 = createAtom('O', cx + 80, cy + 150);
    const h4 = createAtom('H', cx + 80 - hDx, cy + 150 + hDy);
    const h5 = createAtom('H', cx + 80 + hDx, cy + 150 + hDy);
    createBond(o2, h4, true);
    createBond(o2, h5, true);
    createAtom('Ar', cx + 280, cy - 20, 0, 0, 40);
    SimState.selectedAtomId = f1.id;
    addReactionLog('Loaded HF + 2 H₂O + ⁴⁰Ar bath.', -565, 'Preset');
  } else if (key === 'h2_f2') {
    // H₂: r0=74pm, vertical
    const hA = createAtom('H', cx - 150, cy - 74*p*0.5);
    const hB = createAtom('H', cx - 150, cy + 74*p*0.5);
    createBond(hA, hB, true);
    // F₂: r0=142pm, vertical
    const fA = createAtom('F', cx + 120, cy - 142*p*0.5);
    const fB = createAtom('F', cx + 120, cy + 142*p*0.5);
    createBond(fA, fB, true);
    // Lone H and F for reaction
    createAtom('H', cx - 40, cy + 120, 0, 0, 2);
    createAtom('F', cx + 40, cy + 120);
    SimState.selectedAtomId = fA.id;
    addReactionLog(
      'Loaded H₂ + F₂. Weak F–F (155 kJ/mol) vs strong H–F (565 kJ/mol).',
      -543,
      'Exothermic',
    );
  } else if (key === 'nacl_water') {
    // NaCl: r0=200pm
    const na = createAtom('Na', cx - 80, cy - 10);
    const cl = createAtom('Cl', cx - 80 + 200*p, cy - 10);
    createBond(na, cl, true);
    // H₂O: exact geometry
    const hDx = 42.507, hDy = 32.913;
    const o1 = createAtom('O', cx - 140, cy + 95);
    const h1 = createAtom('H', cx - 140 - hDx, cy + 95 + hDy);
    const h2 = createAtom('H', cx - 140 + hDx, cy + 95 + hDy);
    createBond(o1, h1, true);
    createBond(o1, h2, true);
    createAtom('Ar', cx + 145, cy + 75, 0, 0, 40);
    SimState.selectedAtomId = na.id;
    addReactionLog('Loaded Na⁺Cl⁻ ionic adduct + H₂O + ⁴⁰Ar.', -412, 'Ionic');
  } else if (key === 'isotope_ch4') {
    // CH₂D₂: C at center, 4 bonds at tetrahedral angles (109.47°) projected to 2D
    // Angles: 0°, 109.47°, 218.94°, 328.41° from +x axis, r0=109pm
    const r = 109 * p;
    const a = 109.47 * Math.PI / 180;
    const c = createAtom('C', cx, cy);
    const h1 = createAtom('H', cx + r,                        cy,                        0, 0, 1);
    const h2 = createAtom('H', cx + Math.cos(a)*r,            cy + Math.sin(a)*r,        0, 0, 1);
    const d1 = createAtom('H', cx + Math.cos(2*a)*r,          cy + Math.sin(2*a)*r,      0, 0, 2);
    const d2 = createAtom('H', cx + Math.cos(3*a)*r,          cy + Math.sin(3*a)*r,      0, 0, 2);
    createBond(c, h1, true);
    createBond(c, h2, true);
    createBond(c, d1, true);
    createBond(c, d2, true);
    createAtom('Ar', cx + 180, cy, 0, 0, 40);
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
