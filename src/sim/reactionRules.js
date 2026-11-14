/**
 * Activated bimolecular reaction coordinator.
 * @module sim/reactionRules
 */

import { detectMolecules } from '#sim/moleculeDetector.js';
import { tryNeutralization, trySodiumWater } from '#sim/reactionRulesA.js';
import { tryKnallgas, tryMethaneCombustion, tryPeroxideDecomp } from '#sim/reactionRulesB.js';

function dims() {
  const c = document.getElementById('simCanvas');
  return { cx: (c?.width || 720) * 0.5, cy: (c?.height || 460) * 0.5 };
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
  return (
    tryNeutralization(byKey, cx, cy, forceSpark) ||
    trySodiumWater(byKey, cx, cy, forceSpark) ||
    tryKnallgas(byKey, cx, cy, forceSpark) ||
    tryMethaneCombustion(byKey, cx, cy, forceSpark) ||
    tryPeroxideDecomp(byKey, cx, cy, forceSpark)
  );
}
