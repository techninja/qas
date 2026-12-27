/**
 * Quadrature grid of the Orbital_Fit_Builder (pure): a spherical product grid
 * in reduced units (lengths in 1/ζ), midpoint rules in r and φ and
 * Gauss–Legendre in cos θ, with the volume weight r²·Δr·w_θ·Δφ of each
 * node. The radius runs to the
 * mean plus 7 standard deviations of the Slater radial density
 * r^(2n*)·e^(−2r) (a Gamma(2n* + 1, rate 2) distribution), which leaves
 * less than 1e-6 of the probability outside.
 *
 * The node set is symmetric under z → −z, x → −x, y → −y and rotations about
 * z by multiples of 2π/nphi (nphi a multiple of 8), so a fitted lobe and its
 * symmetry images see the same nodes.
 * @module scripts/orbitals/grid
 */

/** @typedef {{ X: Float64Array, Y: Float64Array, Z: Float64Array, W: Float64Array, rMax: number }} Grid */

/**
 * Gauss–Legendre nodes and weights on [−1, 1] (Newton on P_n from the
 * Chebyshev guesses), exact for polynomials of degree < 2n, so the angular
 * parts of s, p, d and the hybrids integrate exactly in cos θ.
 * @param {number} n @returns {{ u: number[], w: number[] }}
 */
export function gaussLegendre(n) {
  const u = new Array(n),
    w = new Array(n);
  for (let i = 0; i < Math.ceil(n / 2); i++) {
    let x = Math.cos((Math.PI * (i + 0.75)) / (n + 0.5)),
      dp = 1;
    for (let it = 0; it < 100; it++) {
      let p0 = 1,
        p1 = x;
      for (let k = 2; k <= n; k++) [p0, p1] = [p1, ((2 * k - 1) * x * p1 - (k - 1) * p0) / k];
      dp = (n * (x * p1 - p0)) / (x * x - 1);
      const dx = p1 / dp;
      x -= dx;
      if (Math.abs(dx) < 1e-15) break;
    }
    u[i] = -x;
    u[n - 1 - i] = x;
    w[i] = w[n - 1 - i] = 2 / ((1 - x * x) * dp * dp);
  }
  return { u, w };
}

/** Outer radius of the grid of n*, reduced units. @param {number} ns */
export const gridRadius = (ns) => (2 * ns + 1) / 2 + (7 * Math.sqrt(2 * ns + 1)) / 2;

/**
 * @param {number} ns  n*
 * @param {{ nr?: number, nu?: number, nphi?: number }} [size]
 * @returns {Grid}
 */
export function sphereGrid(ns, { nr = 72, nu = 40, nphi = 80 } = {}) {
  const rMax = gridRadius(ns);
  const dr = rMax / nr,
    gl = gaussLegendre(nu),
    dphi = (2 * Math.PI) / nphi;
  const n = nr * nu * nphi;
  const X = new Float64Array(n),
    Y = new Float64Array(n),
    Z = new Float64Array(n),
    W = new Float64Array(n);
  let p = 0;
  for (let i = 0; i < nr; i++) {
    const r = (i + 0.5) * dr;
    for (let j = 0; j < nu; j++) {
      const u = gl.u[j],
        s = Math.sqrt(1 - u * u);
      for (let k = 0; k < nphi; k++, p++) {
        const phi = (k + 0.5) * dphi;
        X[p] = r * s * Math.cos(phi);
        Y[p] = r * s * Math.sin(phi);
        Z[p] = r * u;
        W[p] = r * r * dr * gl.w[j] * dphi;
      }
    }
  }
  return { X, Y, Z, W, rMax };
}

/** Field values at every node. @param {Grid} g @param {(x: number, y: number, z: number) => number} f */
export function sample(g, f) {
  const out = new Float64Array(g.W.length);
  for (let i = 0; i < out.length; i++) out[i] = f(g.X[i], g.Y[i], g.Z[i]);
  return out;
}
