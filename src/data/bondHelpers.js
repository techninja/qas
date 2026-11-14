/**
 * Bond parameter lookup and Pauling electronegativity helpers.
 * @module data/bondHelpers
 */

import { ELEMENTS, BOND_TABLE } from '#data/elements.js';

/**
 * @param {string} elA
 * @param {string} elB
 * @returns {{ De:number, r0:number, alpha:number }}
 */
export function getBondParams(elA, elB) {
  const key = [elA, elB].sort().join('-');
  return BOND_TABLE[key] ?? { De: 310, r0: 135, alpha: 1.8 };
}

/**
 * Morse width parameter α = ω_e · √(μ / 2De).
 * De in kJ/mol, r0 in pm, mu in amu → α in Å⁻¹ (simulation units).
 * @param {number} De  kJ/mol
 * @param {number} r0  pm (unused here, kept for API clarity)
 * @param {number} mu  reduced mass in amu
 * @returns {number} alpha in Å⁻¹
 */
export function computeMorseAlpha(De, r0, mu) {
  // ω_e estimated from De and μ via harmonic approximation:
  // α = sqrt(k / 2De) where k ≈ 2 * De * (alpha_lit)^2 — here we derive from
  // force constant k (N/m) using De (J/mol) and mu (kg):
  const De_J = (De * 1000) / 6.022e23; // J per bond
  const mu_kg = mu * 1.66054e-27; // kg
  // k ≈ 2 * De * alpha^2; invert: alpha = sqrt(k / 2De)
  // Use Badger's rule approximation: k ≈ 1.86e5 / r0^3 (N/m, r0 in pm)
  const k = 1.86e5 / Math.pow(r0, 3); // N/m (r0 in pm → crude but consistent)
  return Math.sqrt(k / (2 * De_J)) * Math.sqrt(mu_kg) * 1e-10; // Å⁻¹
}

/**
 * @param {string} elA
 * @param {string} elB
 * @returns {number}
 */
export function computePaulingIonicPercent(elA, elB) {
  const a = ELEMENTS[elA];
  const b = ELEMENTS[elB];
  if (!a || !b || a.chi === 0 || b.chi === 0) return 0;
  const dChi = Math.abs(a.chi - b.chi);
  return (1 - Math.exp(-0.25 * dChi * dChi)) * 100;
}
