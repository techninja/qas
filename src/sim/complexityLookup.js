/**
 * Complexity lookup — fetches src/data/complexityRatings.json once and
 * provides per-entry, per-path rating lookup with estimate fallback.
 *
 * Design Component 7 / guided-labs task 1.17.
 * @module sim/complexityLookup
 */

import { estimateRating } from '#sim/complexityEstimate.js';
import { RATING_WORDS } from '#sim/complexityRating.js';

const RATINGS_URL = '/data/complexityRatings.json';

/** @type {object|null} */
let _file = null;
let _promise = null;

/** Fetch and cache the Ratings_File. Resolves to null on network error. */
export async function loadRatingsFile() {
  if (_file) return _file;
  if (_promise) return _promise;
  _promise = fetch(RATINGS_URL)
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      _file = data;
      return data;
    })
    .catch(() => null);
  return _promise;
}

/** Inject a pre-loaded file (for tests). @param {object|null} file */
export function setRatingsFile(file) {
  _file = file;
  _promise = null;
}

/**
 * Look up the rating for one entry id on a renderer path.
 * Falls back to the estimate when the record or path is absent.
 *
 * @param {string} id
 * @param {string} [path]   - 'canvas' | 'webgpu' | 'splat-canvas'
 * @param {{ atoms?: number, subatomic?: boolean, ewald?: boolean, clouds?: boolean }} [hint]
 * @returns {{ rating: number, word: string, source: 'measured'|'estimated' } | null}
 */
export function lookupEntry(id, path = 'canvas', hint = {}) {
  if (!_file) return null;
  const entry = _file.entries?.[id];
  const pathData = entry?.paths?.[path];
  if (pathData?.rating !== null && pathData?.rating !== undefined) {
    return { rating: pathData.rating, word: RATING_WORDS[pathData.rating - 1], source: 'measured' };
  }
  // Estimate fallback — use measured floor from any available path
  const measuredFloor = entry
    ? Math.min(
        ...Object.values(entry.paths ?? {})
          .filter(Boolean)
          .map((p) => p.rating ?? 0),
      )
    : 0;
  const coeffs = _file.model;
  if (!coeffs) return null;
  return estimateRating({ atoms: entry?.atoms ?? hint.atoms ?? 0, path, ...hint }, coeffs, {
    measuredFloor,
    factor: _file.tabletFactor,
  });
}
