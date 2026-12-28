/**
 * Complexity estimate — Load_Index from committed model coefficients when no
 * measured record exists. For a package on a built-in scene the estimate is
 * at least that scene's measured rating (Requirement 9.4).
 * Pure; no I/O.
 *
 * Design Component 7 / guided-labs task 1.17.
 * @module sim/complexityEstimate
 */

import {
  loadIndex,
  projectedLoad,
  ratingNumber,
  RATING_WORDS,
  TABLET_FACTOR,
} from '#sim/complexityRating.js';

/**
 * @typedef {Object} ModelCoeffs
 * @property {{ canvas: number[], webgpu: number[]|null }} render  - [r0, r1, r2] per path
 * @property {number[]} sim                                        - [s0, s1, s2, s3]
 */

/**
 * Estimate the render cost (ms/frame) for `n` atoms on renderer path `path`.
 * coeffs.render[path] = [r0, r1, r2]; clouds flag adds r2·n.
 * @param {number} n
 * @param {string} path       - 'canvas' | 'webgpu' | 'splat-canvas'
 * @param {boolean} clouds
 * @param {ModelCoeffs} coeffs
 * @returns {number}
 */
function estimateRender(n, path, clouds, coeffs) {
  const c = coeffs.render[path] ?? coeffs.render['canvas'];
  if (!c) return 0;
  const [r0, r1, r2 = 0] = c;
  return r0 + r1 * n + r2 * n * (clouds ? 1 : 0);
}

/**
 * Estimate the sim fps at max speed for `n` atoms with the given layer flags.
 * coeffs.sim = [s0, s1, s2, s3]; s2 for subatomic, s3 for Ewald charge.
 * @param {number} n
 * @param {{ subatomic?: boolean, ewald?: boolean }} flags
 * @param {ModelCoeffs} coeffs
 * @returns {number}  steps/s (> 0)
 */
function estimateSimFps(n, flags, coeffs) {
  const [s0, s1, s2 = 0, s3 = 0] = coeffs.sim;
  const ms = s0 + s1 * n + s2 * n * (flags.subatomic ? 1 : 0) + s3 * n * (flags.ewald ? 1 : 0);
  return ms > 0 ? 1000 / ms : 1000;
}

/**
 * Estimate the complexity rating for an entry.
 * When `measuredFloor` is provided (the measured rating of the underlying
 * built-in scene), the result is at least that floor (Requirement 9.4).
 *
 * @param {{ atoms: number, path?: string, clouds?: boolean, subatomic?: boolean, ewald?: boolean }} entry
 * @param {ModelCoeffs} coeffs
 * @param {{ measuredFloor?: number, factor?: number }} [opts]
 * @returns {{ rating: number, word: string, load: number, source: 'estimated' }}
 */
export function estimateRating(entry, coeffs, { measuredFloor = 0, factor = TABLET_FACTOR } = {}) {
  const { atoms: n = 0, path = 'canvas', clouds = false, subatomic = false, ewald = false } = entry;
  const renderMs = estimateRender(n, path, clouds, coeffs);
  const simFps = estimateSimFps(n, { subatomic, ewald }, coeffs);
  const load = loadIndex(renderMs, simFps);
  const projected = projectedLoad(load, factor);
  const rating = Math.max(ratingNumber(projected), measuredFloor);
  return { rating, word: RATING_WORDS[rating - 1], load, source: 'estimated' };
}
