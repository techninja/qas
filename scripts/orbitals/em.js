/**
 * Weighted expectation-maximisation of an anisotropic 3D Gaussian mixture
 * (pure): the nodes of a quadrature grid carry the target mass f·dV, so EM
 * maximises ∫ f·ln g, i.e. minimises the KL divergence from the target
 * (A. P. Dempster, N. M. Laird and D. B. Rubin, J. R. Stat. Soc. B 39, 1–38,
 * 1977, https://doi.org/10.1111/j.2517-6161.1977.tb01600.x).
 *
 * Initial means are drawn by mass-weighted k-means++ seeding (D. Arthur and
 * S. Vassilvitskii, SODA 2007, 1027–1035) from a seeded PRNG, and EM runs a
 * fixed number of iterations, so a seed always gives the same mixture. A
 * covariance floor of 1e-4 of the data variance keeps every Σ invertible.
 * @module scripts/orbitals/em
 */
import { GAUSS_STRIDE, prepareMixture } from '#sim/splat/orbitalMixture.js';

/** @typedef {{ X: Float64Array, Y: Float64Array, Z: Float64Array, M: Float64Array }} Points */

/** Index drawn with probability ∝ p. @param {Float64Array} p @param {number} u  uniform [0, 1) */
function draw(p, u) {
  let t = 0;
  for (let i = 0; i < p.length; i++) t += p[i];
  let acc = 0;
  for (let i = 0; i < p.length; i++) if ((acc += p[i]) > u * t) return i;
  return p.length - 1;
}

/** Mass-weighted k-means++ centres. @param {Points} d @param {number} K @param {() => number} rand */
function seed(d, K, rand) {
  const n = d.M.length,
    d2 = new Float64Array(n).fill(Infinity),
    p = new Float64Array(n);
  const centres = [];
  for (let k = 0; k < K; k++) {
    for (let i = 0; i < n; i++) p[i] = k ? d.M[i] * d2[i] : d.M[i];
    const c = draw(p, rand());
    centres.push([d.X[c], d.Y[c], d.Z[c]]);
    for (let i = 0; i < n; i++)
      d2[i] = Math.min(
        d2[i],
        (d.X[i] - d.X[c]) ** 2 + (d.Y[i] - d.Y[c]) ** 2 + (d.Z[i] - d.Z[c]) ** 2,
      );
  }
  return centres;
}

/**
 * EM fit of K Gaussians to weighted points.
 * @param {Points} d @param {number} K @param {() => number} rand @param {number} [iters]
 * @returns {{ g: number[], logL: number }}  flat mixture (weights add up to the mass, phase +1)
 */
export function emFit(d, K, rand, iters = 150) {
  const n = d.M.length;
  let mass = 0,
    m1 = [0, 0, 0],
    m2 = 0;
  for (let i = 0; i < n; i++) {
    mass += d.M[i];
    m1 = [m1[0] + d.M[i] * d.X[i], m1[1] + d.M[i] * d.Y[i], m1[2] + d.M[i] * d.Z[i]];
    m2 += d.M[i] * (d.X[i] ** 2 + d.Y[i] ** 2 + d.Z[i] ** 2);
  }
  const v = (m2 - (m1[0] ** 2 + m1[1] ** 2 + m1[2] ** 2) / mass) / mass / 3;
  const v0 = v / K ** (2 / 3),
    floor = 1e-4 * v;
  /** @type {number[]} */
  let g = [];
  for (const c of seed(d, K, rand)) g.push(mass / K, ...c, v0, 0, 0, v0, 0, v0, 1);
  const resp = new Float64Array(K);
  let logL = 0;
  for (let it = 0; it < iters; it++) {
    const p = prepareMixture(g);
    const S = new Float64Array(10 * K);
    logL = 0;
    for (let i = 0; i < n; i++) {
      const x = d.X[i],
        y = d.Y[i],
        z = d.Z[i];
      let t = 0;
      for (let k = 0, o = 0; k < K; k++, o += 10) {
        const dx = x - p[o],
          dy = y - p[o + 1],
          dz = z - p[o + 2];
        const q =
          p[o + 3] * dx * dx +
          p[o + 6] * dy * dy +
          p[o + 8] * dz * dz +
          2 * (p[o + 4] * dx * dy + p[o + 5] * dx * dz + p[o + 7] * dy * dz);
        t += resp[k] = p[o + 9] * Math.exp(-0.5 * q);
      }
      if (!(t > 0)) continue;
      logL += d.M[i] * Math.log(t);
      for (let k = 0, o = 0; k < K; k++, o += 10) {
        const m = (d.M[i] * resp[k]) / t;
        S[o] += m;
        S[o + 1] += m * x;
        S[o + 2] += m * y;
        S[o + 3] += m * z;
        S[o + 4] += m * x * x;
        S[o + 5] += m * x * y;
        S[o + 6] += m * x * z;
        S[o + 7] += m * y * y;
        S[o + 8] += m * y * z;
        S[o + 9] += m * z * z;
      }
    }
    const next = [];
    for (let k = 0, o = 0; k < K; k++, o += 10) {
      const w = S[o];
      if (!(w > 1e-12 * mass)) {
        next.push(...g.slice(k * GAUSS_STRIDE, (k + 1) * GAUSS_STRIDE));
        continue;
      }
      const mx = S[o + 1] / w,
        my = S[o + 2] / w,
        mz = S[o + 3] / w;
      next.push(w, mx, my, mz);
      next.push(S[o + 4] / w - mx * mx + floor, S[o + 5] / w - mx * my, S[o + 6] / w - mx * mz);
      next.push(
        S[o + 7] / w - my * my + floor,
        S[o + 8] / w - my * mz,
        S[o + 9] / w - mz * mz + floor,
        1,
      );
    }
    g = next;
  }
  return { g, logL };
}
