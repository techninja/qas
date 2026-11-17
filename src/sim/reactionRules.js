/**
 * Emergent reaction watcher — polls molecule detector for expected products.
 * Reads expected_products from SimState.activeExperimentSpec (unified catalog).
 * No atom teleportation. Reactions succeed when the physics produces them.
 * @module sim/reactionRules
 */

import SimState from '#store/SimState.js';
import { detectMolecules } from '#sim/moleculeDetector.js';
import { addReactionLog } from '#sim/bondManager.js';
import { updateExperimentHud } from '#sim/experimentHud.js';
import { playQuantumSound } from '#utils/audioSynth.js';

// Sound frequencies per experiment (fallback 520 Hz)
const SOUNDS = {
  knallgas:       565,
  methane_burn:   600,
  neutralization: 459,
  sodium_water:   520,
  peroxide_decomp:495,
  h2_f2:          543,
};

/** Called every physics step from physics.js. No-op if no active experiment. */
export function checkAndRunActivatedReactions() {
  if (!SimState.activeExperiment || SimState.experimentCompleted) return false;
  const spec = SimState.activeExperimentSpec;
  if (!spec?.expected_products?.length) return false;

  const clusters = detectMolecules();
  const formulaCounts = new Map();
  for (const cl of clusters) {
    const f = cl.info.key;
    if (f) formulaCounts.set(f, (formulaCounts.get(f) ?? 0) + 1);
  }

  // Find the highest-tier verdict whose threshold is met
  let bestVerdict = null;
  for (const p of spec.expected_products) {
    const count = formulaCounts.get(p.formula) ?? 0;
    if (count >= p.min_count) bestVerdict = p.verdict;
  }
  if (!bestVerdict) return false;

  SimState.experimentCompleted = true;
  const canvas = document.getElementById('simCanvas');
  const cx = (canvas?.width  ?? 720) * 0.5;
  const cy = (canvas?.height ?? 460) * 0.5;
  SimState.waves.push({ x: cx, y: cy, r: 14, maxR: 155, alpha: 0.95, color: '#34d399' });
  playQuantumSound('bond', SOUNDS[spec.id] ?? 520);

  const dH = parseInt(spec.dH) || 0;
  addReactionLog(
    `${spec.equation} — ${bestVerdict}! (ΔH=${spec.dH} kJ/mol)`,
    dH,
    spec.tags[0] ?? 'Reaction',
  );
  updateExperimentHud(true);
  return true;
}
