/**
 * Complexity rating — Load_Index, Projected_Load, thresholds and words.
 * Pure; no I/O.
 *
 * Design Component 7 / guided-labs task 1.17.
 * @module sim/complexityRating
 */

/** Default tablet factor (OD6). */
export const TABLET_FACTOR = 2;

/** Projected_Load thresholds → rating 1–5. */
export const THRESHOLDS = [0.2, 0.4, 0.8, 1.6];

/** Rating words in order (index = rating - 1). */
export const RATING_WORDS = ['Very light', 'Light', 'Medium', 'Heavy', 'Very heavy'];

/**
 * Load_Index: the larger of the render share and the sim share of a 60 Hz frame.
 * @param {number} renderP95Ms  - 95th-percentile render cost per frame (ms)
 * @param {number} simFps       - Sim_Worker steps/s at max speed
 * @returns {number}
 */
export function loadIndex(renderP95Ms, simFps) {
  const renderShare = renderP95Ms / 16.67;
  const simShare = simFps > 0 ? 60 / simFps : Infinity;
  return Math.max(renderShare, simShare);
}

/**
 * Projected_Load: Load_Index scaled by the tablet factor.
 * @param {number} l            - Load_Index
 * @param {number} [factor]     - Tablet factor (default TABLET_FACTOR)
 * @returns {number}
 */
export function projectedLoad(l, factor = TABLET_FACTOR) {
  return l * factor;
}

/**
 * Rating number 1–5 from a Projected_Load.
 * @param {number} p
 * @returns {1|2|3|4|5}
 */
export function ratingNumber(p) {
  for (let i = 0; i < THRESHOLDS.length; i++) {
    if (p < THRESHOLDS[i]) return /** @type {1|2|3|4|5} */ (i + 1);
  }
  return 5;
}

/**
 * Rating word from a Projected_Load.
 * @param {number} p
 * @returns {string}
 */
export const ratingWord = (p) => RATING_WORDS[ratingNumber(p) - 1];

/**
 * Full rating object from render and sim measurements.
 * @param {number} renderP95Ms
 * @param {number} simFps
 * @param {number} [factor]
 * @returns {{ load: number, projected: number, rating: 1|2|3|4|5, word: string }}
 */
export function computeRating(renderP95Ms, simFps, factor = TABLET_FACTOR) {
  const load = loadIndex(renderP95Ms, simFps);
  const projected = projectedLoad(load, factor);
  const rating = ratingNumber(projected);
  return { load, projected, rating, word: RATING_WORDS[rating - 1] };
}
