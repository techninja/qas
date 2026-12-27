/**
 * Anisotropic 3D Gaussian mixtures of the fitted orbital densities (pure, no
 * DOM): the flat storage layout of `orbitalFits.js`, evaluation, and the
 * linear maps a renderer or the fitter applies to a mixture.
 *
 * A mixture is a flat number array, GAUSS_STRIDE numbers per Gaussian:
 * weight w (electrons), mean (mx, my, mz), the upper triangle of the
 * covariance (sxx, sxy, sxz, syy, syz, szz) and the phase sign (+1 or −1) of
 * the orbital lobe the Gaussian draws. Each Gaussian is normalised, so a
 * mixture integrates to the sum of its weights. Lengths are in whatever unit
 * the mixture is stored in (`orbitalFits.js` stores 1/ζ and gives the pm
 * scale of each element); `transformMixture` maps the mean by s·R and the
 * covariance by s²·R·Σ·Rᵀ, the same map the renderer applies with an atom's
 * orientation frame.
 * @module sim/splat/orbitalMixture
 */

/** Numbers per Gaussian in a flat mixture. */
export const GAUSS_STRIDE = 11;

/** @typedef {ArrayLike<number>} Mixture  flat, GAUSS_STRIDE numbers per Gaussian */
/** @typedef {number[]} Mat3  row-major 3×3 */

/** Sum of the weights: the electrons the mixture integrates to. @param {Mixture} g */
export function mixtureWeight(g) {
  let t = 0;
  for (let i = 0; i < g.length; i += GAUSS_STRIDE) t += g[i];
  return t;
}

/**
 * Precomputed form for fast evaluation: per Gaussian the mean, the inverse
 * covariance (upper triangle) and w/((2π)^{3/2}·√det Σ).
 * @param {Mixture} g @returns {Float64Array}  10 numbers per Gaussian
 */
export function prepareMixture(g) {
  const n = g.length / GAUSS_STRIDE;
  const out = new Float64Array(10 * n);
  for (let k = 0; k < n; k++) {
    const o = k * GAUSS_STRIDE;
    const [a, b, c, d, e, f] = [1, 2, 3, 4, 5, 6].map((j) => g[o + 3 + j]);
    const i00 = d * f - e * e,
      i01 = c * e - b * f,
      i02 = b * e - c * d;
    const det = a * i00 + b * i01 + c * i02;
    const inv = [i00, i01, i02, a * f - c * c, b * c - a * e, a * d - b * b].map((v) => v / det);
    out.set(
      [g[o + 1], g[o + 2], g[o + 3], ...inv, g[o] / Math.sqrt((2 * Math.PI) ** 3 * det)],
      10 * k,
    );
  }
  return out;
}

/** Density of a prepared mixture at (x, y, z). @param {Float64Array} p @param {number} x @param {number} y @param {number} z */
export function mixtureAt(p, x, y, z) {
  let t = 0;
  for (let o = 0; o < p.length; o += 10) {
    const dx = x - p[o],
      dy = y - p[o + 1],
      dz = z - p[o + 2];
    const q =
      p[o + 3] * dx * dx +
      p[o + 6] * dy * dy +
      p[o + 8] * dz * dz +
      2 * (p[o + 4] * dx * dy + p[o + 5] * dx * dz + p[o + 7] * dy * dz);
    t += p[o + 9] * Math.exp(-0.5 * q);
  }
  return t;
}

/** Product of two 3×3 matrices. @param {Mat3} a @param {Mat3} b @returns {Mat3} */
export const matMul = (a, b) =>
  Array.from({ length: 9 }, (_, i) => {
    const r = Math.floor(i / 3),
      c = i % 3;
    return a[3 * r] * b[c] + a[3 * r + 1] * b[3 + c] + a[3 * r + 2] * b[6 + c];
  });

/** Rotation by `deg` degrees about axis 'x', 'y' or 'z'. @param {'x'|'y'|'z'} axis @param {number} deg @returns {Mat3} */
export function axisRotation(axis, deg) {
  const t = (deg * Math.PI) / 180;
  const c = Math.cos(t),
    s = Math.sin(t);
  if (axis === 'x') return [1, 0, 0, 0, c, -s, 0, s, c];
  if (axis === 'y') return [c, 0, s, 0, 1, 0, -s, 0, c];
  return [c, -s, 0, s, c, 0, 0, 0, 1];
}

/**
 * Mixture mapped by x → s·R·x (R orthogonal: a rotation, or a reflection for
 * a mirror image), each phase multiplied by `phase`.
 * @param {Mixture} g @param {Mat3} R @param {number} [s] @param {number} [phase]
 * @returns {number[]}
 */
export function transformMixture(g, R, s = 1, phase = 1) {
  const out = Array.from(g);
  for (let o = 0; o < g.length; o += GAUSS_STRIDE) {
    for (let i = 0; i < 3; i++)
      out[o + 1 + i] =
        s * (R[3 * i] * g[o + 1] + R[3 * i + 1] * g[o + 2] + R[3 * i + 2] * g[o + 3]);
    const [a, b, c, d, e, f] = [1, 2, 3, 4, 5, 6].map((j) => g[o + 3 + j]);
    const S = [a, b, c, b, d, e, c, e, f];
    const M = matMul(matMul(R, S), [R[0], R[3], R[6], R[1], R[4], R[7], R[2], R[5], R[8]]);
    [M[0], M[1], M[2], M[4], M[5], M[8]].forEach((v, j) => (out[o + 4 + j] = s * s * v));
    out[o + 10] = phase * g[o + 10];
  }
  return out;
}
