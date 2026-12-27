/**
 * The Textbook_Lobe fit set of the Orbital_Fit_Builder (canvas-first-ui task
 * 25.1, Req 32.3–32.7; design §25), pure: the p, hybrid and d forms of the
 * textbook density |Y|^(2m)·E(r) (targets.js `textbookOrbital`) fitted by the
 * same seeded EM + Adam pipeline, regions and Gaussian counts as the faithful
 * shapes (shapes.js), with the same rounding and normalised L2 error
 * (build.js). Lengths are in the orbital's ⟨r⟩, so one set serves every n*:
 * an element's lobe is the shape × its valence subshell's ⟨r⟩ in pm, and its
 * extent follows the element. An s orbital is spherical in either style, so
 * the set has none (the faithful s is drawn).
 *
 * The grids are those of n* = 1, whose radial probability r²e^(−2r) is the
 * textbook one's away from the ε core, with more radial nodes (64 to fit,
 * 96 for the error) to resolve that core.
 * @module scripts/orbitals/textbook
 */
import { buildShapeSet } from './build.js';
import { textbookOrbital } from './targets.js';

/**
 * The target family (shapes.js `Amplitude`): its seed key, its amplitude, and more Gaussians per
 * d lobe (6, and 6 + 3 for d_z², against 4 and 4 + 2), which the narrower |Y|^(2m) d lobes need
 * to reach the Orbital_Fit_Bound (0.146 and 0.170 with the faithful counts).
 */
export const TEXTBOOK_AMP = Object.freeze({
  key: 'textbook',
  of: textbookOrbital,
  K: Object.freeze({ dxy: 6, dz2: /** @type {[number, number]} */ ([6, 3]) }),
});
/** Grid of the fit and the finer grid of the reported error. */
export const TEXTBOOK_FIT_GRID = Object.freeze({ nr: 64, nu: 24, nphi: 48 });
export const TEXTBOOK_ERROR_GRID = Object.freeze({ nr: 96, nu: 40, nphi: 80 });

/**
 * The rounded Textbook_Lobe shapes with their errors (build.js `buildShapeSet`).
 * @param {boolean} [withD]  fit the d set too
 */
export const buildTextbookSet = (withD = true) =>
  buildShapeSet(1, withD, {
    amp: TEXTBOOK_AMP,
    fit: TEXTBOOK_FIT_GRID,
    error: TEXTBOOK_ERROR_GRID,
  });
