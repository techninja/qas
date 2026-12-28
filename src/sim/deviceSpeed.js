/**
 * Device speed — pure functions for the Device_Probe and Slow_Device_Warning.
 * No I/O, no DOM.
 *
 * Design Component 8 / guided-labs task 1.20.
 * @module sim/deviceSpeed
 */

/**
 * Device_Speed D: local render time relative to the reference render time.
 * Clamped to 0.25–16. Returns null when refMs < 1 (too small to compare).
 * @param {number} localMs  - median local render time (ms)
 * @param {number} refMs    - reference render time for the same path (ms)
 * @returns {number|null}
 */
export function deviceSpeed(localMs, refMs) {
  if (refMs < 1) return null;
  return Math.min(16, Math.max(0.25, localMs / refMs));
}

/**
 * Predicted load for a candidate entry on this device.
 * @param {number|null} d     - Device_Speed (null = unknown)
 * @param {number} entryLoad  - entry's Load_Index on the current path
 * @returns {number|null}     - null when d is unknown
 */
export function predictedLoad(d, entryLoad) {
  if (d == null) return null;
  return d * entryLoad;
}

/**
 * Whether to show the Slow_Device_Warning for a candidate entry.
 * @param {{ d: number|null, rating: number, path: string, cores: number, load: number|null }} opts
 * @returns {boolean}
 */
export function slowWarning({ d, rating, path, cores, load }) {
  // Known D: warn when predicted load ≥ 0.9
  if (d != null && load != null) return load >= 0.9;
  // Unknown D: warn on ratings 4–5 when path is canvas or low core count
  return rating >= 4 && (path === 'canvas' || path === 'splat-canvas' || cores <= 4);
}
