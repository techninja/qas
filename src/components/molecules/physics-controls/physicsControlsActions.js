/**
 * Pure handlers behind `<physics-controls>`: each one forwards a UI value to
 * the Wasm controls (`sim/wasmBridgeControls.js`), mirrors it into SimState,
 * and returns `{ value, error }` instead of throwing so the component can
 * show the error inline (Req 14.1, 14.2, 14.3, 14.5, 15.5).
 *
 * Kept free of DOM and hybrids so it runs in node. Step, preset, speed and
 * readout helpers are in `physicsControlsRun.js` (re-exported here).
 * @module components/molecules/physics-controls/physicsControlsActions
 */

/** @typedef {ReturnType<typeof import('#sim/wasmBridgeControls.js').createControls>} Controls */
/**
 * @typedef {object} SimMirror
 * @property {number} bathTemp
 * @property {number} [targetBathTemp]
 * @property {number} gamma
 * @property {boolean} paused
 */
/** @typedef {{ value: number|boolean, error: string }} Result */

/** Slider ranges. Bath in K, γ in fs⁻¹, volume as a uniform box scale. */
export const RANGES = Object.freeze({
  bath: Object.freeze({ min: 0, max: 5000, step: 10 }),
  gamma: Object.freeze({ min: 0, max: 1, step: 0.005 }),
  volume: Object.freeze({ min: 0.5, max: 2, step: 0.05 }),
});

import { NOT_READY, msg } from './physicsControlsRun.js';
export * from './physicsControlsRun.js';

/**
 * Send a bath temperature in K (Req 14.1).
 * @param {Controls|null} controls @param {SimMirror} state @param {number} raw
 * @returns {Result}
 */
export function applyBath(controls, state, raw) {
  if (!controls) return { value: state.bathTemp, error: NOT_READY };
  try {
    const t = controls.setBath(raw);
    state.bathTemp = t;
    state.targetBathTemp = t;
    return { value: t, error: '' };
  } catch (e) {
    return { value: state.bathTemp, error: msg(e) };
  }
}

/**
 * Send γ in fs⁻¹, the kernel's unit (Req 14.2).
 * @param {Controls|null} controls @param {SimMirror} state @param {number} raw
 * @returns {Result}
 */
export function applyGamma(controls, state, raw) {
  if (!controls) return { value: state.gamma, error: NOT_READY };
  try {
    const g = controls.setGamma(raw);
    state.gamma = g;
    return { value: g, error: '' };
  } catch (e) {
    return { value: state.gamma, error: msg(e) };
  }
}

/**
 * Move the box from scale `current` to scale `target` (both relative to
 * the scene's loaded box). The kernel takes factors relative to its current
 * box, so the factor sent is target / current (Req 14.3). On rejection the
 * applied scale stays at `current`.
 * @param {Controls|null} controls @param {number} current @param {number} target
 * @returns {Result}
 */
export function applyVolume(controls, current, target) {
  if (!controls) return { value: current, error: NOT_READY };
  const t = Number(target);
  if (!Number.isFinite(t) || t <= 0) {
    return { value: current, error: `Volume scale must be > 0, got ${target}` };
  }
  const f = t / current;
  if (Math.abs(f - 1) < 1e-12) return { value: current, error: '' };
  try {
    controls.setVolumeScale(f);
    return { value: t, error: '' };
  } catch (e) {
    return { value: current, error: msg(e) };
  }
}

/**
 * Toggle Plane_Alignment (Req 15.5). Returns the kernel's read-back value.
 * @param {Controls|null} controls @param {boolean} on
 * @returns {Result}
 */
export function applyAlign(controls, on) {
  if (!controls) return { value: false, error: NOT_READY };
  try {
    return { value: controls.setAlign(Boolean(on)), error: '' };
  } catch (e) {
    return { value: !on, error: msg(e) };
  }
}
