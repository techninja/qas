/**
 * Vibrational frequency to audible pitch (design §12, Req 23.2, 23.3). A
 * harmonic frequency ω = √(k/μ) in the Snapshot units (k in kJ/mol/pm², μ in
 * u, so ω is in rad/fs) becomes a wavenumber in cm⁻¹, which maps
 * log-linearly onto the audible band. The map is strictly increasing inside
 * the wavenumber band, so a heavier isotope (a larger μ, the same k) always
 * sounds lower.
 * @module utils/audioPitch
 */

/** Speed of light in cm/fs: ν̃ (cm⁻¹) = ω / (2π·c). */
export const C_CM_PER_FS = 2.99792458e-5;
/**
 * Reference force constant of the per-species voice, kJ/mol/pm² (0.3 ≈ 500
 * N/m, a C–H stretch): the species' frequency is that of one atom of its mass
 * on this spring (H ≈ 2900 cm⁻¹, D ≈ 2050, O ≈ 730, I ≈ 260).
 */
export const K_REF = 0.3;
/** The wavenumber band (cm⁻¹) mapped onto the audible band; outside it the pitch clamps. */
export const WAVENUMBERS = Object.freeze({ lo: 100, hi: 5000 });
/** The audible band (Hz), A2 to A6. */
export const AUDIBLE = Object.freeze({ lo: 110, hi: 1760 });

/**
 * Wavenumber (cm⁻¹) of a harmonic oscillator; 0 unless k and μ are positive.
 * @param {number} k  force constant, kJ/mol/pm²
 * @param {number} mu  (reduced) mass, u
 */
export const wavenumber = (k, mu) =>
  k > 0 && mu > 0 ? Math.sqrt(k / mu) / (2 * Math.PI * C_CM_PER_FS) : 0;

/**
 * Wavenumber of a Snapshot bond: the Morse curvature k = 2·De·α² with α in
 * Å⁻¹ as the bond record carries it, over the pair's reduced mass. H–H (De
 * 432 kJ/mol, α 1.94 Å⁻¹) gives ≈ 4260 cm⁻¹.
 * @param {number} De  well depth, kJ/mol
 * @param {number} alpha  Morse width, Å⁻¹
 * @param {number} mA  mass, u
 * @param {number} mB  mass, u
 */
export function bondWavenumber(De, alpha, mA, mB) {
  const a = alpha / 100; // pm⁻¹
  const mu = mA > 0 && mB > 0 ? (mA * mB) / (mA + mB) : 0;
  return wavenumber(2 * De * a * a, mu);
}

/**
 * Wavenumber of a species (an element at one isotope mass) on the reference
 * spring.
 * @param {number} mass  u
 * @param {number} [k]  kJ/mol/pm²
 */
export const speciesWavenumber = (mass, k = K_REF) => wavenumber(k, mass);

/**
 * Map a wavenumber onto the audible band, log-linearly: WAVENUMBERS.lo goes
 * to AUDIBLE.lo and WAVENUMBERS.hi to AUDIBLE.hi, clamped outside (a
 * non-finite or non-positive wavenumber gives AUDIBLE.lo).
 * @param {number} wn  cm⁻¹
 * @returns {number} Hz
 */
export function toAudible(wn) {
  const { lo, hi } = WAVENUMBERS;
  const t = wn > lo ? Math.min(1, Math.log(wn / lo) / Math.log(hi / lo)) : 0;
  return AUDIBLE.lo * (AUDIBLE.hi / AUDIBLE.lo) ** t;
}

/**
 * The per-species voice pitch (Hz, unquantised so the isotope ratio stays
 * audible): heavier isotope lower (Req 23.2).
 * @param {number} mass  u
 * @param {number} [k]  kJ/mol/pm²
 */
export const speciesPitch = (mass, k = K_REF) => toAudible(speciesWavenumber(mass, k));
