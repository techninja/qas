/**
 * Allowed-shape β spectrum CDF (illustrative; design Data Models
 * `spectrum_cdf`, realism Component 11 sketch).
 *
 * N(T) dT ∝ F(Z, W) · p · W · (W₀ − W)² dT with W = 1 + T/m_ec², p = √(W² − 1)
 * and the non-relativistic Fermi function F = 2πη / (1 − e^{−2πη}),
 * η = ±αZW/p (+ for β⁻, − for β⁺; Z of the daughter). The CDF is tabulated at
 * T = k·T_max/(CDF_POINTS − 1) by composite Simpson integration and rounded
 * to 1e-9, so the kernel only interpolates. Forbidden transitions (⁴⁰K β⁻ is
 * third-forbidden unique) keep the allowed shape: an Illustrative_Marker
 * quantity. The neutrino takes the rest of the endpoint energy.
 * @module scripts/tables/subatomic/betaSpectrum
 */
/** CODATA 2018 electron rest energy (keV) and fine-structure constant. */
export const ME_KEV = 510.99895;
export const ALPHA_FS = 7.2973525693e-3;
/** CDF samples per branch (64 equal intervals in kinetic energy). */
export const CDF_POINTS = 65;
const SUB = 16;
/**
 * Unnormalised allowed-shape density at kinetic energy T (keV).
 * @param {number} t
 * @param {number} t0 - endpoint (keV)
 * @param {number} z - daughter atomic number
 * @param {1|-1} sign - +1 for β⁻ (electron), −1 for β⁺ (positron)
 */
export function density(t, t0, z, sign) {
  if (t <= 0 && sign < 0) return 0;
  const w = 1 + t / ME_KEV,
    w0 = 1 + t0 / ME_KEV;
  const p = Math.sqrt(Math.max(w * w - 1, 0));
  const g = 2 * Math.PI * sign * ALPHA_FS * z * w; // 2πη·p
  const fp = p === 0 ? g : g / -Math.expm1(-g / p); // F·p, finite as p → 0 for β⁻
  return fp * w * (w0 - w) ** 2;
}
/**
 * CDF at T = k·t0/(CDF_POINTS − 1), k = 0 … CDF_POINTS − 1; [0] = 0, [last] = 1.
 * @param {number} t0
 * @param {number} z
 * @param {1|-1} sign
 * @returns {number[]}
 */
export function betaCdf(t0, z, sign) {
  const n = (CDF_POINTS - 1) * SUB,
    h = t0 / n;
  const f = Array.from({ length: n + 1 }, (_, i) => density(i * h, t0, z, sign));
  const acc = [0];
  for (let k = 0; k < CDF_POINTS - 1; k++) {
    let s = 0;
    for (let j = 0; j < SUB; j += 2) {
      const i = k * SUB + j;
      s += f[i] + 4 * f[i + 1] + f[i + 2];
    }
    acc.push(acc[k] + (s * h) / 3);
  }
  const total = acc[acc.length - 1];
  return acc.map((v, k) => (k === acc.length - 1 ? 1 : Math.round((v / total) * 1e9) / 1e9));
}
