/**
 * Fit of one orbital shape (pure): EM per lobe region, symmetry images, and
 * a least-squares refit of the weights.
 *
 * A shape is a list of regions, each a lobe of one phase sign: the nodes the
 * region selects are fitted by EM with K Gaussians (the best of a few seeded
 * restarts by likelihood), and each Gaussian is copied onto the region's
 * symmetry images (the mirror lobe of p_z, the four lobes of d_xy), so the
 * mixture has the orbital's symmetry exactly. The weights are then refitted
 * by non-negative least squares on the grid (one weight per Gaussian and its
 * images, projected coordinate descent), minimising ‖f − g‖₂, and scaled so
 * the mixture integrates to one electron. The error is the normalised L2
 * distance ‖f − g‖₂ / ‖f‖₂ on the grid.
 * @module scripts/orbitals/fitShape
 */
import {
  GAUSS_STRIDE,
  mixtureAt,
  prepareMixture,
  transformMixture,
} from '#sim/splat/orbitalMixture.js';
import { hashSeed, rng } from '#sim/splat/orbitalSampling.js';
import { emFit } from './em.js';
import { sample } from './grid.js';
import { refineL2 } from './refine.js';

/** @typedef {import('./grid.js').Grid} Grid */
/** @typedef {import('#sim/splat/orbitalMixture.js').Mat3} Mat3 */
/** @typedef {(x: number, y: number, z: number) => number} Field */
/**
 * A lobe region: K Gaussians fitted by EM to the nodes `select` keeps, or the
 * given `init` base Gaussians (flat, GAUSS_STRIDE each) for a shape whose
 * images tile the whole lobe (the s shell); each is copied onto `images`.
 * @typedef {{ K: number, phase: number, select: Field, images: { R: Mat3, phase: number }[], init?: number[] }} Region
 */

/** Normalised L2 error of mixture `g` against node values `f`. @param {Grid} grid @param {Float64Array} f @param {ArrayLike<number>} g */
export function mixtureError(grid, f, g) {
  const p = prepareMixture(g);
  let e = 0,
    F = 0;
  for (let i = 0; i < f.length; i++) {
    const d = f[i] - mixtureAt(p, grid.X[i], grid.Y[i], grid.Z[i]);
    e += grid.W[i] * d * d;
    F += grid.W[i] * f[i] * f[i];
  }
  return Math.sqrt(e / F);
}

/**
 * Non-negative least-squares weights of basis mixtures against `f`.
 * @param {Grid} grid @param {Float64Array} f @param {number[][]} bases
 */
function nnls(grid, f, bases) {
  const nb = bases.length,
    preps = bases.map(prepareMixture);
  const A = new Float64Array(nb * nb),
    b = new Float64Array(nb),
    v = new Float64Array(nb);
  for (let i = 0; i < f.length; i++) {
    const w = grid.W[i];
    for (let k = 0; k < nb; k++) v[k] = mixtureAt(preps[k], grid.X[i], grid.Y[i], grid.Z[i]);
    for (let k = 0; k < nb; k++) {
      b[k] += w * f[i] * v[k];
      for (let l = k; l < nb; l++) A[k * nb + l] += w * v[k] * v[l];
    }
  }
  for (let k = 0; k < nb; k++) for (let l = 0; l < k; l++) A[k * nb + l] = A[l * nb + k];
  const x = Array.from(b, (bk, k) => Math.max(0, bk / A[k * nb + k] / nb));
  for (let sweep = 0; sweep < 4000; sweep++) {
    for (let k = 0; k < nb; k++) {
      let r = b[k];
      for (let l = 0; l < nb; l++) r -= A[k * nb + l] * x[l];
      x[k] = Math.max(0, x[k] + r / A[k * nb + k]);
    }
  }
  return x;
}

/**
 * Fit `psi`² on `grid` by the lobe regions.
 * @param {Grid} grid @param {Field} psi  signed amplitude @param {Region[]} regions
 * @param {string} key  seed key @param {{ restarts?: number, iters?: number }} [opt]
 * @returns {{ g: number[], error: number }}  mixture of one electron and its normalised L2 error
 */
export function fitShape(grid, psi, regions, key, opt = {}) {
  const { restarts = 3, iters = 150, steps = 240, lr = 0.03 } = opt;
  const f = sample(grid, (x, y, z) => psi(x, y, z) ** 2);
  /** @type {import('./refine.js').Base[]} */
  let comps = [];
  regions.forEach((reg, ri) => {
    if (reg.init) {
      for (let o = 0; o < reg.init.length; o += GAUSS_STRIDE)
        comps.push({ g: [1, ...reg.init.slice(o + 1, o + 10), reg.phase], images: reg.images });
      return;
    }
    const idx = [];
    for (let i = 0; i < f.length; i++) if (reg.select(grid.X[i], grid.Y[i], grid.Z[i])) idx.push(i);
    const pts = {
      X: Float64Array.from(idx, (i) => grid.X[i]),
      Y: Float64Array.from(idx, (i) => grid.Y[i]),
      Z: Float64Array.from(idx, (i) => grid.Z[i]),
      M: Float64Array.from(idx, (i) => f[i] * grid.W[i]),
    };
    let best = null;
    for (let s = 0; s < restarts; s++) {
      const fit = emFit(pts, reg.K, rng(hashSeed(`${key}|${ri}|${s}`)), iters);
      if (!best || fit.logL > best.logL) best = fit;
    }
    for (let o = 0; o < best.g.length; o += GAUSS_STRIDE)
      comps.push({ g: [1, ...best.g.slice(o + 1, o + 10), reg.phase], images: reg.images });
  });
  const w = nnls(grid, f, comps.map(expand));
  const wMax = Math.max(...w);
  comps.forEach((c, k) => (c.g[0] = Math.max(w[k], 1e-3 * wMax)));
  if (steps) comps = refineL2(grid, f, comps, { steps, lr });
  const g = comps.flatMap(expand);
  let total = 0;
  for (let o = 0; o < g.length; o += GAUSS_STRIDE) total += g[o];
  const kept = [];
  for (let o = 0; o < g.length; o += GAUSS_STRIDE)
    if (g[o] > 1e-4 * total) kept.push(...g.slice(o, o + GAUSS_STRIDE));
  const left = kept.reduce((t, v, j) => (j % GAUSS_STRIDE ? t : t + v), 0);
  for (let o = 0; o < kept.length; o += GAUSS_STRIDE) kept[o] /= left;
  return { g: kept, error: mixtureError(grid, f, kept) };
}

/** A base Gaussian and its symmetry images. @param {import('./refine.js').Base} c */
const expand = (c) => c.images.flatMap((im) => transformMixture(c.g, im.R, 1, im.phase));
