/**
 * The Slater estimate of an ionization energy that NIST ASD does not list
 * (subatomic-expansion task 3.17, Req 30.8; design Component 17). Pure.
 *
 * Slater's own 1930 prescription: the total energy of an ion is the
 * screened-hydrogenic sum E = −Ry Σ (Z_eff/n*)² over its electrons, with Z_eff
 * and n* from Slater's rules (`slaterRules.js`), and the ionization energy of
 * the ion with charge q is E(q + 1) − E(q). The kernel computes the same
 * number (`wasm-kernel/src/physics/ionization.rs::slater_ie`), and both
 * pin the same values in their tests. It is an Illustrative_Marker quantity:
 * against the 5847 NIST values it has a median ratio of 0.95, and for neutral
 * atoms 5 % of the estimates are more than 2.2 times the measured value.
 * @module sim/ionizationEstimate
 */
import { configuration, nStar, slaterZeff } from '#sim/splat/slaterRules.js';

/** Rydberg energy R∞hc, eV (CODATA 2018). */
export const RYDBERG_EV = 13.605693122994;

/**
 * Σ e·(Z_eff/n*)² over the subshells of element `z` with charge `q`, in
 * filling order: the total energy in units of −Ry.
 * @param {number} z @param {number} q
 */
function screenedSum(z, q) {
  const cfg = configuration(z, q);
  let sum = 0;
  for (const s of cfg) {
    const r = slaterZeff(z, cfg, s.n, s.l) / nStar(s.n);
    sum += s.e * (r * r);
  }
  return sum;
}

/**
 * Slater estimate (eV) of the ionization energy of element `z` (1–118) in
 * charge state `q` (0 … z − 1): E(q + 1) − E(q).
 * @param {number} z @param {number} q
 */
export const slaterIe = (z, q) => RYDBERG_EV * (screenedSum(z, q) - screenedSum(z, q + 1));
