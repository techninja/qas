/**
 * Classic experiment loaders and metadata.
 * @module sim/experiments
 */

import SimState from '#store/SimState.js';
import { createAtom } from '#sim/atomManager.js';
import { createBond, addReactionLog } from '#sim/bondManager.js';
import { resetField } from '#sim/presets.js';
import { updateThermalBathUI } from '#sim/uiReadouts.js';
import { updateExperimentHud } from '#sim/experimentHud.js';
import { kToSlider } from '#utils/thermalDomain.js';

export { updateExperimentHud } from '#sim/experimentHud.js';

function dims() {
  const c = document.getElementById('simCanvas');
  return { cx: (c?.width || 720) * 0.5, cy: (c?.height || 460) * 0.52 };
}

export const CLASSIC_EXPERIMENTS = {
  knallgas: {
    title: '2H₂+O₂ Spark Ignition',
    prompt: 'Metastable at 298K. Hit Spark, Thermal Pulse, or drag H₂ into O₂ (T>700K)!',
    doneText: 'BOOM! 2H₂+O₂→2H₂O (ΔH=−484 kJ/mol)!',
  },
  methane_burn: {
    title: 'CH₄+2O₂ Combustion',
    prompt: 'Heat bath past 800K, click Spark, or slam O₂ into CH₄.',
    doneText: 'CH₄+2O₂→CO₂+2H₂O (ΔH=−802 kJ/mol)!',
  },
  neutralization: {
    title: 'HCl+NaOH Neutralization',
    prompt: 'Drag HCl into NaOH or click Spark to transfer H⁺ to OH⁻.',
    doneText: 'HCl+NaOH→NaCl+H₂O (ΔH=−57 kJ/mol)!',
  },
  sodium_water: {
    title: '2Na+2H₂O Displacement',
    prompt: 'Drag Na into H₂O or click Spark to eject H₂ gas.',
    doneText: '2Na+2H₂O→2NaOH+H₂↑ (ΔH=−368 kJ/mol)!',
  },
  peroxide_decomp: {
    title: '2H₂O₂ Disproportionation',
    prompt: 'Warm bath >420K, tug O–O bond, or click Spark.',
    doneText: '2H₂O₂→2H₂O+O₂↑ (ΔH=−196 kJ/mol)!',
  },
};

/** @param {string} key */
export function loadClassicExperiment(key) {
  resetField();
  SimState.activeExperiment = key;
  SimState.experimentCompleted = false;
  SimState.bathTemp = key === 'peroxide_decomp' ? 220 : 298;
  SimState.targetBathTemp = SimState.bathTemp;
  const sl = document.getElementById('sliderTemp');
  if (sl) sl.value = kToSlider(SimState.bathTemp);
  updateThermalBathUI();
  const { cx, cy } = dims();

  if (key === 'knallgas') {
    // Spawn H2 molecules with correct H-H eqDist (74pm * 0.56 = 41px)
    const hhEq = 74 * 0.56;
    const h1 = createAtom('H', cx - 150, cy - 55, 0.25, 0.1),
      h2 = createAtom('H', cx - 150 + hhEq, cy - 55, 0.25, 0.1);
    createBond(h1, h2, true);
    const h3 = createAtom('H', cx - 150, cy + 65, 0.25, -0.1),
      h4 = createAtom('H', cx - 150 + hhEq, cy + 65, 0.25, -0.1);
    createBond(h3, h4, true);
    // O2: O-O single bond eqDist (148pm * 0.56 = 82.9px)
    const ooEq = 148 * 0.56;
    const o1 = createAtom('O', cx + 95, cy, -0.2, 0.05),
      o2 = createAtom('O', cx + 95 + ooEq, cy, -0.2, 0.05);
    createBond(o1, o2, true);
    createAtom('Ar', cx + 220, cy - 90, -0.1, 0.1, 40);
    SimState.selectedAtomId = o1.id;
    addReactionLog('Staged 2H₂+O₂: apply Spark/Heat to ignite!', 0, 'Experiment');
  } else if (key === 'methane_burn') {
    const c = createAtom('C', cx - 115, cy, 0.18),
      h1 = createAtom('H', cx - 160, cy - 45, 0.18),
      h2 = createAtom('H', cx - 70, cy - 45, 0.18),
      h3 = createAtom('H', cx - 160, cy + 45, 0.18),
      h4 = createAtom('H', cx - 70, cy + 45, 0.18);
    createBond(c, h1, true);
    createBond(c, h2, true);
    createBond(c, h3, true);
    createBond(c, h4, true);
    const o1 = createAtom('O', cx + 115, cy - 70, -0.2, 0.08),
      o2 = createAtom('O', cx + 168, cy - 70, -0.2, 0.08);
    createBond(o1, o2, true);
    const o3 = createAtom('O', cx + 115, cy + 70, -0.2, -0.08),
      o4 = createAtom('O', cx + 168, cy + 70, -0.2, -0.08);
    createBond(o3, o4, true);
    SimState.selectedAtomId = c.id;
    addReactionLog('Staged CH₄+2O₂: needs heat >800K or collision!', 0, 'Experiment');
  } else if (key === 'neutralization') {
    const cl = createAtom('Cl', cx - 155, cy, 0.22),
      hA = createAtom('H', cx - 98, cy, 0.22);
    createBond(cl, hA, true);
    const na = createAtom('Na', cx + 75, cy, -0.18),
      oB = createAtom('O', cx + 135, cy, -0.18),
      hB = createAtom('H', cx + 185, cy, -0.18);
    createBond(na, oB, true);
    createBond(oB, hB, true);
    SimState.selectedAtomId = hA.id;
    addReactionLog('Staged HCl+NaOH: drag together or click Spark!', 0, 'Experiment');
  } else if (key === 'sodium_water') {
    createAtom('Na', cx - 175, cy - 82, 0.22, 0.02);
    createAtom('Na', cx - 175, cy + 82, 0.22, -0.02);
    const o1 = createAtom('O', cx + 65, cy - 55, -0.15),
      h1 = createAtom('H', cx + 22, cy - 25, -0.15),
      h2 = createAtom('H', cx + 108, cy - 25, -0.15);
    createBond(o1, h1, true);
    createBond(o1, h2, true);
    const o2 = createAtom('O', cx + 65, cy + 65, -0.15),
      h3 = createAtom('H', cx + 22, cy + 95, -0.15),
      h4 = createAtom('H', cx + 108, cy + 95, -0.15);
    createBond(o2, h3, true);
    createBond(o2, h4, true);
    createAtom('Ar', cx + 195, cy, -0.1, 0.1, 40);
    SimState.selectedAtomId = SimState.atoms[0].id;
    addReactionLog('Staged 2Na+2H₂O: drag Na into H₂O!', 0, 'Experiment');
  } else if (key === 'peroxide_decomp') {
    const o1 = createAtom('O', cx - 115, cy - 15, 0.12, 0.05),
      o2 = createAtom('O', cx - 58, cy - 15, 0.12, 0.05);
    const h1 = createAtom('H', cx - 148, cy + 25, 0.12, 0.05),
      h2 = createAtom('H', cx - 25, cy - 55, 0.12, 0.05);
    createBond(o1, o2, true);
    createBond(o1, h1, true);
    createBond(o2, h2, true);
    const o3 = createAtom('O', cx + 65, cy + 15, -0.12, -0.05),
      o4 = createAtom('O', cx + 122, cy + 15, -0.12, -0.05);
    const h3 = createAtom('H', cx + 32, cy + 55, -0.12, -0.05),
      h4 = createAtom('H', cx + 155, cy - 25, -0.12, -0.05);
    createBond(o3, o4, true);
    createBond(o3, h3, true);
    createBond(o4, h4, true);
    SimState.selectedAtomId = o1.id;
    addReactionLog('Staged 2H₂O₂: warm bath >420K or Spark to decompose!', 0, 'Experiment');
  }

  document.querySelectorAll('.exp-btn').forEach((b) => {
    b.className =
      b.dataset.exp === key
        ? 'exp-btn px-2.5 py-1 rounded text-xs font-medium bg-amber-500/25 text-amber-200 border border-amber-400/60 transition'
        : 'exp-btn px-2.5 py-1 rounded text-xs font-medium bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800 transition';
  });
  updateExperimentHud(false);
}
