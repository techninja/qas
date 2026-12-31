/**
 * Build and write the Ratings_File (src/data/complexityRatings.json) from
 * raw measurements and the fitted model.
 * No browser, no I/O beyond the write call.
 * @module scripts/labs/complexityRecord
 */
import { computeRating } from '../../src/sim/complexityRating.js';

/**
 * Build one entry record from raw measurements.
 * @param {{ id: string, atoms: number, layers: object,
 *   simFps: number, paths: Record<string, { renderP95Ms: number } | null> }} raw
 * @returns {object}
 */
export function buildEntry(raw) {
  const paths = {};
  for (const [path, m] of Object.entries(raw.paths)) {
    if (!m) {
      paths[path] = null;
      continue;
    }
    const { rating, load } = computeRating(m.renderP95Ms, raw.simFps);
    paths[path] = {
      renderP95Ms: m.renderP95Ms,
      load: Math.round(load * 1000) / 1000,
      rating,
    };
  }
  return { atoms: raw.atoms, layers: raw.layers, simFps: raw.simFps, paths };
}

/**
 * Assemble the full Ratings_File object.
 * @param {{ device: object, entries: object, model: object }} opts
 */
export function buildRatingsFile({ device, entries, model }) {
  return {
    version: 1,
    measuredAt: new Date().toISOString(),
    device,
    tabletFactor: 2,
    thresholds: [0.2, 0.4, 0.8, 1.6],
    entries,
    model,
  };
}

/**
 * Round model coefficients to 4 significant figures.
 * @param {number[] | null} coeffs
 */
export function roundCoeffs(coeffs) {
  if (!coeffs) return null;
  return coeffs.map((v) => {
    if (v === 0) return 0;
    const mag = Math.pow(10, Math.floor(Math.log10(Math.abs(v))) - 3);
    return Math.round(v / mag) * mag;
  });
}
