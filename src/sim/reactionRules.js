/**
 * Emergent reaction watcher — polls molecule detector for expected products.
 * No atom teleportation. Reactions succeed when the physics produces them.
 * @module sim/reactionRules
 */

import SimState from '#store/SimState.js';
import { detectMolecules } from '#sim/moleculeDetector.js';
import { addReactionLog } from '#sim/bondManager.js';
import { updateExperimentHud } from '#sim/experimentHud.js';
import { playQuantumSound } from '#utils/audioSynth.js';

// Expected products per experiment key: all must appear for completion.
const PRODUCTS = {
  knallgas:       { needs: ['H2O'],        dH: -484, type: 'Combustion',     sound: 565 },
  methane_burn:   { needs: ['CO2','H2O'],  dH: -802, type: 'Combustion',     sound: 600 },
  neutralization: { needs: ['NaCl','H2O'], dH:  -57, type: 'Neutralization', sound: 459 },
  sodium_water:   { needs: ['NaOH','H2'],  dH: -368, type: 'Redox',          sound: 520 },
  peroxide_decomp:{ needs: ['H2O','O2'],   dH: -196, type: 'Decomposition',  sound: 495 },
};

/** Called every physics step from physics.js. No-op if no active experiment. */
export function checkAndRunActivatedReactions() {
  if (!SimState.activeExperiment || SimState.experimentCompleted) return false;
  const spec = PRODUCTS[SimState.activeExperiment];
  if (!spec) return false;

  const clusters = detectMolecules();
  const keys = new Set(clusters.map((c) => c.info.key));
  if (!spec.needs.every((k) => keys.has(k))) return false;

  // All products detected — reaction complete
  SimState.experimentCompleted = true;
  const canvas = document.getElementById('simCanvas');
  const cx = (canvas?.width ?? 720) * 0.5, cy = (canvas?.height ?? 460) * 0.5;
  SimState.waves.push({ x: cx, y: cy, r: 14, maxR: 155, alpha: 0.95, color: '#34d399' });
  playQuantumSound('bond', spec.sound);
  addReactionLog(
    `${spec.needs.join('+')} detected — emergent reaction complete! (ΔH=${spec.dH} kJ/mol)`,
    spec.dH,
    spec.type,
  );
  updateExperimentHud(true);
  return true;
}
