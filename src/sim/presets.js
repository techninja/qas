/**
 * Preset scenario loaders — thin delegates to the unified experiment catalog.
 * All atom placement, physics params, and ignition now live in experimentCatalog.js.
 * @module sim/presets
 */

import SimState from '#store/SimState.js';
import { wasmReset, wasmReady, wasmClear } from '#sim/wasmBridge.js';

export function resetField() {
  if (wasmReady()) wasmReset();
  clearPageState();
}

/**
 * Clear button: empty the field through the Sim_Worker (`clear` message, new
 * epoch) and drop the experiment, so SimState, the renderer, the HUD, the
 * species histogram and the T/E plot all start from an empty box. Reset
 * still reloads the last catalog scene.
 */
export function clearField() {
  wasmClear();
  clearPageState();
  SimState.activeExperiment = null;
  SimState.activeExperimentSpec = null;
  SimState.experimentCompleted = false;
  SimState.currentIgnition = null;
  SimState.selectedMoleculeIds?.clear?.();
  SimState.simFrame = 0;
}

function clearPageState() {
  SimState.atoms = [];
  SimState.bonds = [];
  SimState.waves = [];
  SimState.reactionLog = [];
  SimState.lastDeltaH = 0;
  SimState.selectedAtomId = null;
  SimState.bathTemp = SimState.targetBathTemp;
  SimState.pendingIgnition = null;
  SimState.experimentHighestVerdict = 'NONE';
  SimState.experimentProducts = [];
}

/** @param {string} key */
export function loadPreset(key) {
  // Delegate to the unified loader — avoids duplicate placement code
  import('#sim/experiments.js').then(({ loadClassicExperiment }) => {
    loadClassicExperiment(key);
    document.getElementById('expGuideHud')?.classList.add('hidden');
    SimState.activeExperiment = null;
    SimState.experimentCompleted = false;
  });
}
