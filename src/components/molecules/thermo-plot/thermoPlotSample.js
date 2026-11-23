/**
 * Thermo-plot sampling: ring-buffered T and E_tot series and their ranges
 * (split from thermoPlotDraw.js).
 * @module components/molecules/thermo-plot/thermoPlotSample
 */
import { createRingBuffer } from '#sim/ringBuffer.js';
import { OBS } from '#sim/wasmBridge.js';

/**
 * @typedef {object} PlotState
 * @property {import('#sim/ringBuffer.js').RingBuffer} t Temperature series (K).
 * @property {import('#sim/ringBuffer.js').RingBuffer} e Total energy series (kJ).
 * @property {Float64Array} outT Scratch copy of `t`, oldest → newest.
 * @property {Float64Array} outE Scratch copy of `e`, oldest → newest.
 * @property {number} lastFrame Last sampled `obs[OBS.FRAME]`; -1 before any sample.
 * @property {boolean} dirty True when the canvas needs a redraw.
 */

/**
 * @param {number} [capacity=300]
 * @returns {PlotState}
 */
export function createPlotState(capacity = 300) {
  return {
    t: createRingBuffer(capacity),
    e: createRingBuffer(capacity),
    outT: new Float64Array(capacity),
    outE: new Float64Array(capacity),
    lastFrame: -1,
    dirty: true,
  };
}

/**
 * Push one (T, E_tot) sample per new kernel frame. A repeated frame (paused)
 * is ignored; a lower frame number (scene reset/reload) clears both series.
 * @param {PlotState} s
 * @param {ArrayLike<number> | null | undefined} obs Observables view, or null before Wasm is ready.
 * @returns {boolean} True when a sample was pushed.
 */
export function sampleObs(s, obs) {
  if (!obs || obs.length <= OBS.ETOT) return false;
  const frame = obs[OBS.FRAME];
  if (!Number.isFinite(frame) || frame === s.lastFrame) return false;
  if (frame < s.lastFrame) {
    s.t.clear();
    s.e.clear();
    s.dirty = true;
  }
  s.lastFrame = frame;
  const T = obs[OBS.T];
  const E = obs[OBS.ETOT];
  if (!Number.isFinite(T) || !Number.isFinite(E)) return false;
  s.t.push(T);
  s.e.push(E);
  s.dirty = true;
  return true;
}

/**
 * Min/max of the first n values; a flat series is widened so it draws mid-height.
 * @param {Float64Array} arr
 * @param {number} n
 * @returns {[number, number]}
 */
export function seriesRange(arr, n) {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < n; i++) {
    if (arr[i] < lo) lo = arr[i];
    if (arr[i] > hi) hi = arr[i];
  }
  if (n === 0) return [0, 1];
  if (hi - lo < 1e-9 * Math.max(1, Math.abs(hi))) {
    const pad = Math.max(1e-6, Math.abs(hi) * 0.01);
    return [lo - pad, hi + pad];
  }
  return [lo, hi];
}
