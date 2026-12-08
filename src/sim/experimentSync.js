/**
 * Sync SimState, the viewport and the bath UI from a loaded scene's meta
 * (split from experiments.js).
 * @module sim/experimentSync
 */

import SimState from '#store/SimState.js';
import { updateThermalBathUI } from '#sim/uiReadouts.js';
import { kToSlider } from '#utils/thermalDomain.js';
import { EL_SYMBOLS } from '#sim/elementTable.js';
import { fitScene } from '#pages/sandbox/sandboxFieldFit.js';

/**
 * Copy scene physics scalars into SimState, fit the viewport, sync the bath
 * slider, and set the pending-ignition display state. The viewport fit is
 * the Zoom_Fit (`renderFit.js` `fitScale`, task 28.4): `SimState.pxPerPm`
 * frames the box plus the Ghost_Margin in the Fit_Rect. A user load (a
 * Lab_Gallery pick or a reset, `frame`) also sets zoom 1 and pan 0 (Req
 * 36.8); any other load (the boot preset) keeps the Camera, settled into the
 * new box's soft limits (Req 36.16).
 * @param {any} scene  Scene meta from the worker.
 * @param {boolean} autoTrigger
 * @param {{ frame?: boolean }} [opts]
 */
export function syncSceneState(scene, autoTrigger, { frame = false } = {}) {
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

  // Frame the scene's box at the Zoom_Fit in the Fit_Rect (view-only).
  const canvas = /** @type {HTMLCanvasElement | null} */ (document.getElementById('simCanvas'));
  if (canvas) fitScene(canvas, frame);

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
