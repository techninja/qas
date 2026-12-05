/**
 * Target densities of the Orbital_Fit_Builder (pure): the Slater orbital
 * ψ = R(r)·Y(r̂) the splat templates sample, in reduced units (lengths in
 * 1/ζ, ζ = Z_eff/n*, so the shape depends on n* alone), with the sign of ψ
 * kept for the lobe phase.
 *
 * - Radial: R² = N²·r^(2n*−2)·e^(−2r), N² = 2^(2n*+1)/Γ(2n*+1), Slater's
 *   nodeless orbital (`slaterRules.js`), normalised so ∫ r²R² dr = 1.
 * - Angular: |Y|² = ANGULAR[form]/∫ANGULAR dΩ, the real harmonics of
 *   `orbitalSampling.js` (each written there with maximum 1); the sign is the
 *   sign of the real harmonic (z for p_z, xy for d_xy, 3z² − 1 for d_z²).
 * - Hybrids: spⁿ = (Y_s + √n·Y_pz)/√(n + 1) along +z, the standard
 *   sp, sp², sp³ combinations of the valence s and p, which share one Slater
 *   radial function (one screening group).
 * - Textbook_Lobe (`textbookOrbital`, task 25.1): the same Y with an envelope.
 * Γ is the Lanczos approximation (g = 7, n = 9; C. Lanczos, SIAM J. Numer.
 * Anal. B 1, 86–96, 1964, https://doi.org/10.1137/0701008), ~15 digits.
 * @module scripts/orbitals/targets
 */
import { ANGULAR } from '#sim/splat/orbitalSampling.js';
import { gaussLegendre } from './grid.js';

/** ∫ ANGULAR[form] dΩ over the unit sphere (closed forms). */
export const ANGULAR_NORM = Object.freeze({
  s: 4 * Math.PI,
  px: (4 * Math.PI) / 3,
  py: (4 * Math.PI) / 3,
  pz: (4 * Math.PI) / 3,
  dz2: (4 * Math.PI) / 5,
  dxz: (16 * Math.PI) / 15,
  dyz: (16 * Math.PI) / 15,
  dxy: (16 * Math.PI) / 15,
  dx2y2: (16 * Math.PI) / 15,
});

/** @typedef {keyof typeof ANGULAR_NORM} Form */
/** @typedef {(x: number, y: number, z: number) => number} Field */

/** Sign of each real harmonic at a direction. @type {Record<Form, Field>} */
const SIGN = {
  s: () => 1,
  px: (x) => x,
  py: (x, y) => y,
  pz: (x, y, z) => z,
  dz2: (x, y, z) => 3 * z * z - (x * x + y * y + z * z),
  dxz: (x, y, z) => x * z,
  dyz: (x, y, z) => y * z,
  dxy: (x, y) => x * y,
  dx2y2: (x, y) => x * x - y * y,
};

const LANCZOS = [
  0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
  -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6,
  1.5056327351493116e-7,
];

/** ln Γ(x), x ≥ 1. @param {number} x */
export function lnGamma(x) {
  const y = x - 1,
    t = y + 7.5;
  let a = LANCZOS[0];
  for (let i = 1; i < 9; i++) a += LANCZOS[i] / (y + i);
  return 0.5 * Math.log(2 * Math.PI) + (y + 0.5) * Math.log(t) - t + Math.log(a);
}

/** Normalised Slater radial amplitude R(r), reduced units. @param {number} ns  n* */
export function radial(ns) {
  const lnN = 0.5 * ((2 * ns + 1) * Math.LN2 - lnGamma(2 * ns + 1));
  const r0 = ns === 1 ? Math.exp(lnN) : 0;
  return (/** @type {number} */ r) => (r > 0 ? Math.exp(lnN + (ns - 1) * Math.log(r) - r) : r0);
}

/** Signed, normalised real harmonic Y of a unit direction. @param {Form} form @returns {Field} */
export function harmonic(form) {
  const f = ANGULAR[form],
    sg = SIGN[form],
    k = 1 / ANGULAR_NORM[form];
  return (x, y, z) => Math.sign(sg(x, y, z)) * Math.sqrt(f(x, y, z) * k);
}

/** Angular part of the spⁿ hybrid along +z. @param {number} n  1, 2 or 3 @returns {Field} */
export function hybridHarmonic(n) {
  const ys = harmonic('s'),
    yp = harmonic('pz');
  const cs = 1 / Math.sqrt(n + 1),
    cp = Math.sqrt(n / (n + 1));
  return (x, y, z) => cs * ys(x, y, z) + cp * yp(x, y, z);
}

/**
 * Signed orbital amplitude ψ(x, y, z) = R(r)·Y(r̂) in reduced units.
 * @param {number} ns  n* @param {Field} Y  angular part of a unit direction @returns {Field}
 */
export function orbital(ns, Y) {
  const R = radial(ns);
  return (x, y, z) => {
    const r = Math.hypot(x, y, z);
    return r > 0 ? R(r) * Y(x / r, y / r, z / r) : R(0) * Y(0, 0, 1);
  };
}

/**
 * Textbook_Lobe shape (canvas-first-ui task 25.1, Req 32.3–32.7): the density
 * |Y|^(2m)·E(r) in lengths of the orbital's ⟨r⟩, E(r) = e^(−λr)·r²/(r² + ε²),
 * whose radial probability r²E peaks at ⟨r⟩. The ε core keeps it smooth at the
 * nucleus, where |Y|^(2m)·e^(−λr) has a direction-dependent limit no Gaussian
 * mixture follows; m = 2 keeps the softened sp lobe cusped (design §25).
 */
export const TEXTBOOK = Object.freeze({ m: 2, eps: 0.15 });
/** λ of E: d/dr ln(r²E) = 4/r − λ − 2r/(r² + ε²) vanishes at r = 1. */
export const TEXTBOOK_LAMBDA = 4 - 2 / (1 + TEXTBOOK.eps ** 2);
/** E(r), reduced (⟨r⟩ = 1). @param {number} r */
export const envelope = (r) =>
  (Math.exp(-TEXTBOOK_LAMBDA * r) * r * r) / (r * r + TEXTBOOK.eps ** 2);
/** ∫ r²E dr, midpoint rule to r = 40. */
const RADIAL_NORM = (() => {
  const n = 40000,
    dr = 40 / n;
  let t = 0;
  for (let i = 0; i < n; i++) t += ((i + 0.5) * dr) ** 2 * envelope((i + 0.5) * dr) * dr;
  return t;
})();

/**
 * Signed, normalised Textbook_Lobe amplitude ψ = sign(Y)·|Y|^m·√E / N (lengths in ⟨r⟩);
 * N² = ∫|Y|^(2m) dΩ (48 Gauss–Legendre nodes × 96 in φ, exact here) × ∫ r²E dr.
 * @param {Field} Y  angular part of a unit direction @returns {Field}
 */
export function textbookOrbital(Y) {
  const { m } = TEXTBOOK;
  const { u, w } = gaussLegendre(48);
  let ang = 0;
  for (let j = 0; j < 48; j++) {
    const s = Math.sqrt(1 - u[j] * u[j]);
    for (let k = 0; k < 96; k++) {
      const phi = ((k + 0.5) * Math.PI) / 48;
      const a = Y(s * Math.cos(phi), s * Math.sin(phi), u[j]);
      ang += (w[j] * Math.PI * Math.abs(a) ** (2 * m)) / 48;
    }
  }
  const k = 1 / Math.sqrt(ang * RADIAL_NORM);
  return (x, y, z) => {
    const r = Math.hypot(x, y, z);
    if (!(r > 0)) return 0;
    const a = Y(x / r, y / r, z / r);
    return k * Math.sign(a) * Math.abs(a) ** m * Math.sqrt(envelope(r));
  };
}
