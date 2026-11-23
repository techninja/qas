/**
 * Sync SimState, the viewport and the bath UI from a loaded scene's meta
 * (split from experiments.js).
 * @module sim/experimentSync
 */

import SimState from '#store/SimState.js';
import { updateThermalBathUI } from '#sim/uiReadouts.js';
import { kToSlider } from '#utils/thermalDomain.js';
import { EL_SYMBOLS } from '#sim/elementTable.js';

/**
 * Copy scene physics scalars into SimState, fit the viewport, sync the bath
 * slider, and set the pending-ignition display state.
 * @param {any} scene  Scene meta from the worker.
 * @param {boolean} autoTrigger
 */
export function syncSceneState(scene, autoTrigger) {
  // Sync physics scalars from scene meta
  SimState.bathTemp = scene.bath_temp;
  SimState.targetBathTemp = scene.bath_temp;
  SimState.gamma = scene.gamma;
  SimState.morseScale = scene.morse_scale;
  SimState.domainW = scene.width_pm;
  SimState.domainH = scene.height_pm;
  SimState.domainDepth = scene.depth_pm;
  SimState.domainPad = scene.pad_pm;
  SimState.k_iso = scene.k_iso;
  SimState.currentIgnition = scene.ignition ?? null;

  // Fit canvas viewport to scene domain
  const canvas = document.getElementById('simCanvas');
  if (canvas) {
    SimState.pxPerPm =
      Math.min(canvas.width / scene.width_pm, canvas.height / scene.height_pm) * 0.92;
  }

  const sl = document.getElementById('sliderTemp');
  if (sl) sl.value = kToSlider(scene.bath_temp);
  updateThermalBathUI();

  // Thermal ignition: ramp bath immediately
  if (scene.ignition?.type === 'thermal' && scene.ignition.temp_k > 0) {
    SimState.targetBathTemp = scene.ignition.temp_k;
    if (sl) sl.value = kToSlider(scene.ignition.temp_k);
    updateThermalBathUI();
  }

  // autoTrigger: the worker fires the spark; pendingIgnition is display state
  // that the snapshot mirror clears once the frame has passed.
  const ig = scene.ignition;
  SimState.pendingIgnition =
    autoTrigger && ig?.type === 'spark'
      ? {
          type: 'spark',
          frame: ig.frame,
          mode: ig.mode,
          el_a: EL_SYMBOLS[ig.el_a],
          el_b: EL_SYMBOLS[ig.el_b],
          energy_kj: ig.energy_kj,
          _frame: 0,
        }
      : null;
}

/** Highlight the stage buttons of experiment `id`. @param {string} id */
export function highlightExperiment(id) {
  // Highlight active experiment buttons
  document.querySelectorAll('.exp-btn,.lab-stage-btn').forEach((b) => {
    const active = b.dataset.exp === id || b.dataset.labKey === id;
    if (active) {
      b.className = b.className
        .replace(/bg-\S+/, 'bg-amber-500/25')
        .replace(/text-\S+/, 'text-amber-200')
        .replace(/border-\S+/, 'border-amber-400/60');
    }
  });
}
