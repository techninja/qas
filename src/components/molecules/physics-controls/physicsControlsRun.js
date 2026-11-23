/**
 * Pure `<physics-controls>` handlers for single step, KernelConfig_Preset,
 * sim speed, and the current-value / label readouts (split from
 * physicsControlsActions.js). Kept free of DOM and hybrids so it runs in node.
 * @module components/molecules/physics-controls/physicsControlsRun
 */

/** @typedef {import('./physicsControlsActions.js').Controls} Controls */
/** @typedef {import('./physicsControlsActions.js').SimMirror} SimMirror */
/** @typedef {import('./physicsControlsActions.js').Result} Result */

export const NOT_READY = 'Physics kernel not loaded yet';

/** @param {unknown} e */
export const msg = (e) => (e instanceof Error ? e.message : String(e));

/**
 * Advance one frame while paused (Req 14.5).
 * @param {Controls|null} controls
 * @returns {{ stepped: boolean, error: string }}
 */
export function applyStep(controls) {
  if (!controls) return { stepped: false, error: NOT_READY };
  try {
    const stepped = controls.stepOnce();
    return { stepped, error: stepped ? '' : 'Pause the simulation to step one frame' };
  } catch (e) {
    return { stepped: false, error: msg(e) };
  }
}

/**
 * Current values for the sliders and toggle, read from SimState and the
 * kernel. `align` is null when the kernel is not loaded.
 * @param {Controls|null} controls @param {SimMirror} state
 */
export function readCurrent(controls, state) {
  let align = null;
  try {
    align = controls ? Boolean(controls.getAlign()) : null;
  } catch {
    align = null;
  }
  const call = (fn, fallback) => {
    try {
      return controls && typeof controls[fn] === 'function' ? controls[fn]() : fallback;
    } catch {
      return fallback;
    }
  };
  return {
    bath: Number(state.bathTemp) || 0,
    gamma: Number(state.gamma) || 0,
    paused: Boolean(state.paused),
    align,
    config: call('getConfig', ''),
    configs: call('listConfigs', []),
    rates: call('rates', null),
  };
}

/** Sim speed choices (multiples of 60 steps/s); Infinity = as fast as the kernel runs. */
export const SPEEDS = Object.freeze([0.25, 0.5, 1, 2, 4, 8, 16, Infinity]);

/** @param {number} m */
export const speedLabel = (m) => (Number.isFinite(m) ? `${m}×` : 'max');

/**
 * Select a KernelConfig_Preset (Req 19.6). Unknown names return the error
 * and the previous preset.
 * @param {Controls|null} controls @param {string} name
 * @returns {{ value: string, align: boolean|null, error: string }}
 */
export function applyConfig(controls, name) {
  if (!controls) return { value: '', align: null, error: NOT_READY };
  try {
    const r = controls.setConfig(name);
    return { value: r.config, align: r.align, error: '' };
  } catch (e) {
    let prev = '';
    try {
      prev = controls.getConfig();
    } catch {
      prev = '';
    }
    return { value: prev, align: null, error: msg(e) };
  }
}

/**
 * Set the sim speed multiplier (task 24.7).
 * @param {Controls|null} controls @param {number} mult @param {number} current
 * @returns {Result}
 */
export function applySpeed(controls, mult, current) {
  if (!controls) return { value: current, error: NOT_READY };
  try {
    return { value: controls.setSpeed(mult), error: '' };
  } catch (e) {
    return { value: current, error: msg(e) };
  }
}

/** "sim N steps/s · render M fps". @param {{stepsPerSec: number, renderFps: number} | null} r */
export function formatRates(r) {
  if (!r) return 'sim – · render –';
  return `sim ${Math.round(r.stepsPerSec)} steps/s · render ${Math.round(r.renderFps)} fps`;
}

/** γ label in fs⁻¹ with the relaxation time τ = 1/γ. @param {number} g */
export function formatGamma(g) {
  const v = g < 0.1 ? g.toFixed(3) : g.toFixed(2);
  if (!(g > 0)) return `${v} fs⁻¹`;
  const tau = 1 / g;
  return `${v} fs⁻¹ (τ=${tau < 10 ? tau.toFixed(1) : Math.round(tau)} fs)`;
}
