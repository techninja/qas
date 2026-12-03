/**
 * Concentric isotropic Gaussian fit of a spherical density (pure): ρ(r) ≈
 * Σ w_k·(2πσ_k²)^(−3/2)·e^(−r²/2σ_k²), every mean at the origin, by least
 * squares in the 3D L2 norm ∫(ρ − g)²·4πr² dr on a fine radial midpoint
 * rule. For given σ the weights solve the normal equations exactly; the σ
 * come from cyclic golden-section search on ln σ, a fixed number of sweeps,
 * so the fit is deterministic. The weights are then scaled to the target's
 * electron count.
 *
 * A Slater shell with n* > 1 is hollow (ρ(0) = 0), which no sum of positive
 * concentric Gaussians can follow, so the weights are signed: a difference
 * of Gaussians carves the hole. A penalty holds the fitted ρ(0) at the
 * target's, so the fit does not dip below zero at the nucleus.
 * @module scripts/orbitals/radialFit
 */

const NORM = (2 * Math.PI) ** -1.5;
const GOLD = (Math.sqrt(5) - 1) / 2;

/** Gaussian ρ of unit weight. @param {number} s @param {number} r */
export const gauss = (s, r) => (NORM / (s * s * s)) * Math.exp((-0.5 * r * r) / (s * s));

/** Solve A·x = b (Gaussian elimination, partial pivoting). @param {number[][]} A @param {number[]} b */
function solve(A, b) {
  const n = b.length,
    M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < n; r++) {
      const k = M[r][c] / M[c][c];
      for (let j = c; j <= n; j++) M[r][j] -= k * M[c][j];
    }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let t = M[r][n];
    for (let j = r + 1; j < n; j++) t -= M[r][j] * x[j];
    x[r] = t / M[r][r];
  }
  return x;
}

/**
 * @param {(r: number) => number} rho  target density @param {number} rMax  outer radius
 * @param {number} K  Gaussians @param {{ sweeps?: number, n?: number }} [opt]
 * @returns {{ w: number[], s: number[], error: number, electrons: number }}
 */
export function radialFit(rho, rMax, K, { sweeps = 10, n = 3000 } = {}) {
  const dr = rMax / n,
    R = Float64Array.from({ length: n }, (_, i) => (i + 0.5) * dr);
  const W = R.map((r) => 4 * Math.PI * r * r * dr),
    f = R.map(rho);
  const F = f.reduce((t, v, i) => t + W[i] * v * v, 0);
  const electrons = f.reduce((t, v, i) => t + W[i] * v, 0);
  const f0 = rho(0),
    fMax = f.reduce((m, v) => Math.max(m, v), f0);
  const mu = f0 > 0 ? 0 : (10 * F) / (fMax * fMax);
  /** Least-squares weights and normalised squared error for widths s. @param {number[]} s */
  const weights = (s) => {
    const B = s.map((sk) => R.map((r) => gauss(sk, r))),
      b0 = s.map((sk) => gauss(sk, 0));
    const A = B.map((bk, k) =>
      B.map((bl, l) => bk.reduce((t, v, i) => t + W[i] * v * bl[i], 0) + mu * b0[k] * b0[l]),
    );
    const b = B.map((bk, k) => bk.reduce((t, v, i) => t + W[i] * v * f[i], 0) + mu * b0[k] * f0);
    const w = solve(A, b);
    const Aw = A.map((row) => row.reduce((t, a, l) => t + a * w[l], 0));
    const e =
      F - 2 * w.reduce((t, wk, k) => t + wk * b[k], 0) + w.reduce((t, wk, k) => t + wk * Aw[k], 0);
    return { w, e: Math.max(0, e) / F };
  };
  const mean = f.reduce((t, v, i) => t + W[i] * v * R[i], 0) / electrons;
  const ls = Array.from({ length: K }, (_, k) =>
    Math.log(mean * 0.1 * 15 ** (k / Math.max(1, K - 1))),
  );
  for (let sw = 0; sw < sweeps; sw++)
    for (let k = 0; k < K; k++) {
      const at = (/** @type {number} */ v) =>
        weights(ls.map((l, j) => Math.exp(j === k ? v : l))).e;
      let a = ls[k] - 0.7,
        b = ls[k] + 0.7,
        c = b - GOLD * (b - a),
        d = a + GOLD * (b - a),
        fc = at(c),
        fd = at(d);
      for (let it = 0; it < 22; it++) {
        if (fc < fd) {
          b = d;
          d = c;
          fd = fc;
          c = b - GOLD * (b - a);
          fc = at(c);
        } else {
          a = c;
          c = d;
          fc = fd;
          d = a + GOLD * (b - a);
          fd = at(d);
        }
      }
      ls[k] = (a + b) / 2;
    }
  const s = ls.map(Math.exp),
    { w } = weights(s);
  const total = w.reduce((t, v) => t + v, 0);
  const wn = w.map((v) => (v * electrons) / total);
  return { w: wn, s, error: radialError(rho, rMax, wn, s, n), electrons };
}

/**
 * Normalised L2 error ‖ρ − g‖₂/‖ρ‖₂ of concentric Gaussians (weights w,
 * widths s) on the radial midpoint rule.
 * @param {(r: number) => number} rho @param {number} rMax @param {number[]} w @param {number[]} s @param {number} [n]
 */
export function radialError(rho, rMax, w, s, n = 3000) {
  const dr = rMax / n;
  let e = 0,
    F = 0;
  for (let i = 0; i < n; i++) {
    const r = (i + 0.5) * dr,
      f = rho(r),
      W = r * r;
    const g = w.reduce((t, wk, k) => t + wk * gauss(s[k], r), 0);
    e += W * (f - g) ** 2;
    F += W * f * f;
  }
  return Math.sqrt(e / F);
}
