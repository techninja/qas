/**
 * Preset scenario loaders — thin delegates to the unified experiment catalog.
 * All atom placement, physics params, and ignition now live in experimentCatalog.js.
 * @module sim/presets
 */

import SimState from '#store/SimState.js';
import { wasmReset, rehydrateWasm, wasmReady } from '#sim/wasmBridge.js';

export function resetField() {
  if (wasmReady()) wasmReset();
  SimState.atoms = [];
  SimState.bonds = [];
  SimState.waves = [];
  SimState.reactionLog = [];
  SimState.lastDeltaH = 0;
  SimState.selectedAtomId = null;
  SimState.bathTemp = SimState.targetBathTemp;
  SimState.pendingIgnition = null;
}

/** @param {string} key */
export function loadPreset(key) {
  // Delegate to the unified loader — avoids duplicate placement code
  import('#sim/experiments.js').then(({ loadClassicExperiment }) => {
    loadClassicExperiment(key);
    document.getElementById('expGuideHud')?.classList.add('hidden');
    SimState.activeExperiment = null;
    SimState.experimentCompleted = false;
    document.dispatchEvent(new CustomEvent('preset-loaded'));
  });
}
