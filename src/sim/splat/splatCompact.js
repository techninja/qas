/**
 * Compact mixtures for the Canvas fallback (pure): each orbital's lobe
 * Gaussians merged into one moment-matched Gaussian per phase, so a p
 * orbital draws two ellipses instead of ten and the 2D canvas, which pays
 * per gradient fill, keeps its frame budget. The merge keeps each lobe's
 * electrons, centroid and second moment: W = Σw, μ = Σw·μᵢ / W,
 * Σ = Σw·(Σᵢ + (μᵢ − μ)(μᵢ − μ)ᵀ) / W. Radial Gaussians (concentric and
 * isotropic, the only ones with negative weights) are kept as they are;
 * a negative lobe Gaussian would be dropped. `packMixture` packs a flat
 * mixture for the renderer's per-frame loop.
 * @module sim/splat/splatCompact
 */
import { GAUSS_STRIDE } from '#sim/splat/orbitalMixture.js';

/**
 * @typedef {object} AtomMixture  a packed mixture in its own frame (an atom's, or a lobe's)
 * @property {Float64Array} g  flat, GAUSS_STRIDE numbers per Gaussian (orbitalMixture.js), pm
 * @property {Uint8Array} radial  1: concentric with the atom and isotropic
 * @property {number} n  Gaussians
 * @property {number} electrons  sum of the weights
 * @property {number} extent  pm: no Gaussian reaches past it at 3σ, in any orientation
 * @property {string[] | null} [keys]  per Gaussian, the orbital it draws (e.g. '2px', 'shell')
 */

/** Whether Gaussian `o` of `g` is concentric with the atom and isotropic. @param {ArrayLike<number>} g @param {number} o */
export const isRadial = (g, o) =>
  !g[o + 1] &&
  !g[o + 2] &&
  !g[o + 3] &&
  !g[o + 5] &&
  !g[o + 6] &&
  !g[o + 8] &&
  g[o + 4] === g[o + 7] &&
  g[o + 7] === g[o + 9];

/**
 * One orbital's (or lobe's) mixture with its lobe Gaussians merged per phase.
 * @param {ArrayLike<number>} g @returns {number[]}
 */
export function compactMixture(g) {
  const out = [];
  /** @type {Map<number, number[]>} phase → offsets */
  const lobes = new Map();
  for (let o = 0; o < g.length; o += GAUSS_STRIDE) {
    if (isRadial(g, o)) out.push(...Array.from(g).slice(o, o + GAUSS_STRIDE));
    else if (g[o] > 0) lobes.set(g[o + 10], [...(lobes.get(g[o + 10]) ?? []), o]);
  }
  for (const [phase, at] of lobes) {
    const W = at.reduce((t, o) => t + g[o], 0);
    const mu = [1, 2, 3].map((c) => at.reduce((t, o) => t + g[o] * g[o + c], 0) / W);
    const PAIRS = [[1, 1], [1, 2], [1, 3], [2, 2], [2, 3], [3, 3]]; // prettier-ignore
    const cov = PAIRS.map(
      ([a, b], n) =>
        at.reduce(
          (t, o) => t + g[o] * (g[o + 4 + n] + (g[o + a] - mu[a - 1]) * (g[o + b] - mu[b - 1])),
          0,
        ) / W,
    );
    out.push(W, ...mu, ...cov, phase);
  }
  return out;
}

/**
 * A flat mixture packed with its radial flags, electrons and extent, and the
 * orbital each Gaussian draws (`keys`, Orbitals_Mode: the lobe pass merges
 * each orbital's Gaussians per phase, splatLobes.js).
 * @param {ArrayLike<number>} flat @param {string[] | null} [keys]  one per Gaussian
 * @returns {AtomMixture}
 */
export function packMixture(flat, keys = null) {
  const g = Float64Array.from(flat);
  const n = g.length / GAUSS_STRIDE;
  const radial = new Uint8Array(n);
  let electrons = 0,
    extent = 0;
  for (let k = 0, o = 0; k < n; k++, o += GAUSS_STRIDE) {
    radial[k] = isRadial(g, o) ? 1 : 0;
    electrons += g[o];
    const [xx, xy, xz, yy, yz, zz] = [4, 5, 6, 7, 8, 9].map((j) => Math.abs(g[o + j]));
    const top = Math.max(xx + xy + xz, xy + yy + yz, xz + yz + zz); // ≥ the largest eigenvalue
    extent = Math.max(extent, Math.hypot(g[o + 1], g[o + 2], g[o + 3]) + 3 * Math.sqrt(top));
  }
  return { g, radial, n, electrons, extent, keys: keys && keys.length === n ? keys : null };
}
