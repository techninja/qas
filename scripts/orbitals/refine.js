/**
 * Least-squares refinement of a Gaussian mixture with symmetry images
 * (pure): Adam (D. P. Kingma and J. Ba, ICLR 2015, arXiv:1412.6980) on
 * ‖f − g‖₂² / ‖f‖₂² over the grid nodes, a fixed number of steps from the EM
 * start, so the result is deterministic.
 *
 * Each base Gaussian is parameterised by ln w, its mean, and the upper
 * Cholesky factor U of its precision (Σ⁻¹ = UᵀU, ln of the diagonal), so
 * every step keeps w > 0 and Σ positive definite. An image under the
 * orthogonal map R is the base Gaussian evaluated at Rᵀx, so the images
 * share the base parameters and the mixture keeps its symmetry exactly.
 * @module scripts/orbitals/refine
 */

/** @typedef {import('#sim/splat/orbitalMixture.js').Mat3} Mat3 */
/** @typedef {{ g: number[], images: { R: Mat3, phase: number }[] }} Base  one Gaussian (GAUSS_STRIDE numbers) */

const NORM = (2 * Math.PI) ** -1.5;

/** Base Gaussian → [ln w, mx, my, mz, ln U00, U01, U02, ln U11, U12, ln U22]. @param {number[]} g */
function toParams(g) {
  const [a, b, c, d, e, f] = g.slice(4, 10);
  const det = a * (d * f - e * e) - b * (b * f - c * e) + c * (b * e - c * d);
  const adj = [d * f - e * e, c * e - b * f, b * e - c * d, a * f - c * c, b * c - a * e];
  const P = [...adj, a * d - b * b].map((v) => v / det);
  const L00 = Math.sqrt(P[0]),
    L10 = P[1] / L00,
    L20 = P[2] / L00;
  const L11 = Math.sqrt(P[3] - L10 * L10),
    L21 = (P[4] - L20 * L10) / L11;
  const L22 = Math.sqrt(P[5] - L20 * L20 - L21 * L21);
  const head = [Math.log(g[0]), g[1], g[2], g[3], Math.log(L00), L10, L20];
  return [...head, Math.log(L11), L21, Math.log(L22)];
}

/** Parameters → base Gaussian with phase `ph`. @param {number[]} t @param {number} ph */
function fromParams(t, ph) {
  const [u00, u11, u22] = [t[4], t[7], t[9]].map(Math.exp);
  const [u01, u02, u12] = [t[5], t[6], t[8]];
  // Σ = U⁻¹U⁻ᵀ with U⁻¹ upper triangular
  const i00 = 1 / u00,
    i11 = 1 / u11,
    i22 = 1 / u22;
  const i01 = -u01 * i00 * i11,
    i12 = -u12 * i11 * i22,
    i02 = (u01 * u12 - u02 * u11) * i00 * i11 * i22;
  const S = [i00 * i00 + i01 * i01 + i02 * i02, i01 * i11 + i02 * i12, i02 * i22];
  S.push(i11 * i11 + i12 * i12, i12 * i22, i22 * i22);
  return [Math.exp(t[0]), t[1], t[2], t[3], ...S, ph];
}

/**
 * @param {import('./grid.js').Grid} grid @param {Float64Array} f @param {Base[]} bases
 * @param {{ steps?: number, lr?: number }} [opt]
 * @returns {Base[]}  refined bases
 */
export function refineL2(grid, f, bases, { steps = 240, lr = 0.03 } = {}) {
  const K = bases.length,
    th = bases.map((b) => toParams(b.g));
  const m = th.map(() => new Float64Array(10)),
    v = th.map(() => new Float64Array(10));
  let F = 0;
  for (let i = 0; i < f.length; i++) F += grid.W[i] * f[i] * f[i];
  const ik = Int32Array.from(bases.flatMap((b, k) => b.images.map(() => k)));
  const iR = Float64Array.from(bases.flatMap((b) => b.images.flatMap((im) => im.R)));
  const nI = ik.length,
    T = new Float64Array(nI * 7);
  for (let step = 1; step <= steps; step++) {
    const U = new Float64Array(6 * K),
      mu = new Float64Array(3 * K),
      c = new Float64Array(K);
    th.forEach((t, k) => {
      U.set([Math.exp(t[4]), t[5], t[6], Math.exp(t[7]), t[8], Math.exp(t[9])], 6 * k);
      mu.set([t[1], t[2], t[3]], 3 * k);
      c[k] = Math.exp(t[0]) * NORM * U[6 * k] * U[6 * k + 3] * U[6 * k + 5];
    });
    const grad = new Float64Array(10 * K);
    for (let i = 0; i < f.length; i++) {
      const x = grid.X[i],
        y = grid.Y[i],
        z = grid.Z[i];
      let gsum = 0;
      for (let j = 0; j < nI; j++) {
        const k = ik[j],
          r = 9 * j,
          u = 6 * k,
          o = 7 * j;
        const d0 = iR[r] * x + iR[r + 3] * y + iR[r + 6] * z - mu[3 * k],
          d1 = iR[r + 1] * x + iR[r + 4] * y + iR[r + 7] * z - mu[3 * k + 1],
          d2 = iR[r + 2] * x + iR[r + 5] * y + iR[r + 8] * z - mu[3 * k + 2];
        const v0 = U[u] * d0 + U[u + 1] * d1 + U[u + 2] * d2,
          v1 = U[u + 3] * d1 + U[u + 4] * d2,
          v2 = U[u + 5] * d2;
        const G = c[k] * Math.exp(-0.5 * (v0 * v0 + v1 * v1 + v2 * v2));
        T[o] = G;
        T[o + 1] = d0;
        T[o + 2] = d1;
        T[o + 3] = d2;
        T[o + 4] = v0;
        T[o + 5] = v1;
        T[o + 6] = v2;
        gsum += G;
      }
      const coef = (2 * grid.W[i] * (gsum - f[i])) / F;
      for (let j = 0; j < nI; j++) {
        const o = 7 * j,
          u = 6 * ik[j],
          q = 10 * ik[j];
        const G = coef * T[o],
          d0 = T[o + 1],
          d1 = T[o + 2],
          d2 = T[o + 3],
          v0 = T[o + 4],
          v1 = T[o + 5],
          v2 = T[o + 6];
        grad[q] += G;
        grad[q + 1] += G * U[u] * v0;
        grad[q + 2] += G * (U[u + 1] * v0 + U[u + 3] * v1);
        grad[q + 3] += G * (U[u + 2] * v0 + U[u + 4] * v1 + U[u + 5] * v2);
        grad[q + 4] += G * (1 - v0 * d0 * U[u]);
        grad[q + 5] -= G * v0 * d1;
        grad[q + 6] -= G * v0 * d2;
        grad[q + 7] += G * (1 - v1 * d1 * U[u + 3]);
        grad[q + 8] -= G * v1 * d2;
        grad[q + 9] += G * (1 - v2 * d2 * U[u + 5]);
      }
    }
    const rate = lr * (0.1 + 0.9 * 0.5 * (1 + Math.cos((Math.PI * step) / steps)));
    for (let k = 0; k < K; k++)
      for (let p = 0; p < 10; p++) {
        const g = grad[10 * k + p];
        m[k][p] = 0.9 * m[k][p] + 0.1 * g;
        v[k][p] = 0.999 * v[k][p] + 0.001 * g * g;
        const mh = m[k][p] / (1 - 0.9 ** step),
          vh = v[k][p] / (1 - 0.999 ** step);
        th[k][p] -= (rate * mh) / (Math.sqrt(vh) + 1e-12);
      }
  }
  return bases.map((b, k) => ({ g: fromParams(th[k], b.g[10]), images: b.images }));
}
