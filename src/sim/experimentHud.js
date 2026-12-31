/**
 * Experiment HUD adapters — the exported names are kept so reactionRules.js
 * and experiments.js need no import changes. All DOM writes are gone; the
 * Experiment_Details reads SimState directly. The announcement (waves, sound,
 * log) stays in reactionRules.js.
 *
 * Design Component 3 / guided-labs task 1.7.
 * @module sim/experimentHud
 */

import SimState from '#store/SimState.js';
import { noteVerdict } from '#sim/experimentState.js';
import { stagedBadge } from '#sim/experimentBadge.js';
import { getExperiment } from '#data/experimentCatalog.js';

/**
 * Called by experiments.js after a load and by reactionRules.js on verdict
 * rise. Pushes the current verdict + badge into experimentState so the chip
 * and the Experiment_Details stay in sync.
 * @param {boolean} [completed]
 */
export function updateExperimentHud(completed = false) {
  const id = SimState.activeExperiment;
  if (!id) {
    noteVerdict(null, '');
    return;
  }
  if (completed) {
    const best = SimState.experimentHighestVerdict ?? 'NONE';
    noteVerdict(best === 'NONE' ? 'PARTIAL' : best, 'Reaction!');
  } else {
    const badge = stagedBadge(getExperiment(id));
    noteVerdict(null, badge?.text ?? '');
  }
  _notifyProducts();
}

/** Called by reactionRules.js every poll to refresh product counts. */
export function updateProductHud() {
  const best = SimState.experimentHighestVerdict ?? 'NONE';
  if (best !== 'NONE') noteVerdict(best, SimState.activeExperiment ? 'Reaction!' : '');
  _notifyProducts();
}

/** Dispatch a lightweight event so the Experiment_Details re-renders rows. */
function _notifyProducts() {
  document.dispatchEvent(new CustomEvent('experiment-products-update'));
}
