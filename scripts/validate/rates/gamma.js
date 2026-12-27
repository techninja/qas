// Regularised incomplete gamma, its inverse, and the exact Garwood Poisson interval.
// Pure functions, no dependencies. Series / continued fraction after Numerical Recipes §6.2.

const LANCZOS = [
  676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
  12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
];

/** ln Γ(a) for a > 0 (Lanczos, g = 7). */
export function lnGamma(a) {
  if (a < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * a)) - lnGamma(1 - a);
  const z = a - 1;
  let s = 0.99999999999980993;
  for (let i = 0; i < LANCZOS.length; i++) s += LANCZOS[i] / (z + i + 1);
  const t = z + LANCZOS.length - 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(s);
}

const EPS = 1e-15;
const MAX_IT = 1000;

function seriesP(a, x) {
  let sum = 1 / a;
  let term = sum;
  for (let n = 1; n < MAX_IT; n++) {
    term *= x / (a + n);
    sum += term;
    if (Math.abs(term) < Math.abs(sum) * EPS) break;
  }
  return sum * Math.exp(-x + a * Math.log(x) - lnGamma(a));
}

function contFracQ(a, x) {
  const tiny = 1e-300;
  let b = x + 1 - a;
  let c = 1 / tiny;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i < MAX_IT; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < tiny) d = tiny;
    c = b + an / c;
    if (Math.abs(c) < tiny) c = tiny;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return Math.exp(-x + a * Math.log(x) - lnGamma(a)) * h;
}

/** Regularised lower incomplete gamma P(a, x) = γ(a, x)/Γ(a), a > 0, x ≥ 0. */
export function regGammaP(a, x) {
  if (!(a > 0)) throw new RangeError(`regGammaP: a must be > 0, got ${a}`);
  if (x <= 0) return 0;
  return x < a + 1 ? seriesP(a, x) : 1 - contFracQ(a, x);
}

/** Inverse of P(a, ·) by bisection: x with P(a, x) = p, for 0 < p < 1. */
export function gammaInv(p, a) {
  if (!(p > 0 && p < 1)) throw new RangeError(`gammaInv: p must be in (0, 1), got ${p}`);
  let lo = 0;
  let hi = Math.max(1, a);
  while (regGammaP(a, hi) < p) hi *= 2;
  for (let i = 0; i < 200 && hi - lo > 1e-14 * hi; i++) {
    const mid = 0.5 * (lo + hi);
    if (regGammaP(a, mid) < p) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}

/** χ² quantile with ν degrees of freedom: 2·P⁻¹(p, ν/2). */
export function chi2Quantile(p, nu) {
  return 2 * gammaInv(p, nu / 2);
}

/**
 * Exact (Garwood 1936) two-sided Poisson interval for an observed count k:
 * [χ²(α/2; 2k)/2, χ²(1−α/2; 2k+2)/2], lower = 0 when k = 0.
 */
export function garwood(k, level = 0.95) {
  if (!Number.isInteger(k) || k < 0)
    throw new RangeError(`garwood: count must be a non-negative integer, got ${k}`);
  const alpha = 1 - level;
  const lower = k === 0 ? 0 : chi2Quantile(alpha / 2, 2 * k) / 2;
  const upper = chi2Quantile(1 - alpha / 2, 2 * k + 2) / 2;
  return [lower, upper];
}
