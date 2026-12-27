/**
 * Wasm bridge controls: bath temperature, Langevin γ, volume scale, named
 * KernelConfig_Preset, Plane_Alignment toggle, and single step.
 *
 * Every setter calls its kernel export synchronously from the UI event. In
 * the page that export is the Sim_Worker client's facade (simClient.js
 * `kernelProxy`), which posts a message the worker applies at its next
 * frame boundary (Req 14.1, 14.2). Invalid input throws and nothing is sent.
 *
 * Units: bath T in K; γ in fs⁻¹, which is the kernel's unit
 * (`c1 = exp(−γ·DT)` with DT = 0.25 fs), so the value shown in the UI is
 * the value sent (Req 14.2).
 *
 * Config, speed, alignment and single-step controls are in
 * `wasmBridgeControlsConfig.js`.
 * @module sim/wasmBridgeControls
 */

import { configControls } from '#sim/wasmBridgeControlsConfig.js';

/**
 * @typedef {object} ControlsWasm
 * @property {(t: number, morseScale: number) => void} wasm_set_bath
 * @property {(gamma: number) => void} wasm_set_gamma
 * @property {(sx: number, sy: number, sz: number) => boolean} wasm_set_volume_scale
 * @property {(name: string) => void} wasm_set_config
 * @property {() => string} wasm_get_config
 * @property {(on: boolean) => void} wasm_set_align
 * @property {() => boolean} wasm_get_align
 */

/**
 * @typedef {object} ControlsOptions
 * @property {() => unknown} [step]  Advances one frame (defaults to `wasm.step_frame`).
 * @property {() => void} [onFrame]  Refreshes render and Observables after a single step.
 * @property {() => boolean} [isPaused]  Whether the frame loop is paused.
 * @property {() => number} [morseScale]  Current Morse scale sent with the bath T.
 * @property {(mult: number) => void} [setSpeed]  Sends the sim speed multiplier.
 * @property {() => ({stepsPerSec: number, renderFps: number} | null)} [rates]
 * @property {(sx: number, sy: number, sz: number) => void} [onVolumeScale]
 *   Called with the accepted factors after the kernel rescales its box, so
 *   JS mirrors of the domain size (SimState.domainW/H/Depth) can follow.
 */

/** @param {unknown} v @param {string} what */
function finiteNonNeg(v, what) {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) {
    throw new RangeError(`${what} must be a finite number ≥ 0, got ${v}`);
  }
  return n;
}

/**
 * Build a controls object over a Wasm module (real or fake).
 * @param {ControlsWasm & { step_frame?: () => number }} wasm
 * @param {ControlsOptions} [opts]
 */
export function createControls(wasm, opts = {}) {
  const morseScale = opts.morseScale ?? (() => 1.0);
  const onVolumeScale = opts.onVolumeScale ?? (() => {});

  return {
    /** Bath temperature in K (Req 14.1). @param {number} tempK */
    setBath(tempK) {
      const t = finiteNonNeg(tempK, 'Bath temperature (K)');
      wasm.wasm_set_bath(t, morseScale() ?? 1.0);
      return t;
    },

    /** Langevin friction γ in fs⁻¹ (Req 14.2). @param {number} gammaPerFs */
    setGamma(gammaPerFs) {
      const g = finiteNonNeg(gammaPerFs, 'γ (fs⁻¹)');
      wasm.wasm_set_gamma(g);
      return g;
    },

    /**
     * Rescale the periodic domain and atom positions by per-axis factors
     * relative to the current box (Req 14.3). Throws when the kernel rejects
     * the factors (non-finite, ≤ 0, or over the cell-list capacity).
     * @param {number} sx @param {number} [sy] @param {number} [sz]
     */
    setVolumeScale(sx, sy = sx, sz = sy) {
      const f = [sx, sy, sz].map(Number);
      if (!wasm.wasm_set_volume_scale(f[0], f[1], f[2])) {
        throw new RangeError(
          `Volume scale (${f.join(', ')}) rejected: factors must be finite and > 0, ` +
            'and the new box must fit the cell-list capacity',
        );
      }
      onVolumeScale(f[0], f[1], f[2]);
      return true;
    },
    ...configControls(wasm, opts),
  };
}

/** @type {ReturnType<typeof createControls> | null} */
let _controls = null;

/**
 * Bind the module-level controls to the loaded Wasm module. Called once
 * from `initWasm` in wasmBridge.js.
 * @param {Parameters<typeof createControls>[0]} wasm
 * @param {ControlsOptions} [opts]
 */
export function bindControls(wasm, opts) {
  _controls = createControls(wasm, opts);
  return _controls;
}

/** Module-level controls, or null before Wasm is ready. */
export const wasmControls = () => _controls;
