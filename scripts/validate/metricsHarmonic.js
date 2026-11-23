/**
 * Harmonic Morse frequency and the BOND_TABLE correction-candidate rule
 * (Req 21.1, 21.4). Split from metricsStats.js. Pure.
 * @module scripts/validate/metricsHarmonic
 */

/** Margin over the reference uncertainty before a `BOND_TABLE` entry is a correction candidate (Req 21.4). */
export const CANDIDATE_MARGIN = 0.05;

/*
 * Harmonic frequency of a Morse pair (Req 21.1), ω = α·√(2·De/μ), in the
 * `BOND_TABLE` units: De in kJ/mol, α in Å⁻¹, masses in g/mol (amu).
 *   De/μ in kJ/g = 1e3 J / 1e-3 kg = 1e6 m²/s², so √(2De/μ) carries ×1e3 m/s;
 *   α in Å⁻¹ = 1e10 m⁻¹; so ω [rad/s] = 1e13 · α·√(2De/μ), ω [rad/fs] = 1e-2 · α·√(2De/μ).
 *   ν̃ [cm⁻¹] = ω / (2π·c), c = 2.99792458e-5 cm/fs (exact, SI definition of the metre; CODATA 2018).
 * Checks: H–H with α = 1.942, De = 432, m = 1.008 → ≈ 4270 cm⁻¹ (design §9);
 * with De = 458 (spectroscopic D_e) → ≈ 4400 cm⁻¹, ref ω_e = 4401 cm⁻¹ (NIST WebBook).
 */
/** Speed of light in cm/fs (exact). */
export const C_CM_PER_FS = 2.99792458e-5;
/** ω [fs⁻¹] per α·√(2De/μ) in Å⁻¹·√(kJ/mol ÷ g/mol). */
export const OMEGA_FS_PER_UNIT = 1e-2;
/** Reduced mass μ = m_i·m_j / (m_i + m_j). */
export const reducedMass = (/** @type {number} */ mi, /** @type {number} */ mj) =>
  (mi * mj) / (mi + mj);
/** ω in rad/fs. @param {number} alpha Å⁻¹ @param {number} De kJ/mol @param {number} mi amu @param {number} mj amu */
export function harmonicOmega(alpha, De, mi, mj) {
  return OMEGA_FS_PER_UNIT * alpha * Math.sqrt((2 * De) / reducedMass(mi, mj));
}
/** Wavenumber ν̃ = ω / (2π·c) in cm⁻¹ for ω in rad/fs. */
export const omegaToWavenumber = (/** @type {number} */ omega) =>
  omega / (2 * Math.PI * C_CM_PER_FS);
/** Harmonic wavenumber in cm⁻¹ from `BOND_TABLE` units (see `harmonicOmega`). */
export function harmonicWavenumber(
  /** @type {number} */ alpha,
  /** @type {number} */ De,
  /** @type {number} */ mi,
  /** @type {number} */ mj,
) {
  return omegaToWavenumber(harmonicOmega(alpha, De, mi, mj));
}
/**
 * Correction candidate (Req 21.4): |sim − ref|/|ref| > uncertainty/|ref| + 0.05,
 * evaluated multiplied through by |ref| so an error exactly on the threshold is
 * not flagged by rounding in uncertainty/|ref| + 0.05. A zero reference has no
 * relative error and is never a candidate.
 */
export function isCorrectionCandidate(
  /** @type {number} */ sim,
  /** @type {number} */ ref,
  /** @type {number} */ uncertainty,
) {
  return ref !== 0 && Math.abs(sim - ref) > uncertainty + CANDIDATE_MARGIN * Math.abs(ref);
}
