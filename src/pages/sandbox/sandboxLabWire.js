/**
 * Wires the Lab_Engine into the page: subscribes to the snapshot tick,
 * builds the page state for each observation, and replaces the boot preset.
 * Design Component 12 / guided-labs task 3.28.
 * @module pages/sandbox/sandboxLabWire
 */
import { onSnapshot } from '#sim/snapshotTick.js';
import SimState from '#store/SimState.js';
import { initLab, labTick } from './sandboxLab.js';
import { prefetchStarter, labBoot } from './sandboxLabBoot.js';
import { initLabSurfaces } from './sandboxLabSurfaces.js';
import { pointerTrapTool } from './sandboxFieldPointer.js';
import { geiger, geigerReading } from './sandboxFieldRadiationGeiger.js';
import { EL_SYMBOLS } from '#sim/simCoreReads.js';
import { ATOM_F, ATOM_STRIDE } from '#sim/simProtocol.js';

/** Build the page state snapshot for the Lab_Observer. */
function pageState(snap) {
  const traps = pointerTrapTool();
  const tool = traps?.tool?.()?.id ?? 'explore';

  // Build selection from SimState.selectedAtomId + snapshot atoms
  let selection = null;
  const selId = SimState.selectedAtomId;
  if (selId !== null && selId !== undefined && snap) {
    for (let k = 0; k < snap.nAtoms; k++) {
      if (snap.atoms[k * ATOM_STRIDE + ATOM_F.ID] === selId) {
        const elIdx = snap.atoms[k * ATOM_STRIDE + ATOM_F.EL];
        const element = EL_SYMBOLS[elIdx] ?? '?';
        selection = { id: selId, element, nuclide: null, formula: element };
        break;
      }
    }
  }

  const g = geiger();
  const gTotal = snap ? geigerReading(snap.frame).total : 0;
  return {
    tool,
    selection,
    geiger: { det: g, total: gTotal },
  };
}

/**
 * Wire the lab system into the page.
 * Call once from DOMContentLoaded, before the render loop starts.
 */
export function initLabWire() {
  initLab();
  initLabSurfaces();
  prefetchStarter();
  onSnapshot((snap) => {
    if (snap) labTick(snap, pageState(snap));
  });
}

/**
 * The lab-aware boot: replaces loadPreset('hf_water').
 * Returns the load promise for the Startup_Loader's scene Boot_Stage.
 */
export { labBoot };
