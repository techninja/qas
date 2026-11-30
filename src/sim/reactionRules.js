/**
 * Emergent reaction watcher — polls molecule detector for expected products.
 * Reads expected_products from SimState.activeExperimentSpec (unified catalog).
 * No atom teleportation. Reactions succeed when the physics produces them.
 * Keeps polling after the first verdict so the HUD can show live product
 * counts and the highest verdict reached (Req 13.4).
 * @module sim/reactionRules
 */

import SimState from '#store/SimState.js';
import { detectMolecules } from '#sim/moleculeDetector.js';
import { addReactionLog } from '#sim/bondManager.js';
import { updateExperimentHud, updateProductHud } from '#sim/experimentHud.js';
import { evaluateProducts, nextHighestVerdict, verdictRank } from '#sim/hudVerdict.js';
import { playQuantumSound } from '#utils/audioSynth.js';

// Sound frequencies per experiment (fallback 520 Hz)
const SOUNDS = {
  knallgas: 565,
  knallgas_3d: 565,
  knallgas_3d_ign: 565,
  methane_burn: 600,
  methane_burn_3d: 600,
  neutralization: 459,
  neutralization_3d: 459,
  sodium_water: 520,
  peroxide_decomp: 495,
  peroxide_hot_3d: 495,
  h2_f2: 543,
  h2_cl2: 554,
  nacl_dissolve_3d: 412,
  caf2_precipitate: 527,
  caf2_control: 412,
  ozone: 494,
  ammonia_gas: 391,
  n2_h2: 941,
  argon_liquid: 371,
  argon_phase: 371,
  water_vapor: 459,
};

// Poll every new snapshot until the first verdict, then at most every
// POLL_MS. The newest snapshot is always polled within POLL_MS, so the HUD
// shows the final counts once the sim pauses (it no longer stops on a
// stale count when the last snapshots fall between throttled polls).
const POLL_MS = 150;
let _stale = false;
let _lastPoll = -Infinity;
const _now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

function countFormulas() {
  const formulaCounts = new Map();
  for (const cl of detectMolecules()) {
    const f = cl.info.key;
    if (f) formulaCounts.set(f, (formulaCounts.get(f) ?? 0) + 1);
  }
  return formulaCounts;
}

/** Wave, sound, and log entry when the highest verdict rises. */
function announce(spec, verdict) {
  const canvas = document.getElementById('simCanvas');
  const cx = (canvas?.width ?? 720) * 0.5;
  const cy = (canvas?.height ?? 460) * 0.5;
  SimState.waves.push({ x: cx, y: cy, r: 14, maxR: 155, alpha: 0.95, color: '#34d399' });
  playQuantumSound('bond', SOUNDS[spec.id] ?? 520);
  const dH = parseInt(spec.dH) || 0;
  addReactionLog(
    `${spec.equation} — ${verdict}! (ΔH=${spec.dH} kJ/mol)`,
    dH,
    spec.tags[0] ?? 'Reaction',
  );
}

/**
 * Called every animation frame from physics.js. No-op if no active experiment.
 * @param {boolean} [fresh=true]  A new snapshot was mirrored this frame.
 * @returns {boolean} true when the highest verdict rose this call
 */
export function checkAndRunActivatedReactions(fresh = true) {
  if (fresh) _stale = true;
  if (!SimState.activeExperiment || !_stale) return false;
  const spec = SimState.activeExperimentSpec;
  if (!spec?.expected_products?.length) return false;
  const now = _now();
  if (SimState.experimentCompleted && now - _lastPoll < POLL_MS) return false;
  _lastPoll = now;
  _stale = false;

  const { rows, verdict } = evaluateProducts(spec.expected_products, countFormulas());
  const prev = SimState.experimentHighestVerdict;
  const highest = nextHighestVerdict(prev, verdict);
  SimState.experimentProducts = rows;
  SimState.experimentHighestVerdict = highest;

  const rose = verdictRank(highest) > Math.max(verdictRank(prev), 0);
  if (rose) {
    announce(spec, highest);
    updateExperimentHud(true);
  } else {
    updateProductHud();
  }
  return rose;
}
