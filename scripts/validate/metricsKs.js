/**
 * Two-sample Kolmogorov–Smirnov test (split from metricsStats.js). Pure.
 * @module scripts/validate/metricsKs
 */

/**
 * Asymptotic Kolmogorov survival function Q(λ) = 2 Σ_{k≥1} (−1)^{k−1} e^{−2k²λ²}
 * (Numerical Recipes 3rd ed. §14.3.3). Q(0) = 1; the series is summed until a
 * term is below 1e-12 of the running sum, and 1 is returned if it does not
 * settle in 100 terms (small λ, where Q → 1).
 */
export function kolmogorovQ(/** @type {number} */ lambda) {
  if (!(lambda > 0)) return 1;
  let sum = 0,
    sign = 1;
  for (let k = 1; k <= 100; k++) {
    const term = sign * Math.exp(-2 * k * k * lambda * lambda);
    sum += term;
    if (Math.abs(term) <= 1e-12 * Math.abs(sum)) return Math.min(1, Math.max(0, 2 * sum));
    sign = -sign;
  }
  return 1;
}
/**
 * Two-sample Kolmogorov–Smirnov test. D = sup_x |F_a(x) − F_b(x)| over the
 * empirical CDFs; ties are consumed in both samples before comparing, and D is
 * computed as |i·m − j·n| / (n·m) so that it is exactly symmetric and exactly 0
 * for equal multisets. p = Q((√N_e + 0.12 + 0.11/√N_e)·D), N_e = n·m/(n + m)
 * (Stephens 1970 small-sample correction, as in Numerical Recipes `kstwo`).
 * @param {number[]} a @param {number[]} b @returns {{ D: number, p: number }}
 */
export function ksTwoSample(a, b) {
  const n = a.length,
    m = b.length;
  if (!n || !m) throw new RangeError('ksTwoSample: both samples must be non-empty');
  const x = [...a].sort((p, q) => p - q),
    y = [...b].sort((p, q) => p - q);
  let i = 0,
    j = 0,
    best = 0;
  while (i < n && j < m) {
    const v = Math.min(x[i], y[j]);
    while (i < n && x[i] === v) i++;
    while (j < m && y[j] === v) j++;
    best = Math.max(best, Math.abs(i * m - j * n));
  }
  const D = best / (n * m);
  const ne = Math.sqrt((n * m) / (n + m));
  return { D, p: kolmogorovQ((ne + 0.12 + 0.11 / ne) * D) };
}
