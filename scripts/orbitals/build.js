/**
 * Builds the Orbital_Fits data (pure): the rounded shapes of every n* the
 * Element_Table needs, each with its normalised L2 error measured on a finer
 * grid than the fit, and each element's Density_Mode fit. Errors are
 * measured on the rounded numbers that get stored.
 *
 * The target |ψ|² of a Slater subshell depends on the element only through
 * ζ = Z_eff/n*: in lengths of 1/ζ it is one shape per (n*, orbital), so each
 * shape is fitted once and an element's mixture is that shape scaled by its
 * `unit` = n*·a₀/Z_eff in pm (means × unit, covariances × unit²), which
 * leaves the normalised error unchanged. The Density_Mode fit mixes shells of
 * different ζ (Fe 3d⁶ 4s²), so it is fitted per element, in pm.
 * @module scripts/orbitals/build
 */
import { EL_SYMBOLS } from '#sim/elementTable.js';
import { ELEMENTS } from '#data/elements.js';
import { A0_PM, valenceShell } from '#sim/splat/slaterRules.js';
import { gridRadius, sample, sphereGrid } from './grid.js';
import { mixtureError } from './fitShape.js';
import { radialError, radialFit } from './radialFit.js';
import { HYBRID_DIRS, HYBRID_ROTATIONS, fitShapes } from './shapes.js';
import { harmonic, hybridHarmonic, orbital, radial } from './targets.js';
import { fmt, roundMixture, roundWeights } from './emit.js';

/** Grid of the fit and the finer grid of the reported error. */
export const FIT_GRID = { nr: 48, nu: 24, nphi: 48 };
export const ERROR_GRID = { nr: 72, nu: 40, nphi: 80 };
/** Decimals stored: shapes in 1/ζ, Density_Mode σ in pm. */
export const SHAPE_DIGITS = 4;
export const DENSITY_DIGITS = 2;
/** Concentric Gaussians of a Density_Mode fit. */
export const DENSITY_K = 4;

/**
 * Target amplitude of a stored form (a hybrid lobe given by its rotation): the Slater orbital of
 * n*, or of the `amp` family (shapes.js `Amplitude`).
 * @param {number} ns @param {string} form @param {number[]} [R]
 * @param {import('./shapes.js').Amplitude | null} [amp]
 */
export function target(ns, form, R, amp = null) {
  const of = (/** @type {(x: number, y: number, z: number) => number} */ Y) =>
    amp ? amp.of(Y) : orbital(ns, Y);
  if (!R) return of(harmonic(/** @type {any} */ (form)));
  const psi = of(hybridHarmonic(form === 'sp' ? 1 : Number(form[2])));
  return (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) =>
    psi(
      R[0] * x + R[3] * y + R[6] * z,
      R[1] * x + R[4] * y + R[7] * z,
      R[2] * x + R[5] * y + R[8] * z,
    );
}

/** n* values to fit, each with whether a d subshell is occupied there. */
export function requiredShapes() {
  /** @type {Map<number, boolean>} */
  const need = new Map();
  for (const sym of EL_SYMBOLS)
    for (const s of valenceShell(ELEMENTS[sym].Z, 0))
      need.set(s.nStar, (need.get(s.nStar) ?? false) || s.l === 2);
  return [...need].sort((a, b) => a[0] - b[0]);
}

/**
 * Rounded shapes of one n* with their errors; `o.amp` fits another target family on the grids
 * `o.fit` and `o.error` (the Textbook_Lobe set, textbook.js).
 * @param {number} ns @param {boolean} withD
 * @param {{ amp?: import('./shapes.js').Amplitude, fit?: typeof FIT_GRID, error?: typeof ERROR_GRID }} [o]
 * @returns {Record<string, { error: number, g: number[] } | { dirs: number[][], lobes: { error: number, g: number[] }[] }>}
 */
export function buildShapeSet(ns, withD, o = {}) {
  const { amp = null, fit = FIT_GRID, error = ERROR_GRID } = o;
  const raw = fitShapes(ns, withD, sphereGrid(ns, fit), amp);
  const grid = sphereGrid(ns, error);
  const scored = (
    /** @type {number[]} */ g,
    /** @type {(x: number, y: number, z: number) => number} */ psi,
  ) => {
    const r = roundMixture(g, SHAPE_DIGITS, 1);
    return {
      error: mixtureError(
        grid,
        sample(grid, (x, y, z) => psi(x, y, z) ** 2),
        r,
      ),
      g: r,
    };
  };
  /** @type {Record<string, any>} */
  const out = {};
  for (const [form, g] of Object.entries(raw)) {
    out[form] = HYBRID_ROTATIONS[form]
      ? {
          dirs: HYBRID_DIRS[form].map((d) => d.map((v) => Number(fmt(v, 6)))),
          lobes: /** @type {number[][]} */ (g).map((lobe, k) =>
            scored(lobe, target(ns, form, HYBRID_ROTATIONS[form][k], amp)),
          ),
        }
      : scored(/** @type {number[]} */ (g), target(ns, form, undefined, amp));
  }
  return out;
}

/**
 * Spherically averaged valence density of a neutral element, pm⁻³: each
 * subshell's e·R²/(4π) at its own scale (core shells omitted).
 * @param {number} Z @returns {{ rho: (r: number) => number, rMax: number, valence: number }}
 */
export function valenceDensity(Z) {
  const parts = valenceShell(Z, 0).map((s) => ({
    e: s.e,
    ns: s.nStar,
    u: (A0_PM * s.nStar) / s.zeff,
    R: radial(s.nStar),
  }));
  return {
    rho: (r) => parts.reduce((t, p) => t + (p.e * p.R(r / p.u) ** 2) / (4 * Math.PI * p.u ** 3), 0),
    rMax: Math.max(...parts.map((p) => gridRadius(p.ns) * p.u)),
    valence: parts.reduce((t, p) => t + p.e, 0),
  };
}

/**
 * Density_Mode fit of an element: DENSITY_K concentric Gaussians, weights
 * `w` (electrons) and widths `sigma` (pm), σ ascending.
 * @param {string} symbol @param {number} [Z]  atomic number (an element outside `ELEMENTS`)
 */
export function buildDensity(symbol, Z = ELEMENTS[symbol].Z) {
  const { rho, rMax, valence } = valenceDensity(Z);
  const fit = radialFit(rho, rMax, DENSITY_K);
  const order = fit.s.map((_, k) => k).sort((a, b) => fit.s[a] - fit.s[b]);
  const w = roundWeights(
    order.map((k) => fit.w[k]),
    valence,
  );
  const sigma = order.map((k) => Number(fmt(fit.s[k], DENSITY_DIGITS)));
  return { valence, error: radialError(rho, rMax, w, sigma), w, sigma };
}
