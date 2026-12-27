/**
 * Rate fits (design Component 6, Req 8.3): exponential survival of a reactant
 * population and Arrhenius helpers. Pure functions.
 * @module scripts/validate/metricsFits
 */
/** Gas constant R in J/(mol·K) (CODATA 2018, exact). */
export const R_GAS = 8.314462618;
/**
 * Exponential survival fit N(t) = N₀ e^{−k t} by log-linear least squares
 * through ln(N/N₀) = −k t, with binomial weights: for a survival fraction p
 * of N₀ independent molecules, var(ln p) ≈ (1 − p)/(N₀ p), so
 * w = N₀ p / (1 − p). The weight of a point with p = 1 is capped at
 * 2·N₀² (1 − p floored at 1/(2N₀), half a molecule), and points with
 * N = 0 or t ≤ 0 carry no log information and are skipped.
 * `se` is the standard error of k from the weights, 1/√(Σ w t²).
 * @param {number[]} t times @param {number[]} n survivor counts @param {number} [n0] initial count (default n[0])
 * @returns {{ k: number | null, se: number | null, points: number }}
 */
export function survivalFit(t, n, n0 = n[0]) {
  if (t.length !== n.length) throw new RangeError('survivalFit: t and n differ in length');
  let swt2 = 0,
    swty = 0,
    points = 0;
  for (let s = 0; s < t.length; s++) {
    const p = n[s] / n0;
    if (!(t[s] > 0) || !(p > 0)) continue;
    const w = (n0 * p) / Math.max(1 - p, 1 / (2 * n0));
    const y = Math.log(p);
    swt2 += w * t[s] * t[s];
    swty += w * t[s] * y;
    points++;
  }
  if (!points || !(swt2 > 0)) return { k: null, se: null, points };
  return { k: -swty / swt2, se: 1 / Math.sqrt(swt2), points };
}
/** Arrhenius rate k(T) = A e^{−Ea/(R T)}. @param {number} A @param {number} ea J/mol @param {number} T K */
export function arrheniusRate(A, ea, T) {
  return A * Math.exp(-ea / (R_GAS * T));
}
/**
 * Arrhenius fit ln k = ln A − Ea/(R T) by ordinary least squares in (1/T, ln k).
 * Needs ≥ 2 distinct temperatures with k > 0 (others are skipped).
 * @param {number[]} T K @param {number[]} k rates
 * @returns {{ A: number, ea: number, r2: number | null } | null} ea in J/mol
 */
export function arrheniusFit(T, k) {
  const xs = [],
    ys = [];
  for (let s = 0; s < T.length; s++)
    if (T[s] > 0 && k[s] > 0) {
      xs.push(1 / T[s]);
      ys.push(Math.log(k[s]));
    }
  const m = xs.length;
  if (m < 2) return null;
  const mx = xs.reduce((a, b) => a + b, 0) / m,
    my = ys.reduce((a, b) => a + b, 0) / m;
  let sxx = 0,
    sxy = 0,
    syy = 0;
  for (let s = 0; s < m; s++) {
    sxx += (xs[s] - mx) ** 2;
    sxy += (xs[s] - mx) * (ys[s] - my);
    syy += (ys[s] - my) ** 2;
  }
  if (!(sxx > 0)) return null;
  const slope = sxy / sxx;
  return {
    A: Math.exp(my - slope * mx),
    ea: -slope * R_GAS,
    r2: syy > 0 ? (sxy * sxy) / (sxx * syy) : null,
  };
}
/**
 * Two-point activation energy Ea = R ln(k₂/k₁) / (1/T₁ − 1/T₂) in J/mol.
 * @param {number} T1 @param {number} k1 @param {number} T2 @param {number} k2
 */
export function activationEnergy(T1, k1, T2, k2) {
  return (R_GAS * Math.log(k2 / k1)) / (1 / T1 - 1 / T2);
}
