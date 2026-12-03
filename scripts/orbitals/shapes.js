/**
 * Shape catalogue of the Orbital_Fit_Builder (pure): what is fitted for one
 * n* and how the symmetry copies are made. Reduced units (lengths in 1/ζ).
 *
 * - s: concentric isotropic Gaussians (`radialFit`), 5 for the 1s cusp and
 *   4 signed for a hollow n* > 1 shell.
 * - p: the +z lobe of p_z by EM + L2 refinement (5 Gaussians) with its −z
 *   mirror image (phase −); p_x and p_y are p_z rotated (z → x, z → y).
 * - Hybrids spⁿ: one lobe along +z, its large + lobe (8) and small − back
 *   lobe (2) fitted; the other lobes are that lobe rotated onto the standard
 *   directions (`HYBRID_DIRS`): sp ±z; sp² +z and ±120° in the zx plane;
 *   sp³ +z and three at the tetrahedral angle, arccos(−1/3) ≈ 109.47°.
 * - d (only an n* with an occupied d): d_xy from one lobe (4) and its three
 *   90° images of alternating phase; d_x²−y², d_xz, d_yz are d_xy rotated;
 *   d_z² from the +z lobe (4) and its mirror, and the − torus from one 90°
 *   sector (2) and its three rotations.
 * @module scripts/orbitals/shapes
 */
import { axisRotation as rot, matMul, transformMixture } from '#sim/splat/orbitalMixture.js';
import { gridRadius } from './grid.js';
import { fitShape } from './fitShape.js';
import { radialFit } from './radialFit.js';
import { harmonic, hybridHarmonic, orbital, radial } from './targets.js';

/** @typedef {import('#sim/splat/orbitalMixture.js').Mat3} Mat3 */
/** @typedef {import('./fitShape.js').Region} Region */

const I = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const MIRROR_Z = [1, 0, 0, 0, 1, 0, 0, 0, -1];
const TETRA = (Math.acos(-1 / 3) * 180) / Math.PI;

/** Rotations taking a +z lobe onto each hybrid lobe. @type {Record<string, Mat3[]>} */
export const HYBRID_ROTATIONS = {
  sp: [I, rot('y', 180)],
  sp2: [I, rot('y', 120), rot('y', 240)],
  sp3: [
    I,
    rot('y', TETRA),
    matMul(rot('z', 120), rot('y', TETRA)),
    matMul(rot('z', 240), rot('y', TETRA)),
  ],
};
/** Unit direction of each hybrid lobe: R·ẑ. */
export const HYBRID_DIRS = Object.fromEntries(
  Object.entries(HYBRID_ROTATIONS).map(([k, Rs]) => [k, Rs.map((R) => [R[2], R[5], R[8]])]),
);
/** Rotations from the fitted p_z and d_xy to the other forms. */
export const P_FROM_Z = { px: rot('y', 90), py: rot('x', -90) };
export const D_FROM_XY = { dx2y2: rot('z', -45), dxz: rot('x', 90), dyz: rot('y', -90) };

const one = (/** @type {number} */ phase = 1) => [{ R: I, phase }];
const quarter = (/** @type {number[]} */ phases) =>
  [0, 90, 180, 270].map((deg, k) => ({ R: rot('z', deg), phase: phases[k] }));

/** Adam steps of the L2 refinement. */
const STEPS = 300;

/** Fitted p_z of n*, unrounded. @param {number} ns @param {import('./grid.js').Grid} grid */
export const fitPz = (ns, grid) =>
  fitShape(grid, orbital(ns, harmonic('pz')), REGIONS.pz(null), `pz|${ns}`, { steps: STEPS }).g;

/** Concentric s fit as a flat mixture. @param {number} ns */
export function sShape(ns) {
  const R = radial(ns);
  const fit = radialFit((r) => R(r) ** 2 / (4 * Math.PI), gridRadius(ns), ns === 1 ? 5 : 4);
  return fit.s.flatMap((s, k) => [fit.w[k], 0, 0, 0, s * s, 0, 0, s * s, 0, s * s, 1]);
}

/** Lobe regions of each fitted form. @type {Record<string, (psi: (x: number, y: number, z: number) => number) => Region[]>} */
const REGIONS = {
  pz: () => [
    { K: 5, phase: 1, select: (x, y, z) => z > 0, images: [...one(), { R: MIRROR_Z, phase: -1 }] },
  ],
  hybrid: (psi) => [
    { K: 8, phase: 1, select: (x, y, z) => psi(x, y, z) > 0, images: one() },
    { K: 2, phase: -1, select: (x, y, z) => psi(x, y, z) < 0, images: one() },
  ],
  dxy: () => [
    { K: 4, phase: 1, select: (x, y) => x > 0 && y > 0, images: quarter([1, -1, 1, -1]) },
  ],
  dz2: () => {
    const c = 1 / Math.sqrt(3);
    const torus = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) =>
      Math.abs(z) < c * Math.hypot(x, y, z) && x > 0 && y >= 0;
    return [
      {
        K: 4,
        phase: 1,
        select: (x, y, z) => z > c * Math.hypot(x, y, z),
        images: [...one(), { R: MIRROR_Z, phase: 1 }],
      },
      { K: 2, phase: -1, select: torus, images: quarter([1, 1, 1, 1]) },
    ];
  },
};

/**
 * Fitted shapes of one n*, unrounded: a map from form to flat mixture, the
 * hybrids as arrays of lobes.
 * @param {number} ns @param {boolean} withD @param {import('./grid.js').Grid} grid  fitting grid
 * @returns {Record<string, number[] | number[][]>}
 */
export function fitShapes(ns, withD, grid) {
  /** @type {Record<string, number[] | number[][]>} */
  const out = { s: sShape(ns) };
  if (ns === 1) return out;
  const fit = (
    /** @type {string} */ key,
    /** @type {(x: number, y: number, z: number) => number} */ psi,
    /** @type {Region[]} */ regions,
  ) => fitShape(grid, psi, regions, `${key}|${ns}`, { steps: STEPS }).g;
  const pz = fitPz(ns, grid);
  Object.assign(out, { pz, ...map(P_FROM_Z, (R) => transformMixture(pz, R)) });
  [1, 2, 3].forEach((n) => {
    const key = n === 1 ? 'sp' : `sp${n}`,
      psi = orbital(ns, hybridHarmonic(n));
    const lobe = fit(key, psi, REGIONS.hybrid(psi));
    out[key] = HYBRID_ROTATIONS[key].map((R) => transformMixture(lobe, R));
  });
  if (!withD) return out;
  const dxy = fit('dxy', orbital(ns, harmonic('dxy')), REGIONS.dxy(null));
  Object.assign(out, { dxy, ...map(D_FROM_XY, (R) => transformMixture(dxy, R)) });
  out.dz2 = fit('dz2', orbital(ns, harmonic('dz2')), REGIONS.dz2(null));
  return out;
}

/** Map an object's values. @template T, U @param {Record<string, T>} o @param {(v: T) => U} f */
const map = (o, f) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, f(v)]));
